// The logic of Planaria: state, saving, providers, the agent loop and permissions.
// Components read `state` and call the functions exported here. They hold no logic of their own.
import { BUILTIN, KINDS, LONG, ModelError, inspectModel, isIncluded, isNear, listModels, loadedWindow, needsKey, pullModel, readAddress, scrub, streamReply } from './models.js';
import { LOG_FILE, LOG_TOOL, buildSources, conversation, coverFor, fit, isUseful, lookBack, measure, rankFiles, remind, summaryRequest, systemPrompt } from './context.js';
import { HANDED_OUT, MOST_PARTS, askAllText, changedBy, dealOut, endTeam, partText, teamAbout, teamBlock, teamReport, teamRules } from './team.js';
import { INSTALL_HINT, MAX_OUTPUT, TOOLS, TOUCHES_KEYS, ToolError, WITHOUT_FILES, cleanPath, clipOutput, decide, folderWorkspace, isListed, localAddress, privateWorkspace, readArgs, toolList, toolName } from './tools.js';
import { HERE, WEB, cleanOutput, clipMiddle, desktop, isTouch, showInvisible } from './text.js';
export { HERE, WEB, desktop, isTouch };
export const GET_APP = 'https://github.com/ChinmayaThakral/planaria#start';
import { diffLines } from './diff.js';
import { goalNudge, goalRules, goalSaid, goalSteps } from './goal.js';
import { handover, recorder } from './agents.js';
import { fromFolder, ignoreRules, isAutorunPath, isElsewhere, isSecretPath } from './glob.js';
import { buildPreview } from './preview.js';
import { runInSandbox, syntaxProblem } from './sandbox.js';
import { MEMORY, SHELF, fitsIn, lacksRefusals } from './shelf.js';
import { compare, copy, copyWentOn, dropCopy, forgetCopy, hasCopy, isSame, keepsCopies, readCopy, stopCopies, wasRead, wipeCopies } from './copies.js';
import { aboutIt, askToKeep, bringIn, draftOf, dropSession, headNow, headOf, keepDraft, putSession, readHead, readSession, readSessions, stampsOf, stopWriting, storeSize, tidied, took, unsaved, wentOn, wipe, writeLate, writeSession } from './store.js';
import { asMore, asNew, countsOf, holdsAll, isCarried, pack, unpack } from './carry.js';
import { claim, isClaimed, oneAfterTheOther, release, whenFree } from './claims.js';
import { VERSION } from './version.js';
import { compareVersions, otherName } from './versions.js';
import { zip } from './zip.js';
import { SETUPS, TASKS, USUAL, toTable, teamsOf } from './bench.js';

export const MAX_CALLS = 100;
const PREFIX = 'planaria:';

// ---------- store ----------

const listeners = new Set();
let version = 0;
let soon = null;
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const getVersion = () => version;
export function emit() {
  if (soon) { clearTimeout(soon); soon = null; }
  version++;
  for (const fn of [...listeners]) fn();
}
export function emitSoon(ms = 60) { soon ??= setTimeout(() => { soon = null; emit(); }, ms); }

export const state = {
  loaded: false,
  settings: {},
  providers: [],
  sessions: [], // those that are not open are `asleep`: their messages are still in the browser's store
  currentId: null,
  models: {}, // provider id → { at, models, error, loading, ms }
  pulls: {}, // downloads on your own machines
  procs: [],
  agents: { known: null, busy: '', error: '' }, // coding agents on this computer
  near: [], // model servers on this computer, looked for at the first start
  account: { signedIn: false, email: '', pending: false, problem: '' }, // your ChatGPT plan
  joining: false, // while you sign in with OpenRouter in another tab
  bench: { running: false, rows: [], spent: 0, cap: 0, now: {} },
  ui: { sidebar: true, pane: false, tab: 'files', dialog: null, menu: null, search: '', showArchived: false, toasts: [] },
};

const DEFAULTS = { theme: 'system', mode: 'ask', overflow: 'keep', sources: null, planner: null, team: [], notify: false, privacy: true, paneWidth: 440, lastModel: null, recent: [], folders: [], textTools: {}, noEffort: {}, memory: {}, copies: !WEB, quirks: {}, prices: {}, fallback: [], helper: null, secondLook: false, cleanStart: false, trusted: {} };
export const MODES = [
  { id: 'ask', name: 'Ask before changes', about: 'Every change, command and web request waits for your OK.' },
  { id: 'accept', name: 'Accept edits', about: 'File edits go through. Commands and scripts still ask.' },
  { id: 'plan', name: 'Plan only', about: 'Reads and looks things up. Changes nothing.' },
  { id: 'bypass', name: 'Bypass', about: 'Nothing asks. Only for folders you could afford to lose.' },
];
export const EFFORTS = ['default', 'off', 'low', 'medium', 'high'];
// How much is loaded into the window on purpose. The conversation itself is always there, word for word.
export const LEVELS = [
  { id: 'off', name: 'Just the conversation', about: 'Nothing extra. The model looks things up itself.', sources: { project: 'off', git: false, packages: false, history: false, thinking: false } },
  { id: 'balanced', name: 'Balanced', about: 'An outline of the project, recent changes, and what other models were thinking.', sources: { project: 'outline', fill: 40, git: true, packages: false, history: false, thinking: true } },
  { id: 'aggressive', name: 'Aggressive', about: 'Everything that fits: the whole project, git, package docs and earlier sessions in this folder too.', sources: { project: 'full', fill: 85, git: true, packages: true, history: true, thinking: true } },
];
// `ceiling`: on services that cost money, never load more than this many tokens of extra context.
export const SOURCES = { ...LEVELS[2].sources, ceiling: 100_000, pins: [], docs: [], sessions: [], remind: true, check: true, coach: 'auto', takeover: 'all' };
export const levelOf = (src) => LEVELS.find((l) => Object.entries(l.sources).every(([k, v]) => src[k] === v))?.id || 'custom';
export const COMMANDS = [
  { name: 'help', about: 'Show commands and shortcuts' },
  { name: 'goal', about: 'Set a goal. Every model works on until it is reached. /goal off drops it', takes: 'goal' },
  { name: 'team', about: 'Ask all models of your team at the same time. Your main model goes on with their answers', takes: 'request' },
  { name: 'clear', about: 'Start this conversation over (files stay)' },
  { name: 'compact', about: 'Replace the conversation so far with a summary' },
  { name: 'model', about: 'Switch model, for example /model qwen. /model - goes back', takes: 'name' },
  { name: 'context', about: 'How much to load: off, balanced, aggressive', takes: 'level' },
  { name: 'mode', about: 'Change permission mode: ask, accept, plan, bypass', takes: 'mode' },
  { name: 'export', about: 'Save the conversation as Markdown' },
  { name: 'settings', about: 'Open settings' },
  { name: 'theme', about: 'Switch theme: light, dark, system', takes: 'theme' },
];

const uid = (n = 9) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
const touch = (item) => { item.rev = (item.rev || 0) + 1; };
const leadOf = (s) => s.lead || s; // a member of a team works in a view on the session of the one that leads it

export function toast(text, tone = 'info') {
  const t = { id: uid(), text, tone };
  state.ui.toasts = [...state.ui.toasts.slice(-2), t];
  emit();
  setTimeout(() => { state.ui.toasts = state.ui.toasts.filter((x) => x !== t); emit(); }, tone === 'error' ? 8000 : 4000);
}

// Things that belong to a running page and are never saved.
const live = new Map();
export function rt(id) {
  if (!live.has(id)) live.set(id, { working: false, claiming: false, early: [], watching: false, look: null, readAt: 0, images: [], control: null, calls: 0, started: 0, status: '', waiting: new Map(), fits: new Map(), loaded: null, touched: new Set(), use: null, blockedBy: null, tree: {}, open: new Set(), viewer: null, changes: null, seen: {}, cursors: {}, info: null, wake: null, lanes: new Set() });
  return live.get(id);
}
export const current = () => state.sessions.find((s) => s.id === state.currentId) || null;
const byId = (id) => state.sessions.find((s) => s.id === id);
const atWork = (id) => rt(id).working && !rt(id).claiming; // while it is only being claimed, nothing has happened yet

// ---------- saving ----------

const readKey = (name) => { try { return JSON.parse(localStorage.getItem(PREFIX + name)); } catch { return null; } };
const isFull = (e) => e?.name === 'QuotaExceededError' || e?.code === 22;
const notSaved = (e) => (isFull(e) ? `This ${HERE} has no room left` : `Conversations cannot be saved in this ${HERE}`);

let complained = false; // once is enough
async function saveSession(s) {
  try {
    let news = '';
    try { news = await writeSession(s); } catch (e) {
      if (e.code !== 'apart') throw e;
      if (rt(s.id).working) dirty.add(s.id); else await splitOff(s.id);
      return;
    }
    complained = false;
    channel?.postMessage({ saved: s.id });
    if (news === 'read') await reread(s.id); else if (news) emit();
    if (!holdsNothing(s) || hasCopy(s.id)) copySoon(s.id);
  } catch (e) {
    if (e.code === 'gone') { stop(s.id); forget(s.id); emit(); return; } // deleted in another window a moment ago
    dirty.add(s.id); // tried again soon
    setTimeout(save, 15_000);
    if (!holdsNothing(s) || hasCopy(s.id)) copySoon(s.id); // until then the copy on disk has what is new
    const why = notSaved(e);
    if (!complained) toast(keepsCopies() ? `${why}. What is new is kept in the copy on this computer for now.${isFull(e) ? ' Delete some old sessions to make room.' : ''}` : `${why}, so what is new is gone when this page closes.${isFull(e) ? ' Delete some old sessions to make room.' : desktop ? '' : ' A private window can be the reason.'}`, 'error');
    complained = true;
  }
}
// All windows share the settings and the keys. A window writes only what was changed in it, or an old one would bring back
// how things were when it was opened.
const shared = {};
const sharedNow = () => ({ settings: JSON.stringify(state.settings), providers: JSON.stringify(state.providers.map(({ builtin, ...p }) => (builtin ? { id: p.id, key: p.key } : p))), index: JSON.stringify({ current: state.currentId }) });
let tight = false;
function saveShared() {
  try {
    for (const [name, text] of Object.entries(sharedNow())) if (shared[name] !== text) { localStorage.setItem(PREFIX + name, text); shared[name] = text; }
    tight = false;
  } catch (e) { if (isFull(e) && !tight) toast(`The settings could not be saved, because this ${HERE} has no room left for them.`, 'error'); tight = true; }
}

const dirty = new Set();
let saveTimer = null;
let erased = false; // another tab deletes everything, so this one must not write any of it back
export function flush() {
  if (erased) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  for (const [id, r] of live) if (r.working) dirty.add(id); // a reply that is still streaming
  const ready = [...dirty].filter((id) => !live.get(id)?.claiming); // one that is being claimed may have to be read again first
  ready.forEach((id) => dirty.delete(id));
  saveShared();
  return Promise.all(ready.map(byId).filter(Boolean).map(saveSession));
}
function flushAndLeave() { if (erased) return; state.sessions.forEach(writeLate); flush(); }
function save(s) {
  if (s) dirty.add(leadOf(s).id);
  saveTimer ??= setTimeout(flush, 400);
}

// ---------- the copies on disk ----------

const toCopy = new Set();
const copied = new Map(); // session → when its copy was made
let copying = null; // the next round, and when it begins
let copyAt = 0;
let round = ''; // 'on' while copies are being made, 'more' when something new came meanwhile
let diskFull = false; // said once
function copyRound(ms) {
  if (!keepsCopies() || (copying && copyAt <= Date.now() + ms)) return;
  clearTimeout(copying);
  copyAt = Date.now() + ms;
  copying = setTimeout(copyNow, ms);
}
function copySoon(id) {
  toCopy.add(id);
  if (round) round = 'more'; else copyRound(1000);
}
async function copyNow() {
  let behind = false;
  copying = null;
  if (round) return;
  round = 'on';
  for (const id of [...toCopy]) {
    const s = byId(id);
    if (s && rt(id).working && Date.now() - (copied.get(id) || 0) < 20_000) continue; // a reply grows all the time
    toCopy.delete(id);
    if (!s || rt(id).watching || (holdsNothing(s) && !hasCopy(id))) continue; // the window that works in it makes the copy
    copied.set(id, Date.now());
    try { await copy(s.asleep && !isSame(id) ? (await readSession(id)) || s : s); diskFull = false; } catch (e) {
      if (e.code === 'newer' && !rt(id).working) behind = true; else if (!['too-big', 'gone'].includes(e.code) && keepsCopies()) toCopy.add(id);
      if (e.code === 'ENOSPC' && !diskFull) toast(`The disk of this computer is full, so ${complained ? 'nothing new in this conversation is being saved' : 'conversations have no copy there now'}. Make some room soon.`, 'error');
      if (e.code === 'ENOSPC') diskFull = true;
    }
  }
  const more = round === 'more';
  round = '';
  if (toCopy.size) copyRound(more ? 1000 : 8000);
  if (behind) catchUp();
}

// What this browser has lost or never had comes back from the copies, and what they miss is written there. It is done
// once more whenever you come back to this window, because you may have gone on in the app, or in another browser.
let looking = null;
const catchUp = (first = false) => { looking ??= oneAfterTheOther(() => lookAtCopies(first)).finally(() => { looking = null; }); return looking; };
// Once more a moment later, because the window that you come from may still be saving.
let lookedAt = 0;
let later = null;
function lookAround(first = false) {
  clearTimeout(later);
  later = setTimeout(() => catchUp(), 2000);
  if (!first && Date.now() - lookedAt < 2000) return;
  lookedAt = Date.now();
  catchUp(first);
}
async function lookAtCopies(first) {
  if (erased || !state.settings.copies) return;
  const dropped = readKey('dropped') || []; // deleted here, but the server was away
  let plan;
  try { plan = await compare(local, state.sessions); } catch { return; } // no pass yet: it is done again with one
  for (const id of dropped) dropEverywhere(id);
  const free = async (id) => !dropped.includes(id) && (rt(id).claiming || (!rt(id).working && !dirty.has(id))) && !await isClaimed(id);
  let back = 0;
  let busy = false; // somebody is at work in one of them, so it is settled a little later
  for (const id of [...plan.toRead, ...plan.apart]) {
    try {
      if (!await free(id)) { busy = true; continue; }
      if (await wentOn(id)) { await reread(id); continue; } // another tab was faster
      const there = await readCopy(id);
      const got = await withoutGaps(there);
      const both = plan.apart.includes(id);
      if (both && !await splitOff(id)) continue;
      const fresh = !byId(id);
      let put = true;
      try { put = await putSession(got, both); } catch { hold(got); put = null; }
      if (put === false) continue;
      removed.delete(id); // it was deleted here, and went on in another browser after that
      if (put) await reread(id);
      if (got.items.length > there.items.length) copySoon(id); // so that the copy is whole again
      if (fresh && byId(id) && !isBlank(byId(id))) back++;
      channel?.postMessage({ saved: id });
    } catch { /* the others still count */ }
  }
  for (const id of plan.gone) if (await free(id)) { forget(id); dropSession(id).catch(() => {}); }
  plan.toCopy.forEach(copySoon);
  if (busy) { clearTimeout(later); later = setTimeout(() => catchUp(), 15_000); }
  if (back && first) {
    toast(`${back} session${back === 1 ? '' : 's'} came back from the copy on this computer.`);
    if (isBlank(current())) select(state.sessions.filter((s) => !isBlank(s) && !s.archived).sort((a, b) => b.updated - a.updated)[0]?.id || state.currentId); // where you left off
  }
  emit();
}

// Should a copy lack messages that its facts name, after a crash for example, the ones that this browser has are as good.
async function withoutGaps({ head, items }) {
  const by = new Map(items.map((it) => [it.id, it]));
  if (head.order.some((id) => !by.has(id))) for (const it of (await readSession(head.id).catch(() => null))?.items || []) if (!by.has(it.id)) by.set(it.id, it);
  return { head, items: head.order.map((id) => by.get(id)).filter(Boolean) };
}

// The browser has no room for a session that comes from the copy, or cannot keep anything at all. Then this page has it,
// and tries again and again to save it. What the store holds is left as it is, so the next save writes what it lacks.
function hold({ head: { order, ...head }, items }) {
  const by = new Map(items.map((it) => [it.id, it]));
  const at = state.sessions.findIndex((x) => x.id === head.id);
  const s = awake({ ...head, items: order.map((id) => by.get(id)).filter(Boolean) });
  s.draft = state.sessions[at]?.draft || draftOf(s.id) || '';
  Object.assign(s, repair(s));
  if (at >= 0) state.sessions[at] = s; else state.sessions.push(s);
  save(s);
  if (s.id === state.currentId) measureContext(s);
}

// A conversation went on in two places at once, and neither knows what the other one has. Both stay. This window keeps
// what it shows, under a new name, and the first name is free for the other version.
async function splitOff(id, inFile = false) {
  const s = byId(id);
  if (!s) return false;
  await wake(s);
  if (s.asleep || atWork(id)) return false;
  const mine = { ...s, id: uid(12), title: otherName(s.title, state.sessions.map((x) => x.title)), named: true, agents: undefined, seen: undefined, saved: undefined };
  await writeSession(mine);
  channel?.postMessage({ saved: mine.id });
  state.sessions = state.sessions.map((x) => (x.id === id ? mine : x));
  live.set(mine.id, rt(id));
  live.delete(id);
  keepDraft(mine.id, mine.draft);
  keepDraft(id, '');
  forgetCopy(id);
  if (state.currentId === id) state.currentId = mine.id;
  copySoon(mine.id);
  await reread(id);
  toast(inFile ? `"${s.title}" went on both here and in the file. Nothing is lost: what was here is "${mine.title}" now.` : `"${s.title}" also went on in another window. Nothing is lost: yours goes on here as "${mine.title}".`);
  return true;
}
function dropEverywhere(id) {
  if (WEB) return; // there is no copy anywhere else
  const list = () => (readKey('dropped') || []).filter((x) => x !== id);
  localStorage.setItem(`${PREFIX}dropped`, JSON.stringify([...list(), id]));
  dropCopy(id).then(() => localStorage.setItem(`${PREFIX}dropped`, JSON.stringify(list())), () => {});
}
export async function setCopies(on) {
  setSetting('copies', on);
  if (on) { await catchUp(); return; }
  toCopy.clear();
  const wiped = wipeCopies(local);
  stopCopies(); // at once, so that nothing is saved after the wipe
  await wiped.catch(copiesLeft);
}
const copiesLeft = (e) => toast(`The copies on this computer could not be deleted. ${e.message} You can delete the folder ~/.planaria/sessions yourself.`, 'error');

// Brings a saved session back to a state that makes sense: nothing is still running after a reload.
function repair(s) {
  for (const it of s.items) {
    if (it.type === 'assistant' && it.live) { it.live = false; it.stopped = true; }
    if (it.type === 'tool' && (it.status === 'running' || it.status === 'waiting')) { it.status = 'stopped'; endTeam(it); it.output ||= it.team ? `This was interrupted before it was finished.\n\n${teamReport(s.items, it)}` : 'This call was interrupted before it finished.'; it.ask = null; }
  }
  sweep(s);
  if (s.queue?.length) {
    const shots = s.queue.flatMap((q) => q.images || []);
    s.draft = [s.draft, ...s.queue.map(typed)].filter(Boolean).join('\n\n');
    if (shots.length) rt(s.id).images = [...rt(s.id).images, ...shots].slice(0, 8);
    s.queue = [];
  }
  return { ...blank(), ...s, sources: { ...SOURCES, ...s.sources } };
}

const blank = () => ({
  id: uid(12), title: 'New session', named: false, created: Date.now(), updated: Date.now(), pinned: false, archived: false,
  folder: null, files: {}, originals: {}, items: [], model: state.settings.lastModel || null, effort: 'default', mode: state.settings.mode || 'ask',
  sources: { ...SOURCES, ...state.settings.sources, pins: [], docs: [], sessions: [] }, planner: state.settings.planner || null, team: state.settings.team || [],
  allow: {}, usage: { in: 0, out: 0, cost: 0, unpriced: false, models: {} }, goal: null, plan: [], queue: [], draft: '', preview: null,
});

// Only the open session is read completely. The others follow when they are opened or needed. What was saved by another
// version, or was damaged, may hold a fact of the wrong kind. That one is left out, so the rest can still be opened.
const kind = (x) => (Array.isArray(x) ? 'list' : typeof x);
const FIELDS = Object.entries({
  string: ['text', 'thinking', 'output', 'name', 'args', 'what', 'label', 'note', 'summary', 'status', 'tone', 'lane', 'callId', 'place'],
  object: ['by', 'usage', 'stats', 'ask', 'question', 'show'], list: ['calls', 'images', 'undo', 'changed', 'team'],
}).flatMap(([want, names]) => names.map((name) => [name, want]));
const PARTS = { calls: 'object', undo: 'object', team: 'object', images: 'string', changed: 'string' };
function soundItem(it) {
  const off = FIELDS.filter(([name, want]) => it[name] !== undefined && it[name] !== null && (kind(it[name]) !== want || (want === 'list' && it[name].some((x) => x === null || kind(x) !== PARTS[name]))));
  return off.length ? { ...it, ...Object.fromEntries(off.map(([name, want]) => [name, want === 'string' ? JSON.stringify(it[name]) : undefined])) } : it;
}
const awake = (s) => {
  const base = { ...blank(), team: [] };
  const maybe = { folder: 'string', goal: 'object', model: 'object', planner: 'object', preview: 'object' }; // or null
  const fits = ([k, v]) => !(k in base) || (v === null ? k in maybe : kind(v) === (maybe[k] || kind(base[k])));
  const own = Object.fromEntries(Object.entries(s).filter(fits));
  const items = (own.items || []).filter((it) => typeof it?.id === 'string' && typeof it.type === 'string').map(soundItem);
  const queue = (own.queue || []).filter((q) => typeof q?.text === 'string').map(soundItem);
  return { ...base, ...own, items, queue, sources: { ...SOURCES, ...own.sources } };
};
export const lengthOf = (s) => (s.asleep ? s.order.length : s.items.length);
const waking = new Map();
export function wake(s) {
  if (!s?.asleep) return Promise.resolve();
  if (!waking.has(s.id)) {
    waking.set(s.id, Promise.all([readSession(s.id), isClaimed(s.id)]).then(([got, claimed]) => {
      const own = dirty.has(s.id) ? aboutIt(s) : {}; // changed here a moment ago, and not saved yet
      const read = got && awake(got);
      if (read) took(read);
      Object.assign(s, read, own, { items: read?.items || [], draft: s.draft });
      delete s.asleep;
      delete s.order;
      wasRead(s);
      if (claimed) watch(s.id); else settle(s);
      emit();
      if (s.id === state.currentId) measureContext(s);
    }, () => toast(`"${s.title}" could not be read. Reload the page to try again.`, 'error')).finally(() => waking.delete(s.id)));
  }
  return waking.get(s.id);
}
// Nobody is at work in it any more, so what still looks like it was cut off.
function settle(s) {
  const waited = s.queue?.length;
  Object.assign(s, repair(s));
  tidied(s);
  if (waited) { keepDraft(s.id, s.draft); save(s); }
}
// Takes a session into memory the way the store has it now. What you are typing in this window stays.
const removed = new Set(); // what was deleted while it was being read must not come back into the list
async function reread(id) {
  const [got, claimed] = await Promise.all([id === state.currentId ? readSession(id) : readHead(id), isClaimed(id)]);
  if (!got || removed.has(id) || atWork(id) || (dirty.has(id) && !rt(id).claiming)) return;
  const at = state.sessions.findIndex((x) => x.id === id);
  const old = state.sessions[at];
  if (old && unsaved(old)) { save(old); return; } // these words may be nowhere else. If there are two versions, both stay
  const s = awake(got);
  s.draft = old ? old.draft : draftOf(id) || '';
  if (old?.items.length) { const [was, now] = [stampsOf(old), stampsOf(s)]; const by = new Map(old.items.map((it) => [it.id, it])); s.items = s.items.map((it) => (was.get(it.id) === now.get(it.id) ? by.get(it.id) : it)); } // what is the same need not be drawn again
  if (old) state.sessions[at] = s; else state.sessions.push(s);
  took(s);
  forgetCopy(id);
  said.delete(id);
  if (claimed) watch(id); else if (!s.asleep) settle(s);
  emit();
  if (id === state.currentId) measureContext(s);
}
// Another window is at work in this conversation. This one shows what that one saves, and goes on when it is done.
async function watch(id) {
  const r = rt(id);
  if (r.watching || atWork(id)) return;
  r.watching = true;
  emit();
  await whenFree(id);
  r.watching = false;
  await takeNotes(id);
  await reread(id);
  emit();
}
// The last words of a window that was closed before they were saved. Of the conversation `id` they are only in the store then.
async function takeNotes(id) { for (const one of await bringIn().catch(() => [])) if (one !== id) await reread(one); }
// Two windows never work in one conversation at the same time, and whoever goes on knows all of it. What is new in the
// other one is taken in first. If nothing was said there that you do not see here, the work begins at once. Otherwise your
// message goes back into the box, because you may want to read first. Comes back with the session the way it is now.
const BUSY = 'Another window is at work in this conversation. Wait until it is done there.';
const BEHIND = 'This conversation went on in another window. Have a look at how it stands now, then go on.';
// An answer that was cut off may have a few more words there, from the last moment before its window closed.
const growsTo = (it, more) => it.text === more.text || Boolean(it.stopped && more.stopped && more.text?.startsWith(it.text || ''));
const saysTheSame = (a, b) => a.length === b.length && a.every((it, i) => it.id === b[i].id && it.status === b[i].status && growsTo(it, b[i]));
async function takeOver(old, message) {
  const r = rt(old.id);
  const shown = old.items.filter((it) => it !== message);
  let [s, why] = [old, ''];
  r.claiming = true;
  await takeNotes(old.id);
  for (let round = 1; !why; round++) {
    if (!await claim(s.id)) { why = BUSY; s.items = shown; await reread(s.id); break; }
    if (!await wentOn(s.id).catch(() => false) && !await copyWentOn(s)) break;
    release(s.id);
    s.items = shown;
    await reread(s.id);
    await looking;
    await catchUp();
    s = state.sessions.find((x) => live.get(x.id) === r); // under another name now, if both had gone on
    if (round === 2 || !s || s.asleep || !saysTheSame(shown, s.items)) why = BEHIND; else if (message) s.items = [...s.items, message];
  }
  r.claiming = false;
  const early = r.early.splice(0);
  if (!why) { s.queue.push(...early); channel?.postMessage({ works: s.id }); save(s); return s; }
  const here = state.sessions.find((x) => live.get(x.id) === r) || current();
  here.items = here.items.filter((it) => it !== message);
  if (!unsaved(here)) dirty.delete(here.id);
  const back = [message, ...early].filter(Boolean);
  if (back.length) backToBox(here, back.map(typed).filter(Boolean).join('\n\n'), back.flatMap((m) => m.images || []));
  toast(why, why === BUSY ? 'error' : 'info');
  return null;
}
// For everything that changes what was said, or the files.
function onlyLooks(s) {
  if (rt(s.id).watching) toast(BUSY, 'error');
  return Boolean(rt(s.id).watching);
}

let started = false;
let leaving = 0;
const pageCloses = () => Date.now() - leaving < 2000; // the browser drops connections just before it closes or reloads a page
let channel = null; // tells other tabs what was saved
export async function init() {
  if (started) return;
  started = true;
  state.settings = { ...structuredClone(DEFAULTS), ...readKey('settings') };
  pass = readKey('pass') || '';
  const saved = readKey('providers') || [];
  state.providers = withKeys(saved);
  applyTheme();
  let unread = false;
  try { state.sessions = (await readSessions()).map(awake); } catch { state.sessions = []; unread = true; }
  for (const s of state.sessions) {
    took(s);
    const typed = draftOf(s.id);
    if (typed === null && s.draft) { keepDraft(s.id, s.draft); dirty.add(s.id); } else s.draft = typed || ''; // it used to be a part of the session
  }
  if (!state.sessions.length) state.sessions = [blank()];
  const { current: last } = readKey('index') || {};
  state.currentId = state.sessions.some((s) => s.id === last) ? last : sorted()[0].id;
  if (sessionStorage.getItem('planaria-new')) { // the last one did not let the page start, see app/error.js
    sessionStorage.removeItem('planaria-new');
    if (!isBlank(current())) { const s = blank(); state.sessions.unshift(s); state.currentId = s.id; }
  }
  Object.assign(shared, sharedNow(), { index: localStorage.getItem(`${PREFIX}index`) });
  await wake(current());
  state.ui.sidebar = window.innerWidth > 900;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', emit);
  addEventListener('beforeunload', (e) => { leaving = Date.now(); flushAndLeave(); if (!erased && [...live.values()].some((r) => r.working)) e.preventDefault(); });
  addEventListener('pagehide', flushAndLeave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  addEventListener('storage', otherTab);
  if (typeof BroadcastChannel !== 'undefined') { channel = new BroadcastChannel('planaria'); channel.onmessage = (e) => savedElsewhere(e.data).catch(() => {}); }
  addEventListener('hashchange', readHash);
  // You may go on in the desktop app now, or have been there: so the copies are made at once, and looked at again.
  addEventListener('blur', () => { flush()?.then(() => { if (toCopy.size && !round) copyRound(0); }); });
  addEventListener('focus', () => { if (state.loaded && (pass || !pairing)) lookAround(); });
  desktop?.onMenu((what) => ({ new: newSession, settings: () => openDialog('settings') })[what]?.());
  state.loaded = true;
  readHash();
  const s = current();
  if (s?.folder) refreshFolder(s);
  pollProcs();
  loadAccount();
  if (pass || !pairing) lookAround(true);
  if (unread && !keepsCopies()) toast(`This ${HERE} could not open what it keeps. Reload to try again. Until then your conversations are missing here, and nothing new is saved.`, 'error');
  emit();
}

const withKeys = (saved) => [
  ...BUILTIN.filter((b) => !(WEB && b.kind === 'chatgpt')).map((b) => ({ ...b, key: saved.find((p) => p.id === b.id)?.key || '', ...(b.kind === 'chatgpt' && { via: onPlan, signedIn: state.account.signedIn }) })),
  ...saved.filter((p) => p?.baseUrl && !BUILTIN.some((b) => b.id === p.id)),
];

// Another tab changed something. Its version wins unless this tab is in the middle of that session.
function otherTab(e) {
  if (!e.key?.startsWith(PREFIX) || e.newValue === null) return;
  const name = e.key.slice(PREFIX.length);
  if (!['pass', 'settings', 'providers'].includes(name)) return;
  if (name === 'pass') { pass = readKey('pass') || ''; state.ui.locked = false; }
  if (name === 'settings') { state.settings = { ...structuredClone(DEFAULTS), ...readKey('settings') }; applyTheme(); }
  if (name === 'providers') {
    const before = state.providers;
    state.providers = withKeys(readKey('providers') || []);
    for (const p of [...before, ...state.providers]) { const [a, b] = [before, state.providers].map((list) => list.find((x) => x.id === p.id)); if (a?.key !== b?.key || a?.baseUrl !== b?.baseUrl) delete state.models[p.id]; }
  }
  if (name in shared) shared[name] = sharedNow()[name];
  emit();
}
async function savedElsewhere({ saved, works, gone, reset }) {
  if (reset === 'done') { window.location.reload(); return; }
  if (reset) {
    erased = true;
    stopWriting();
    stopCopies();
    for (const s of state.sessions) stop(s.id);
    setTimeout(() => window.location.reload(), 10_000); // also when the other tab was closed meanwhile
  }
  if (erased) return;
  if (gone) { stop(gone); forget(gone); emit(); return; }
  if (works) watch(works);
  if (!saved) return;
  const r = rt(saved);
  const look = () => { r.look = null; r.readAt = Date.now(); return reread(saved).catch(() => {}); };
  if (!r.watching) await look(); else r.look ??= setTimeout(look, Math.max(0, r.readAt + 1000 - Date.now())); // a reply that grows is saved all the time
}

export async function resetEverything() {
  channel?.postMessage({ reset: 'begin' });
  for (const s of state.sessions) { stop(s.id); closeAgents(s); }
  // They go from memory first. Whatever is still being saved finds nothing, and cannot come back after the wipe.
  state.sessions = [blank()];
  state.currentId = state.sessions[0].id;
  toCopy.clear();
  dirty.clear();
  clearTimeout(saveTimer); saveTimer = null;
  const [, copies] = await Promise.allSettled([wipe(), wipeCopies(local)]);
  dirty.clear();
  clearTimeout(saveTimer); saveTimer = null;
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX) && k !== `${PREFIX}pass`) localStorage.removeItem(k);
  for (const name of Object.keys(shared)) delete shared[name];
  channel?.postMessage({ reset: 'done' });
  live.clear();
  stopBench();
  kept.clear();
  Object.assign(state.bench, { rows: [], spent: 0, note: '' });
  state.settings = structuredClone(DEFAULTS);
  state.providers = withKeys([]);
  state.models = {};
  state.sessions = [blank()];
  state.currentId = state.sessions[0].id;
  state.ui = { ...state.ui, dialog: null, menu: null, search: '', pane: false };
  if (copies.status === 'fulfilled') catchUp(); else if (!WEB) copiesLeft(copies.reason);
  applyTheme();
  emit();
}

// ---------- settings and theme ----------

export function setSetting(name, value) { state.settings[name] = value; if (name === 'theme') applyTheme(); save(); emit(); }
export const isOwn = (m) => { const p = provider(m?.provider); return Boolean(p) && isNear(p); };
export const isPlan = (m) => { const p = provider(m?.provider); return Boolean(p) && isIncluded(p) && !isNear(p); };
export const isDark = () => (state.settings.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : state.settings.theme === 'dark');
function applyTheme() {
  const { theme } = state.settings;
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
  desktop?.theme(theme);
}
export async function setNotify(on) {
  if (on && typeof Notification !== 'undefined' && Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') { toast(desktop ? 'Notifications are switched off for Planaria in the settings of this computer.' : 'Your browser is blocking notifications for this page.', 'error'); return; }
  setSetting('notify', on);
}

export const ui = (changes) => { Object.assign(state.ui, changes); emit(); };
export const openDialog = (type, extra = {}) => ui({ dialog: { type, ...extra }, menu: null });
export const closeDialog = () => ui({ dialog: null });
export const toggleMenu = (name) => ui({ menu: state.ui.menu === name ? null : name });

// ---------- sessions ----------

export function sorted() { return [...state.sessions].sort((a, b) => b.pinned - a.pinned || b.updated - a.updated); }
// What was said in the sessions that are not open is read with the first search.
const said = new Map();
const talkIn = (s) => s.items.map((it) => (it.type === 'user' || it.type === 'assistant' ? it.text : '')).join(' ');
let reading = null;
const readAllTalk = () => { reading ??= (async () => { for (const s of state.sessions.filter((x) => x.asleep && !said.has(x.id))) { const got = await readSession(s.id).catch(() => null); said.set(s.id, got ? talkIn(got) : ''); } })().finally(() => { reading = null; emit(); }); };
export function visibleSessions() {
  const words = state.ui.search.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length && state.sessions.some((s) => s.asleep && !said.has(s.id))) readAllTalk();
  const match = (s) => { if (!words.length) return true; const hay = `${s.title} ${s.folder || ''} ${s.asleep ? said.get(s.id) || '' : talkIn(s)}`.toLowerCase(); return words.every((w) => hay.includes(w)); };
  const all = sorted().filter(match);
  return { active: all.filter((s) => !s.archived), archived: all.filter((s) => s.archived) };
}
const holdsNothing = (s) => !lengthOf(s) && !Object.keys(s.files).length && !s.folder; // nothing in it is worth a copy on disk
const isBlank = (s) => holdsNothing(s) && !s.draft && !rt(s.id).working;

export function select(id) {
  const s = byId(id);
  if (!s) return; // gone by now, as when you click an old notification
  state.currentId = id;
  state.ui.menu = null;
  if (window.innerWidth <= 900) state.ui.sidebar = false;
  wake(s);
  if (s.folder && !rt(id).info) refreshFolder(s);
  save();
  if (!isBlank(s)) saveShared(); // at once, so this one is open again after a crash
  emit();
}
export function newSession({ folder } = {}) {
  let s = state.sessions.find((x) => isBlank(x) && !x.archived);
  if (!s) { s = blank(); state.sessions.unshift(s); }
  const from = current();
  if (from && from !== s) Object.assign(s, { model: from.model || s.model, effort: from.effort, planner: from.planner, sources: { ...from.sources, pins: [], docs: [], sessions: [] } });
  s.updated = Date.now();
  select(s.id);
  if (folder) openFolder(s, folder);
  save(s);
  if (!isTouch()) document.querySelector('[data-testid="composer-input"]')?.focus();
  return s;
}
export function changeSession(id, changes) { const s = byId(id); if (!s) return; Object.assign(s, changes); save(s); emit(); }
export function rename(id, title) { const t = title.trim().slice(0, 120); if (t) changeSession(id, { title: t, named: true }); }
export function archive(id, on) {
  changeSession(id, { archived: on });
  if (on && state.currentId === id) { const next = visibleSessions().active[0]; if (next) select(next.id); else newSession(); }
}
// The programs of a session end with it, and also when its conversation starts over.
const closing = new Map(); // session id → until its programs are gone
function closeAgents(s) { if (s?.agents) { s.agents = undefined; closing.set(s.id, local('agent', { what: 'close', key: s.id }).catch(() => {}).finally(() => closing.delete(s.id))); } }
function forget(id) {
  removed.add(id);
  state.sessions = state.sessions.filter((s) => s.id !== id);
  live.delete(id);
  dirty.delete(id);
  if (!state.sessions.length) state.sessions = [blank()];
  if (state.currentId === id) select((visibleSessions().active[0] || state.sessions[0]).id);
}
export function removeSession(id) {
  stop(id);
  closeAgents(byId(id));
  forget(id);
  dropSession(id).then(() => channel?.postMessage({ gone: id }), () => {});
  dropEverywhere(id);
  save();
  emit();
}
// A copy with the same conversation and files, for trying another model from exactly this point.
export async function duplicate(id) {
  const s = byId(id);
  if (!s) return;
  await wake(s);
  const copy = repair({ ...structuredClone(s), id: uid(12), title: `${s.title} (copy)`, named: true, agents: undefined, pinned: false, created: Date.now(), updated: Date.now(), queue: [] });
  state.sessions.unshift(copy);
  keepDraft(copy.id, copy.draft);
  save(copy);
  select(copy.id);
}
export function clearSession(s) {
  if (onlyLooks(s)) return;
  stop(s.id);
  closeAgents(s);
  Object.assign(s, { items: [], goal: null, plan: [], queue: [], allow: {}, originals: {}, usage: blank().usage, preview: null });
  if (!s.named) s.title = 'New session';
  live.delete(s.id);
  if (s.folder) refreshFolder(s);
  save(s);
  emit();
}
const add = (s, item) => {
  const it = { id: uid(), at: Date.now(), rev: 0, ...(item.type === 'tool' && { place: placeOf(s) }), ...item };
  s.items.push(it);
  if (s.lead) { it.lane = s.id; s.lead.items.push(it); }
  return it;
};
// The conversation of the main model. What a team did in between carries the name of its lane: it is kept and shown, and
// can be looked up, but the main line holds only its reports.
export const lineOf = (s) => (s.lead ? s.items : s.items.filter((it) => !it.lane));
const drop = (s, it) => { s.items = s.items.filter((x) => x !== it); if (s.lead) s.lead.items = s.lead.items.filter((x) => x !== it); };
// A reply without anything in it leaves nothing behind.
const isEmpty = (it) => it.type === 'assistant' && !it.text && !it.thinking && !it.calls?.length;
function sweep(s) {
  s.items = s.items.filter((it) => !isEmpty(it));
  if (s.lead) s.lead.items = s.lead.items.filter((it) => it.lane !== s.id || !isEmpty(it));
}

// ---------- providers and models ----------

export const provider = (id) => state.providers.find((p) => p.id === id);
export const modelKey = (m) => (m ? `${m.provider}::${m.id}` : '');
export const hidden = (key) => (key ? `••••${key.length >= 12 ? key.slice(-4) : ''}` : '');
export const usable = (p) => !needsKey(p);

export function setKey(id, key) {
  const p = provider(id);
  if (!p) return;
  p.key = String(key).trim();
  delete state.models[id];
  save();
  emit();
}
export function saveMachine({ id, name, kind, address, key, window: size }) {
  const got = readAddress(address, kind);
  if (got.error) return got;
  const old = id && provider(id);
  const next = { id: id || `m${uid(6)}`, kind, name: name.trim() || KINDS[kind].label, baseUrl: got.url, key: key === null && old ? old.key : String(key || '').trim(), window: Number(size) > 0 ? Number(size) : null };
  // A saved key is only ever sent to the address it was entered for.
  if (old && key === null && old.key && new URL(old.baseUrl).origin !== new URL(got.url).origin) return { error: 'The address changed, so please enter the key again for the new one.' };
  state.providers = old ? state.providers.map((p) => (p === old ? next : p)) : [...state.providers, next];
  delete state.models[next.id];
  save();
  emit();
  loadModels(next, true);
  return { provider: next };
}
export function removeMachine(id) {
  state.providers = state.providers.filter((p) => p.id !== id || p.builtin);
  delete state.models[id];
  state.settings.recent = state.settings.recent.filter((m) => m.provider !== id);
  save();
  emit();
}

const FRESH = 5 * 60_000;
const loading = new Map();
export function loadModels(p, force = false) {
  const have = state.models[p.id];
  if (!usable(p)) return Promise.resolve(null);
  if (p.kind === 'agent') { state.models[p.id] ??= { at: Date.now(), models: agentModels(p) }; return Promise.resolve(state.models[p.id]); }
  if (!force && have?.models && Date.now() - have.at < FRESH) return Promise.resolve(have);
  if (loading.has(p.id)) return loading.get(p.id);
  state.models[p.id] = { ...have, loading: true };
  emit();
  const job = listModels(p).then(({ models, ms }) => ({ at: Date.now(), models, ms }), (e) => ({ at: Date.now(), models: have?.models || null, error: e.message }))
    .then((result) => { loading.delete(p.id); if (provider(p.id) === p) state.models[p.id] = result; emit(); return result; });
  loading.set(p.id, job);
  return job;
}
// Every machine is asked at the same time, so one that is asleep never holds up the rest.
export const loadAllModels = (force) => Promise.all(state.providers.map((p) => loadModels(p, force)));

// An agent chooses its model itself, or offers a few of its own.
const agentModels = (p) => {
  const facts = { context: p.size || null, priceIn: null, priceOut: null, tools: true, vision: p.images !== false, effort: true };
  const own = (p.models || []).filter((m) => m.id !== 'default');
  return [{ id: 'default', name: p.name, ...facts }, ...own.map((m) => ({ id: m.id, name: `${p.name}: ${m.name}`, about: m.about, ...facts }))];
};
export async function connectAgent(agent, { command = '', plan = '' } = {}) {
  state.agents.busy = agent;
  state.agents.error = '';
  emit();
  try {
    const got = await local('agent', { what: 'models', agent, command });
    const old = state.providers.find((p) => p.kind === 'agent' && p.agent === agent && p.command === command);
    const next = { id: old?.id || (agent === 'custom' ? `a${uid(6)}` : `agent-${agent}`), kind: 'agent', agent, command, plan, name: got.name, baseUrl: 'http://agent.invalid/v1', key: '', models: got.models, images: got.images, size: old?.size };
    state.providers = old ? state.providers.map((p) => (p === old ? next : p)) : [...state.providers, next];
    delete state.models[next.id];
    loadModels(next);
    save();
  } catch (e) { state.agents.error = e.message; }
  state.agents.busy = '';
  await listAgents();
}
export async function listAgents() {
  try { state.agents.known = (await local('agent', { what: 'list' })).agents; } catch { /* shown as nothing found */ }
  emit();
}

// The first start: what can do the work is often on this computer already.
let searching = false;
export async function lookNearby() {
  if (searching || WEB) return;
  searching = true;
  const [got] = await Promise.all([local('computer', { look: true }).catch(() => ({})), listAgents()]);
  searching = false;
  state.near = got.servers || [];
  emit();
}
export async function startWithServer({ kind, address }) {
  const { provider: p } = saveMachine({ name: KINDS[kind].label, kind, address });
  const got = await loadModels(p);
  if (got.models?.length === 0 && kind === 'ollama') openDialog('get-model', { machine: p.id }); else ui({ menu: 'model' });
}
export async function startWithAgent(a) {
  await connectAgent(a.id, a);
  if (!state.agents.error) pickModel({ provider: `agent-${a.id}`, id: 'default' });
}

export const findModel = (m) => (m && state.models[m.provider]?.models?.find((x) => x.id === m.id)) || null;
export const modelLabel = (m) => (m ? findModel(m)?.name || m.id : 'Pick a model');

export function pickModel(m, s = current()) {
  s.model = { provider: m.provider, id: m.id };
  state.settings.lastModel = s.model;
  state.settings.recent = [s.model, ...state.settings.recent.filter((x) => modelKey(x) !== modelKey(m))].slice(0, 6);
  state.ui.menu = null;
  rt(s.id).help = null; // your choice counts from the next step on, also while another one helps
  rt(s.id).wake?.();
  save(s);
  emit();
  measureContext(s); // so that the line under the conversation can say what the new model gets
}

// After a switch: what the model you picked gets with your next message. Counted, not hoped for.
export function goesOn(s) {
  const r = rt(s.id);
  const p = provider(s.model?.provider);
  const key = modelKey(s.model);
  const line = lineOf(s);
  const last = line.findLast((it) => it.type === 'assistant' && !it.gone);
  if (!p || r.working || !last?.by || last.by.key === key || r.use?.key !== key) return null;
  const items = line.slice(line.findLastIndex((it) => it.type === 'compact') + 1).filter((it) => !it.gone);
  const steps = items.filter((it) => it.type === 'tool');
  return {
    name: modelLabel(s.model), said: items.filter((it) => (it.type === 'user' && !it.auto) || (it.type === 'assistant' && it.text)).length, steps: steps.length,
    tokens: r.use.parts.conversation, left: r.use.left, window: r.use.window, kept: steps.filter((it) => it.only && !mayOf(p)(it.only)).length,
    results: isAside(s, key), team: s.items.some((it) => it.team), short: items.length < line.filter((it) => !it.gone).length,
  };
}

// Back to the model used before this one, and forth again, like cd - in a shell.
export function swapModel(s = current()) {
  const here = modelKey(s.model);
  const last = state.settings.recent.find((m) => modelKey(m) !== here && provider(m.provider));
  if (!last) { toast('There is no other model to go back to yet.'); return; }
  pickModel(last, s);
  toast(`Now using ${modelLabel(last)} on ${provider(last.provider).name}`);
}

// What is known about a model: from the list, and for Ollama from the machine itself.
const inspected = new Map();
async function details(p, id) {
  const key = modelKey({ provider: p.id, id });
  if (!state.models[p.id]?.models) await loadModels(p);
  const listed = findModel({ provider: p.id, id }) || { id, name: id };
  if (p.kind === 'ollama' && !inspected.has(key)) inspected.set(key, await inspectModel(p, id));
  const info = { ...listed, ...inspected.get(key) };
  if (p.kind === 'agent') return info;
  if (state.settings.noEffort[key]) info.effort = false;
  if (state.settings.textTools[key]) info.tools = false;
  Object.assign(info, state.settings.quirks[key]);
  const own = state.settings.prices[key];
  if (own && info.priceIn == null) Object.assign(info, { priceIn: own.in / 1e6, priceOut: own.out / 1e6 });
  return info;
}
// ---------- getting models for your own machines ----------

const pullKey = (p, name) => `${p.id}::${name}`;
export const pullOf = (p, name) => state.pulls[pullKey(p, name)];
export const pullsOf = (p) => Object.values(state.pulls).filter((x) => x.on === p.id);
export async function getModel(p, name) {
  const id = name.trim().replace(/^ollama (run|pull) +/, '');
  if (!id || pullOf(p, id)?.busy) return;
  const x = { on: p.id, name: id, busy: true, done: 0, total: 0, status: '', error: '', control: new AbortController() };
  state.pulls[pullKey(p, id)] = x;
  emit();
  try {
    await pullModel(p, id, x.control.signal, (step) => { Object.assign(x, step); emitSoon(200); });
    delete state.pulls[pullKey(p, id)];
    toast(`${id} is ready on ${p.name}.`);
    await loadModels(p, true);
  } catch (e) { Object.assign(x, { busy: false, error: e.kind === 'stopped' ? '' : e.message }); if (e.kind === 'stopped') delete state.pulls[pullKey(p, id)]; }
  emit();
}
export const stopPull = (p, name) => pullOf(p, name)?.control.abort();
export const hasModel = (p, name) => (state.models[p.id]?.models || []).find((m) => m.id === name || m.id === `${name}:latest`);
// How much memory a machine has: asked for this computer, told by you for the others.
export const memoryOf = (p) => state.settings.memory[p.id] || 0;
export function setMemory(p, gb) { setSetting('memory', { ...state.settings.memory, [p.id]: gb }); }
export async function findMemory(p) {
  if (memoryOf(p) || !/^https?:\/\/(localhost|127\.0\.0\.1)\b/.test(p.baseUrl)) return;
  const { memory } = await local('computer').catch(() => ({}));
  if (memory && !memoryOf(p)) setMemory(p, MEMORY.findLast((n) => n <= Math.round(memory / 2 ** 30) + 1) || MEMORY[0]);
}
export { MEMORY, SHELF, fitsIn, lacksRefusals };

export const LOCAL_WINDOW = 32_768;
function windowOf(p, info) {
  if (p.kind === 'ollama') return Math.min(p.window || LOCAL_WINDOW, info?.max || Infinity);
  return p.window || info?.context || (isNear(p) ? LOCAL_WINDOW : p.kind === 'agent' ? 200_000 : 128_000);
}
export function matchModel(words) {
  const want = words.toLowerCase().split(/\s+/).filter(Boolean);
  const all = state.providers.flatMap((p) => (state.models[p.id]?.models || []).map((m) => ({ provider: p.id, id: m.id, text: `${m.name} ${m.id} ${p.name}`.toLowerCase() })));
  const hits = all.filter((m) => want.every((w) => m.text.includes(w)));
  return hits.find((m) => state.settings.recent.some((r) => modelKey(r) === modelKey(m))) || hits.sort((a, b) => a.id.length - b.id.length)[0] || null;
}

// ---------- the local server ----------

// With the `planaria` command the server only answers a browser that holds its pass. The command opens the app with a
// code that works once, and the pass is kept here in exchange. A server started by hand has no pass.
let pass = '';
let pairing = null;
async function pair(code) {
  try {
    const res = await fetch('/api/local', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Planaria': '1' }, body: JSON.stringify({ op: 'pair', code }) });
    const got = await res.json();
    if (!res.ok) throw new Error(got.error);
    pass = got.pass;
    localStorage.setItem(`${PREFIX}pass`, JSON.stringify(pass));
    state.ui.locked = false;
  } catch (e) { toast(e.message, 'error'); }
  pairing = null;
  emit();
}

async function knock(op, args, signal) {
  if (WEB) throw new ToolError('That needs the app on your computer. The web version cannot reach folders and commands.');
  await pairing;
  try {
    return await fetch('/api/local', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Planaria': '1', ...(pass && { 'X-Planaria-Pass': pass }) }, body: JSON.stringify({ op, ...args }), signal, cache: 'no-store' });
  } catch (e) {
    if (signal?.aborted) throw new ModelError('Stopped.', 'stopped');
    throw new ToolError(`The local server is not answering. ${desktop ? 'Close Planaria and open it again.' : 'Is the terminal running Planaria still open?'}`);
  }
}
// A browser opens at most six connections to one address. Work that streams through this server keeps one open, so at
// most five run at once and the rest wait. That way an approval or a Stop always gets through.
const lanes = { busy: 0, line: [] };
const LANES = 5;
async function streamed(op, args, signal) {
  if (lanes.busy >= LANES) await new Promise((resolve, reject) => { lanes.line.push(resolve); signal?.addEventListener('abort', () => { const at = lanes.line.indexOf(resolve); if (at >= 0) { lanes.line.splice(at, 1); reject(new ModelError('Stopped.', 'stopped')); } }, { once: true }); });
  lanes.busy++;
  let held = true;
  const free = () => { if (held) { held = false; lanes.busy--; lanes.line.shift()?.(); } };
  signal?.addEventListener('abort', free, { once: true });
  let res;
  try { res = await knock(op, args, signal); } catch (e) { free(); throw e; }
  if (!res.body) { free(); return res; }
  const reader = res.body.getReader();
  const body = new ReadableStream({
    async pull(to) { try { const { done, value } = await reader.read(); if (done) { free(); to.close(); } else to.enqueue(value); } catch (e) { free(); to.error(e); } },
    cancel(why) { free(); return reader.cancel(why); },
  });
  return new Response(body, { status: res.status, headers: res.headers });
}
export const mustWait = () => lanes.busy >= LANES;
const isStream = (op, args) => op === 'run' || (op === 'agent' && args.what === 'prompt');
export async function local(op, args = {}, signal) {
  const res = await (isStream(op, args) ? streamed : knock)(op, args, signal);
  if (res.ok && res.headers.get('content-type')?.includes('x-ndjson')) return res;
  const data = await res.json().catch(() => { throw new ToolError('The local server gave an unreadable answer.'); }); // cut off, for example
  if (data.code === 'pass' && !state.ui.locked) { state.ui.locked = true; emit(); }
  if (!res.ok) throw Object.assign(new ToolError(data.error || 'The local server refused.'), { code: data.code });
  return data;
}

// ---------- your ChatGPT plan ----------

// Requests on the plan go through the local server, which holds the sign-in. Its own problems are told apart from
// answers of OpenAI by their short code.
async function onPlan(what, body, signal) {
  const res = await (what === 'responses' ? streamed : knock)('chatgpt', { what, body }, signal);
  if (res.ok) return res;
  const raw = await res.text();
  let own; try { own = JSON.parse(raw); } catch { own = null; }
  if (typeof own?.error === 'string' && own.code) { if (own.code === 'signed-out') await loadAccount(); throw new ModelError(own.error, own.code === 'offline' ? 'offline' : 'key'); }
  return new Response(raw, { status: res.status, headers: res.headers });
}
export async function loadAccount() {
  if (WEB) return;
  const p = provider('chatgpt');
  try { state.account = await local('chatgpt', { what: 'status' }); } catch { return; }
  if (p.signedIn !== state.account.signedIn) { p.signedIn = state.account.signedIn; delete state.models.chatgpt; if (p.signedIn) loadModels(p, true); }
  emit();
}
const tries = { chatgpt: 0, openrouter: 0 }; // a sign-in can be started again when its tab was closed, and then only the last one is waited for
export async function signInChatgpt(fresh = false) {
  const mine = ++tries.chatgpt;
  const tab = desktop ? null : window.open('', '_blank'); // opened by the click itself, or the browser would block it
  try {
    const { url } = await local('chatgpt', { what: 'signin', fresh });
    if (tab) { tab.opener = null; tab.location.href = url; } else if (desktop) window.open(url); else window.location.assign(url);
  } catch (e) { tab?.close(); toast(e.message, 'error'); return; }
  state.account = { ...state.account, pending: true, problem: '' };
  emit();
  for (let i = 0; i < 400 && mine === tries.chatgpt && state.account.pending; i++) { await new Promise((r) => { setTimeout(r, 1500); }); await loadAccount(); }
  if (mine !== tries.chatgpt) return;
  if (state.account.signedIn) toast('Your ChatGPT plan is connected.'); else if (state.account.problem) toast(state.account.problem, 'error');
}
export async function signOutChatgpt() {
  try { const got = await local('chatgpt', { what: 'signout' }); if (got.note) toast(got.note, 'error'); } catch (e) { toast(e.message, 'error'); }
  await loadAccount();
}

// Signing in with OpenRouter makes a key for this app, with nothing to copy (openrouter.ai/docs, OAuth PKCE). Their page
// sends back a code. Only whoever has the secret that belongs to it can turn it into the key, and that stays in this page.
const SECRET = `${PREFIX}secret`;
const asText = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export async function signInOpenrouter() {
  const mine = ++tries.openrouter;
  const tab = WEB || desktop ? null : window.open('', '_blank'); // by the click itself, or the browser would block it
  const secret = asText(crypto.getRandomValues(new Uint8Array(48)));
  const proof = asText(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
  const page = (callback) => `https://openrouter.ai/auth?${new URLSearchParams({ callback_url: callback, code_challenge: proof, code_challenge_method: 'S256', key_label: 'Planaria', limit: '10' })}`; // the limit in dollars can be changed there
  if (WEB) { // it comes back to this page, see backFromOpenrouter
    sessionStorage.setItem(SECRET, secret);
    await flush();
    window.location.assign(page(`${window.location.origin}${window.location.pathname}`));
    return;
  }
  let callback;
  try {
    ({ callback } = await local('openrouter', { what: 'signin' }));
    if (tab) { tab.opener = null; tab.location.href = page(callback); } else if (desktop) window.open(page(callback)); else window.location.assign(page(callback));
  } catch (e) { tab?.close(); toast(e.message, 'error'); return; }
  state.joining = true;
  emit();
  let got = { waiting: true };
  for (let i = 0; i < 400 && mine === tries.openrouter && got.waiting; i++) { await new Promise((r) => { setTimeout(r, 1500); }); got = await local('openrouter', { what: 'wait', callback }).catch(() => got); }
  if (mine !== tries.openrouter) return;
  state.joining = false;
  emit();
  if (got.code) await getKey(got.code, secret); else toast('Nothing came back from OpenRouter. Try it again, or paste a key.', 'error');
}
async function getKey(code, secret) {
  try {
    const p = provider('openrouter');
    const res = await fetch(`${p.baseUrl}/auth/keys`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, code_verifier: secret, code_challenge_method: 'S256' }), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    const got = await res.json().catch(() => ({}));
    if (!res.ok || typeof got.key !== 'string' || !got.key) throw new Error(`It answered with ${res.status}.`);
    setKey('openrouter', got.key);
  } catch (e) { emit(); toast(`OpenRouter could not be connected. ${e.message} Try it again, or paste a key.`, 'error'); return; }
  toast('OpenRouter is connected.');
  await loadModels(provider('openrouter'), true);
  if (!current().model) ui({ dialog: null, menu: 'model' });
}
function backFromOpenrouter() {
  const code = new URLSearchParams(window.location.search).get('code');
  const secret = sessionStorage.getItem(SECRET);
  sessionStorage.removeItem(SECRET);
  if (code || secret) history.replaceState(null, '', window.location.pathname);
  if (code && secret) getKey(code, secret); else if (secret) toast('OpenRouter was not connected.'); else if (code) toast('This sign-in began in another window. Go on there, or sign in here again.');
}

// The web version can show a conversation from a folder and go on talking in it, but the folder itself is out of reach.
export const isAway = (s) => WEB && Boolean(s?.folder);
export async function refreshFolder(s) {
  const r = rt(s.id);
  if (isAway(s)) { r.info = { away: true }; r.folderError = null; emit(); return r.info; }
  try { r.info = await local('check', { root: s.folder }); r.folderError = null; } catch (e) { r.folderError = e.message; r.info = null; }
  emit();
  return r.info;
}
// While a model works the folder stays, or its next step would land in the other one.
const folderStays = (s) => (rt(s.id).working || rt(s.id).watching ? 'This conversation is at work. Stop it first, then change the folder.' : '');
export async function openFolder(s, path) {
  const { menu, dialog } = state.ui; // where it was chosen. That closes when the folder is open, and nothing else
  const info = await local('check', { root: path });
  const stays = folderStays(s);
  if (stays) throw new ToolError(stays);
  const loose = !s.folder && Object.keys(s.files).length > 0;
  if (s.folder !== info.root) Object.assign(s, { folder: info.root, originals: {}, preview: null });
  const r = rt(s.id);
  Object.assign(r, { info, folderError: null, tree: {}, open: new Set(), viewer: null, changes: null, seen: {}, loaded: null, use: null });
  state.settings.folders = [info.root, ...state.settings.folders.filter((f) => f !== info.root)].slice(0, 8);
  const { ui: now } = state;
  Object.assign(now, { menu: now.menu === menu ? null : now.menu, dialog: loose ? { type: 'bring', id: s.id } : now.dialog === dialog ? null : now.dialog });
  save(s);
  emit();
  return info;
}
// What the private workspace holds can come along into the folder. Nothing that is there already is written over, and files
// that other tools run or obey on their own stay behind.
export async function bringFiles(s) {
  const root = s.folder;
  if (!root || folderStays(s)) return;
  const ws = spaceOf(s);
  const [came, left] = [[], []];
  for (const [path, text] of Object.entries(s.files)) {
    try { if (isAutorunPath(path)) throw new ToolError('This one runs by itself.'); await ws.write(path, text, null); came.push(path); } catch { left.push(path); }
  }
  if (s.folder !== root || folderStays(s)) return;
  for (const path of came) if (!(path in s.originals)) s.originals[path] = null;
  sayPlace(s, came, left);
  changed(s);
  save(s);
  emit();
  const those = (names) => (names.length === 1 ? names[0] : `${names.length} files`);
  toast(`${came.length ? `Copied ${those(came)} into the folder.` : 'Nothing was copied.'}${left.length ? ` Left out, because the folder has them already or other tools would run them: ${listed(left)}.` : ''}`, came.length ? 'info' : 'error');
}
export function usePrivate(s) {
  const stays = folderStays(s);
  if (stays) { ui({ menu: null }); toast(stays, 'error'); return; }
  Object.assign(s, { folder: null, originals: {}, preview: null });
  Object.assign(rt(s.id), { info: null, folderError: null, tree: {}, open: new Set(), viewer: null, changes: null, seen: {}, loaded: null, use: null });
  state.ui.menu = null;
  save(s);
  emit();
}
export async function openInNew(path) { const s = newSession(); try { await openFolder(s, path); } catch (e) { toast(e.message, 'error'); } }
// The desktop app has the folder window of this computer. A browser never tells a page where a folder is.
export async function chooseFolder(s) {
  if (!desktop) { openDialog('folder', { id: s.id }); return; }
  ui({ menu: null });
  const path = await desktop.pickFolder();
  if (path) await openFolder(s, path).catch((e) => toast(e.message, 'error'));
}
// `planaria .` in a terminal opens http://localhost:8766/#folder=/path. A link on a website could do the same, so the
// folder is only ever opened after the person confirms it. No website can lead the desktop app anywhere.
function readHash() {
  if (WEB) { backFromOpenrouter(); return; }
  const given = new URLSearchParams(window.location.hash.slice(1));
  if (!given.has('folder') && !given.has('code')) return;
  history.replaceState(null, '', window.location.pathname);
  if (given.get('code')) { pairing = pair(given.get('code')); pairing.then(() => lookAround(true), () => {}); }
  const folder = given.get('folder');
  if (folder) { if (desktop) openInNew(folder); else openDialog('confirm-folder', { path: folder }); }
}
const spaceOf = (s, signal) => (s.folder ? folderWorkspace(s.folder, (op, args) => local(op, args, signal)) : privateWorkspace(s.files));

// ---------- sending and the agent loop ----------

// What is typed but not sent yet, and the pictures for it. The very first conversation gets its place in the store with the
// first letter, or nobody would find the words again after a reload or a sign-in.
export function setDraft(s, text) { s.draft = text; keepDraft(s.id, text); if (text && !s.saved) save(s); emit(); }
export function setImages(s, list) { rt(s.id).images = list.slice(0, 8); emit(); }
function backToBox(s, text, images = []) {
  setDraft(s, [text, s.draft].filter(Boolean).join('\n\n'));
  if (images.length) setImages(s, [...images, ...rt(s.id).images]);
}

export function send(text, images = [], id = state.currentId) {
  const s = byId(id);
  const words = text.trim();
  if (!s || s.asleep || (!words && !images.length) || onlyLooks(s)) return false;
  askToKeep();
  const [, how, what] = /^\/(goal|team)\s+([\s\S]+)$/i.exec(words) || [];
  if (how && !(/goal/i.test(how) && NO_GOAL.test(what))) return post(s, what, images, /goal/i.test(how) ? { goal: true } : { everyone: true });
  if (words.startsWith('/') && !images.length) {
    const [, name, rest] = /^\/(\S*)\s*([\s\S]*)$/.exec(words);
    if (COMMANDS.some((c) => c.name === name.toLowerCase())) { setDraft(s, ''); runSlash(s, name.toLowerCase(), rest.trim()); return true; }
    if (/^[a-z]+$/i.test(name) && !rest) { toast(`There is no command /${name}. Type / to see the list.`, 'error'); return false; }
  }
  return post(s, words, images);
}
function post(s, text, images = [], more = {}) {
  const r = rt(s.id);
  if (more.everyone && !teamOf(s).length) { ui({ menu: 'team' }); toast('Tick the models of your team first.', 'error'); return false; }
  if (!s.model) { ui({ menu: 'model' }); if (state.providers.some(usable)) toast('Pick a model first.', 'error'); else toast('Connect a model first. Your words stay here.'); return false; }
  s.updated = Date.now();
  setImages(s, []);
  if (r.working) {
    setDraft(s, '');
    (r.claiming ? r.early : s.queue).push({ id: uid(), text, images, ...more });
    if (!more.everyone) for (const h of r.lanes) h.queue.push({ text, images }); // the team hears it at its next step, not only at the end
    if (!r.claiming) save(s);
    r.wake?.();
    emit();
    return true;
  }
  s.draft = ''; // what is kept of it goes when the turn has really begun
  runTurn(s, addUser(s, { text, images, ...more }));
  return true;
}
function addUser(s, { text, images, goal, everyone }) {
  const it = add(s, { type: 'user', text, images: images?.length ? images : undefined, goal: goal || undefined, everyone: everyone || undefined });
  if (!s.named && !s.items.some((x) => x.type === 'assistant')) s.title = shortTitle(text);
  return it;
}
// Every step knows in which place it was done. Models hear it when the work goes on in another one, because they would
// look there for what they did before.
const placeOf = (s) => s.folder || '';
const placeName = (place) => (place ? `the folder ${place}` : 'a private workspace inside the app');
const listed = (names) => (names.length > 40 ? `${names.slice(0, 40).join(', ')} and ${names.length - 40} more` : names.join(', '));
function sayPlace(s, came = [], left = []) {
  const last = s.items.findLast((it) => typeof it.place === 'string' || it.undo?.length);
  const [now, before] = [placeOf(s), last?.place ?? last?.undo.at(-1).in];
  if (before === undefined || before === now) return;
  const files = came.length ? `These files were copied from there: ${listed(came)}.${left.length ? ` Not copied: ${listed(left)}.` : ''}` : 'Files from there are only here if you find them.';
  say(s, 'place', `From here on, the work goes on in ${placeName(now)}. Until now it was in ${placeName(before)}. ${files}`).place = now;
}
// The way a message stood in the box, for when it goes back there.
const typed = (m) => (m.goal ? `/goal ${m.text}` : m.everyone ? `/team ${m.text}` : m.text);
const shortTitle = (text) => { const t = (text.split('\n').find((l) => l.trim()) || 'Image').trim(); return t.length <= 56 ? t : `${t.slice(0, 56).replace(/\s+\S*$/, '')}…`; };
export function unqueue(s, id) { s.queue = s.queue.filter((q) => q.id !== id); save(s); emit(); }

export function stop(id = state.currentId) {
  const s = byId(id);
  const r = live.get(id);
  if (!s || !r?.working) return false;
  r.control.abort();
  for (const w of r.waiting.values()) w.resolve({ stopped: true });
  const waiting = [...s.queue, ...r.early.splice(0)];
  s.queue = [];
  if (waiting.length) { setDraft(s, [s.draft, ...waiting.map(typed)].filter(Boolean).join('\n\n')); setImages(s, [...r.images, ...waiting.flatMap((q) => q.images || [])]); }
  emit();
  return true;
}

export async function retry(s) {
  if (rt(s.id).working || onlyLooks(s)) return;
  s.items = s.items.filter((it, i) => it.type !== 'note' || i < s.items.length - 1);
  runTurn(s);
}

async function runTurn(old, message) {
  const r = rt(old.id);
  if (r.working) return;
  Object.assign(r, { working: true, control: new AbortController(), calls: 0, started: Date.now(), status: '', repeats: 0, lastCall: '', spent: new Set(), met: new Set(), help: null, helpless: false, idle: 0, held: 0, ended: '' });
  emit();
  const s = old.bench ? old : await takeOver(old, message);
  if (!s) { r.working = false; emit(); return; }
  s.items = s.items.filter((it) => it !== message);
  sayPlace(s);
  if (message) { s.items.push(message); keepDraft(s.id, s.draft); }
  aim(s, message);
  copied.delete(s.id); // so the desktop app, or another browser, soon knows that it goes on here
  let result = 'done';
  try { await loop(s, r); } catch (e) {
    result = pageCloses() || e.kind === 'stopped' || r.control.signal.aborted ? 'stopped' : 'error';
    leaveTidy(s, result === 'stopped');
    if (pageCloses()) { /* the page is going away, and the reply is already marked as stopped */ } else if (result === 'stopped') add(s, { type: 'note', tone: 'quiet', text: 'Stopped.' });
    else add(s, { type: 'note', tone: 'error', text: sayWhy(e), fix: e.kind === 'key' || e.kind === 'policy' ? 'settings' : 'retry' });
  }
  r.working = false;
  r.waiting.clear();
  r.status = '';
  s.updated = Date.now();
  save(s);
  flush().finally(() => release(s.id)); // whoever waits for it finds all of it
  emit();
  if (result !== 'stopped' && !s.bench) notify(s, result === 'error' ? 'stopped with a problem' : r.ended || 'is finished');
}

// After a stop or an error nothing may stay open.
function leaveTidy(s, stopped) {
  for (const it of s.items) {
    if (it.type === 'assistant' && it.live) { it.live = false; if (stopped) it.stopped = true; touch(it); }
    if (it.type === 'tool' && (it.status === 'running' || it.status === 'waiting')) { endTeam(it); finishTool(it, 'stopped', `The user stopped this before it finished.${it.team ? `\n\n${teamReport(s.items, it)}` : ''}`); }
  }
  sweep(s);
}

const scrubAll = (text) => state.providers.reduce((t, p) => scrub(t, p.key), String(text));
function sayWhy(e) {
  if (e instanceof ModelError || e instanceof ToolError) return scrubAll(e.message);
  console.error('Planaria:', e.name);
  return scrubAll(`Something went wrong in the app: ${e.message}`);
}

function notify(on, what) {
  const s = leadOf(on);
  if (!(desktop ? !document.hasFocus() : document.hidden) || !state.settings.notify) return;
  desktop?.nudge();
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const n = new Notification('Planaria', { body: `"${s.title}" ${what}.`, tag: s.id });
  n.onclick = () => { window.focus(); select(s.id); n.close(); };
}

// Things the app says to the model by itself. They are shown in the conversation as one quiet line.
const NOTES = {
  check: ['asked the model to check its work', 'Before you finish: you changed files in this turn but did not check the result. Check it now, by running the tests or the build, running the logic with run_javascript, or reading the changed file back. If something is wrong, fix it. Then give your final answer.'],
  run: ['asked the model to try out what it changed'], // the text names the files, see tryOut()
  act: ['asked the model to make the change, not just describe it', 'No file has been changed in this turn yet. If the user asked for a change, make it now with your tools instead of describing it. If nothing needs to change, say why in one sentence.'],
  empty: ['asked the model to go on after an empty reply', 'Your last reply was empty. Take the next step with a tool, or give your final answer.'],
  cut: ['asked the model to go on after its reply was cut off', 'Your last reply was cut off because it got too long. Go on from where it stopped. Write long files in parts: the first part with write_file, then the rest with edit_file.'],
  loop: ['stopped the model because it was repeating itself', 'You were repeating the same text, so your reply was stopped. Do not write it again. Take the next step with one tool call, or give a short final answer.'],
  fresh: ['asked for a fresh look', 'The last attempts did not get there. Read the request again, look at the files as they are now, and find the real cause before you change anything. Then finish the job and run it to see that it works.'],
  look: ['asked for a second look at the finished work', 'Before this counts as finished, go through the request once more and compare it with what is really in the files. Read what was changed and run it with a few inputs. Fix whatever is missing or wrong. Then give the final answer.'],
  build: ['handed the plan to your model', 'The plan above is agreed. Now carry it out step by step with your tools. Do not only describe the steps.'],
  on: ['asked the model to go on', 'Go on from exactly where this stands.'],
  place: ['told the model where the work goes on'], // the text names both places, see sayPlace()
  goal: ['asked the model to go on, because the goal is not reached yet'], // the text names the goal, see lib/goal.js
};
const say = (s, note, text = NOTES[note][1]) => add(s, { type: 'user', auto: NOTES[note][0], text });

const requestOf = (s) => (s.work || lineOf(s).findLast((it) => it.type === 'user' && !it.auto)?.text || '').trim();
const RUNS = /\.(js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|php|java|swift|c|cpp|sh)$/i;
const canRun = (s, file) => (s.folder ? RUNS : /\.(js|mjs|cjs)$/i).test(file); // the private workspace only runs JavaScript

// Weak models forget half of the request, read a file back and call it tested. So they get the request once more, and
// are shown how to really try out what they changed.
function tryOut(s, files) {
  const how = s.folder ? 'Use run_command to run the project\'s tests or build, or a short script that calls the changed code with a few inputs and prints the results.'
    : `Use run_javascript with a snippet that imports the changed code, calls it with a few different inputs, and prints each result. Start it like this: import { … } from "./${files[0]}";`;
  return `Before you finish, go through the request again, part by part: "${clipMiddle(requestOf(s), 1200)}"
1. Is every part of it done, in every place it applies to? If you are not sure, search the project.
2. You changed ${files.join(', ')} but have not run it yet. Reading it back does not show that it works. ${how} Compare the results with what they should be, also for unusual inputs that the request mentions.
If something is missing or wrong, fix it and try again. Then give your final answer.`;
}

// The model you chose does the work. When it cannot, a stronger one can finish it, and with your next message yours is
// back. What counts as stuck is counted here, not judged by a model.
const helperOf = (s) => (s.lead ? null : s.bench ? s.bench.helper : state.settings.helper) || null;
async function stepIn(s, r, note, why) {
  const m = helperOf(s);
  if (!m || r.help || r.helpless || s.mode === 'plan' || modelKey(m) === modelKey(s.model) || !provider(m.provider) || !usable(provider(m.provider))) return false;
  Object.assign(r, { help: m, repeats: 0 });
  await details(provider(m.provider), m.id).catch(() => null); // so that it is called by its name
  if (note === 'fresh' && (s.bench ? s.bench.clean : state.settings.cleanStart)) {
    // A clean start: what was changed is taken back, and the attempt stays in sight but is not sent any more. So the
    // stronger model begins with your request and the files as they were.
    const tried = s.items.slice(s.items.findLastIndex((it) => it.type === 'user' && !it.auto && !it.lane) + 1);
    const left = await takeBack(s, tried);
    for (const it of tried) { Object.assign(it, { gone: true, undo: null }); touch(it); }
    Object.assign(r, { loaded: null, use: null, changes: null });
    r.touched.clear();
    changed(s);
    add(s, { type: 'note', tone: 'quiet', text: `${modelLabel(s.model)} ${why}. Its changes were taken back${left.size ? `, apart from ${[...left].join(', ')}, which something else has changed since` : ''}. ${modelLabel(m)} starts over.` });
    save(s);
    emit();
    return 'clean';
  }
  add(s, { type: 'note', tone: 'quiet', text: `${modelLabel(s.model)} ${why}. ${modelLabel(m)} ${note === 'look' ? 'looks it over' : 'steps in'}.` });
  say(s, note);
  return true;
}
// ---------- a goal ----------

// A goal belongs to the session and not to a model. Whoever is at work gets it, and it stays until it is reached.
const NO_GOAL = /^(off|clear|drop|none|stop|-)$/i;
const aim = (s, message) => { if (message?.goal) s.goal = { text: message.text, at: message.at }; };
export function setGoal(s, text) { s.goal = text ? { text, at: Date.now() } : null; save(s); emit(); }

// With a goal, a turn is not over because a model stops talking. It is over when one says that the goal is reached or
// that it needs you, and when nothing happens any more. Comes back with true when the work goes on.
async function pursue(s, r, rescue) {
  if (!s.goal || s.bench || s.mode === 'plan' || isAway(s)) return false;
  const line = lineOf(s);
  const since = line.slice(line.findLastIndex((it) => it.type === 'user' && (!it.auto || it.nudge)) + 1);
  const said = goalSaid(since.map((it) => (it.type === 'assistant' ? it.text : it.show?.kind === 'recap' ? it.show.summary : '')).join('\n'));
  if (said === 'reached') {
    add(s, { type: 'note', tone: 'goal', text: `Goal reached${goalSteps(s.items.filter((it) => it.at >= s.goal.at))}.` });
    s.goal = null;
    r.ended = 'has reached its goal';
    return false;
  }
  // It needs you, or you said no to something a moment ago. The goal stays, and your next message goes on with it.
  if (said === 'blocked' || since.some((it) => it.type === 'tool' && it.status === 'denied')) { r.ended = 'needs you to go on'; return false; }
  r.idle = since.some((it) => it.type === 'tool') ? 0 : r.idle + 1;
  if (r.idle === 2 && await rescue('does not get further')) return true;
  if (r.idle >= 3) {
    add(s, { type: 'note', tone: 'pause', text: 'Paused, because no step was taken towards the goal any more.', fix: 'continue' });
    r.ended = 'is paused before its goal is reached';
    return false;
  }
  r.help = null; // yours is back, and it can be helped again
  say(s, 'goal', goalNudge(s.goal.text)).nudge = true;
  return true;
}

// Nobody can go on right now: a plan has run out, or a machine is off. With a goal the work waits until somebody can,
// instead of ending in the middle of the night. A message from you or another model ends the wait at once.
const WAITS = [1, 2, 5, 10, 15]; // minutes, and then every 15
const DAY = 24 * 60;
async function holdOn(s, r, name, why) {
  const min = WAITS[Math.min(r.held, WAITS.length - 1)];
  if (r.held * 15 > DAY) return false;
  if (!r.held++) {
    add(s, { type: 'note', tone: 'quiet', text: `${name} ${why}, and nobody else can take over. The work waits and tries again by itself.` });
    notify(s, 'has to wait before it can go on');
  }
  const at = new Date(Date.now() + min * 60_000);
  r.status = `${name} ${why}. Trying again at ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}, or as soon as you write something or pick another model`;
  save(s);
  emit();
  await breathe(r, min * 60_000);
  r.status = '';
  r.spent.clear();
  return true;
}
// Why the next model on your list has to take over, in words.
const AWAY = { credit: 'has nothing left right now', offline: 'cannot be reached right now', busy: 'is overloaded right now', rate: 'is limiting requests right now' };

// Some services refuse a conversation that ends with a reply, so going on after one needs a word to the model.
function carryOn(s) {
  const end = lineOf(s).findLast((it) => it.type !== 'note' && !it.gone);
  if (end?.type !== 'assistant' || end.calls?.length || s.queue.length) return;
  if (s.goal && s.mode !== 'plan') say(s, 'goal', goalNudge(s.goal.text)).nudge = true; else say(s, 'on');
}

async function loop(s, r) {
  let planning = Boolean(s.planner) && s.mode !== 'plan' && modelKey(s.planner) !== modelKey(s.model) && usable(provider(s.planner.provider) || { baseUrl: 'https://x.invalid' });
  const unchecked = new Set(); // files changed since the last check
  let checks = 0;
  let acted = false; // a file was changed or a command was run
  let prods = 0; // times the model had to be asked to go on
  const failed = { edit: 0, run: 0 }; // in a row
  const did = { change: false, denied: false };
  const rescue = async (why) => {
    const how = await stepIn(s, r, 'fresh', why);
    if (how) Object.assign(failed, { edit: 0, run: 0 });
    if (how === 'clean') { unchecked.clear(); did.change = false; }
    return Boolean(how);
  };
  const nobody = { baseUrl: 'https://x.invalid' };
  const coached = s.relay ? s.relay.some((m) => wantsCoach(s, provider(m.provider) || nobody, m.id)) : wantsCoach(s, provider(s.model.provider) || nobody);
  carryOn(s);
  for (;;) {
    if (r.control.signal.aborted) throw new ModelError('Stopped.', 'stopped');
    // Messages typed meanwhile join at the next safe point, so they can steer work that is under way.
    for (const q of s.queue.splice(0)) aim(s, addUser(s, q));
    await noteChanges(s, r);
    await askAll(s, r);
    const most = mostCalls(s, r);
    if (s.bench?.stop()) throw new ModelError('Stopped at the spending cap.', 'stopped');
    if (r.calls >= most) { add(s, { type: 'note', tone: 'pause', text: `Paused after ${most} model calls in one turn, so nothing runs away.`, fix: 'continue' }); return; }
    if (planning && r.calls >= 12) planning = false;
    r.calls++;
    if (s.lead) rt(s.lead.id).calls++;
    r.planning = planning;
    // The stronger model looks around and writes the plan with read-only rules. The session's own model builds it.
    const model = planning ? s.planner : r.help ? r.help : s.relay ? s.relay[(r.calls - 1) % s.relay.length] : s.model;
    r.now = model;
    let reply;
    try {
      const work = provider(model.provider)?.kind === 'agent' ? agentTurn : askModel;
      reply = await work(s, r, { model, mode: planning ? 'plan' : s.mode });
      r.held = 0;
    } catch (e) {
      if (e.kind === 'stopped' || r.control.signal.aborted) throw e;
      if (model === r.help) { // your own model goes on without help
        sweep(s);
        add(s, { type: 'note', tone: 'quiet', text: `${modelLabel(model)} could not help: ${scrubAll(e.message)} ${modelLabel(s.model)} goes on.` });
        Object.assign(r, { help: null, helpless: true });
        continue;
      }
      // A plan that has run out or a machine that is off does not have to end the work: the next model on the list has
      // everything.
      if (!AWAY[e.kind] || s.bench || pageCloses()) throw e;
      r.spent.add(model.provider);
      const next = planning ? s.model : state.settings.fallback.find((m) => provider(m.provider) && usable(provider(m.provider)) && !r.spent.has(m.provider));
      if (!next && !(s.goal && !s.lead && s.mode !== 'plan')) throw e;
      // Half a reply of the one that is gone would only confuse the next one. What an agent said and did stays.
      const half = provider(model.provider).kind !== 'agent' && lineOf(s).findLast((it) => it.type === 'assistant' && it.live);
      if (half) drop(s, half);
      sweep(s);
      if (!next) { if (await holdOn(s, r, provider(model.provider).name, AWAY[e.kind])) continue; throw e; }
      if (!r.held) add(s, { type: 'note', tone: 'quiet', text: `${provider(model.provider).name} ${AWAY[e.kind]}. ${modelLabel(next)} carries on.` });
      planning = false;
      if (s.lead) s.model = next; else if (modelKey(next) !== modelKey(s.model)) pickModel(next, s);
      carryOn(s);
      continue;
    }
    if (reply.switched) { carryOn(s); continue; }
    if (reply.whole) { if (planning) { planning = false; say(s, 'build'); continue; } if (s.queue.length || await askedForTeam(s, r) || await pursue(s, r, rescue)) continue; return; }
    if (planning && !reply.calls.length) { planning = false; say(s, 'build'); continue; }
    if (!reply.calls.length) {
      if (s.queue.length) continue;
      const stuck = reply.stuck ? 'loop' : reply.cut ? 'cut' : reply.text ? '' : 'empty';
      if (stuck && prods < 3) { prods++; say(s, stuck); continue; }
      if (stuck && await rescue('got stuck')) continue;
      if (coached && !acted && s.mode !== 'plan' && wantsWork(s)) { acted = true; say(s, 'act'); continue; }
      const runnable = coached ? [...unchecked].filter((f) => canRun(s, f)) : [];
      if (s.sources.check && unchecked.size && reply.text && checks < (runnable.length ? 2 : 1)) {
        checks++;
        if (runnable.length) say(s, 'run', tryOut(s, runnable)); else say(s, 'check');
        continue;
      }
      const asks = did.denied || /\?\W*$/.test(reply.text); // it waits for you, so it is not stuck
      if (!asks && failed.run >= 2 && await rescue('gave up while its last test still failed')) continue;
      if (!asks && coached && !did.change && wantsWork(s) && await rescue('did not make the change')) continue;
      if (did.change && (s.bench ? s.bench.secondLook : state.settings.secondLook) && await stepIn(s, r, 'look', 'is finished')) continue;
      if (await pursue(s, r, rescue)) continue;
      return;
    }
    let ended = false;
    for (const c of reply.calls) {
      const it = await runCall(s, r, c);
      if (r.control.signal.aborted) throw new ModelError('Stopped.', 'stopped');
      if (it.status === 'done' && TOOLS[it.name]?.ends) ended = true;
      const kind = TOOLS[it.name]?.kind === 'edit' ? 'edit' : ['run_command', 'run_javascript'].includes(it.name) ? 'run' : '';
      if (kind) acted = true;
      if (kind && it.status === 'failed') failed[kind]++; else if (kind && it.status === 'done') { failed[kind] = 0; if (kind === 'edit' && !it.idle || it.name === 'run_command') did.change = true; }
      if (it.status === 'denied') did.denied = true;
      if (it.team) for (const f of changedBy(s.items, it)) { did.change = true; unchecked.add(f); }
      if (it.status === 'done' && TOOLS[it.name]?.kind === 'edit') unchecked.add(it.what);
      else if (!it.idle && ['run_command', 'run_javascript', 'show_preview', 'process_output'].includes(it.name)) unchecked.clear();
      else if (it.name === 'read_file' && !(coached && canRun(s, it.what))) { if (coached) unchecked.delete(it.what); else unchecked.clear(); }
    }
    if (ended && !s.queue.length && !await pursue(s, r, rescue)) return;
    if ((r.repeats >= 3 || failed.edit >= 3 || failed.run >= 4) && await rescue('got stuck')) continue;
    if (r.repeats >= 6) { add(s, { type: 'note', tone: 'pause', text: 'Paused because the model kept making the same call with the same result.', fix: 'continue' }); return; }
  }
}

// So nothing runs away. A goal may take longer where it costs nothing extra, and so may a team.
const LANE_CALLS = 40;
function mostCalls(s, r) {
  if (s.bench) return s.bench.calls;
  if (s.lead) return Math.min(LANE_CALLS, r.calls + mostCalls(s.lead, rt(s.lead.id)) - rt(s.lead.id).calls);
  const free = [s.model, r.help, ...s.team].every((m) => !m || isOwn(m) || isPlan(m));
  return MAX_CALLS * (s.goal && free ? 5 : 1) * (s.team.length ? 3 : 1);
}

// Weak models like to describe a change and call it done. This is only about requests that ask for one.
export function wantsWork(s) {
  const ask = requestOf(s).replace(/^(\W*(hey|hi|ok|okay|now|then|please|just|(can|could|would|will) you|i (want|need) you to|let'?s)\b)+\W*/i, '');
  return /\b(add|build|change|convert|create|delete|fix|implement|improve|make|migrate|move|refactor|remove|rename|replace|rewrite|split|translate|update|write)\b/i.test(ask) && !/^(how|what|why|which|where|who|when|is|are|does|do|did|can|could|should|explain|describe|compare|show|tell|list|read|find|check)\b/i.test(ask);
}

// ---------- a team ----------

// Several models work on parts of one job at the same time. Each one works in a view on this session: it has the whole
// conversation, the same folder and the same rules, and what it does is kept in a lane of its own. Everything else is the
// ordinary loop, so your OK, Stop, undo, costs and the log work as they always do.
export const MOST_MEMBERS = 6;
const AT_ONCE = 5; // as many as the local server streams at the same time
function teamOf(s) {
  if (s.lead || s.bench) return [];
  const ready = s.team.filter((m) => provider(m.provider) && usable(provider(m.provider)));
  return ready.map((m) => {
    const p = provider(m.provider);
    const name = modelLabel(m);
    return { ...m, name: ready.some((o) => o !== m && modelLabel(o) === name) ? `${name} on ${p.name}` : name, about: isNear(p) ? 'on a machine of the user, free' : isIncluded(p) ? 'on a plan of the user' : 'paid by use' };
  });
}
const teamAboutOf = (s) => { const team = teamOf(s); return team.length ? teamAbout(team) : ''; };
export function flipMember(s, m) {
  const others = s.team.filter((x) => modelKey(x) !== modelKey(m));
  if (others.length === s.team.length && others.length >= MOST_MEMBERS) { toast(`A team has up to ${MOST_MEMBERS} models. Take one out first.`, 'error'); return; }
  s.team = others.length < s.team.length ? others : [...others, { provider: m.provider, id: m.id }];
  state.settings.team = s.team;
  save(s);
  emit();
}

// The view a member works in. Its conversation begins with everything that was said and done so far.
function laneOf(s, r, card, x, look) {
  const items = lineOf(s).filter((it) => it !== card || !card.free).map((it) => (it === card ? { ...it, team: undefined, status: 'done', output: HANDED_OUT } : it));
  const h = Object.assign(Object.create(s), { id: x.lane, lead: s, items, model: { provider: x.provider, id: x.id }, work: x.work, queue: [], plan: [], planner: null, relay: null, goal: null, agents: undefined });
  if (look) h.mode = 'plan'; // the same request for everyone: they look and answer, and change nothing
  const { loaded, info, touched, waiting } = r;
  Object.assign(rt(h.id), { control: new AbortController(), started: Date.now(), spent: new Set(), met: new Set(), repeats: 0, lastCall: '', help: null, helpless: true, idle: 0, held: 0, loaded, info, touched, waiting, seen: { ...r.seen }, cursors: { ...r.cursors }, fits: new Map([...r.fits].map(([k, v]) => [k, { ...v, gone: new Set(v.gone) }])) });
  return h;
}

async function runPart(s, r, card, x, { text, look }) {
  if (r.control.signal.aborted || x.status !== 'waiting') return; // stopped before it began
  const h = laneOf(s, r, card, x, look);
  const own = rt(h.id);
  const stopToo = () => own.control.abort();
  r.control.signal.addEventListener('abort', stopToo, { once: true });
  r.lanes.add(h);
  Object.assign(x, { status: 'running', started: Date.now() });
  touch(card);
  add(h, { type: 'user', auto: look ? 'asked for its own answer' : 'gave it this part', text });
  emit();
  try {
    await loop(h, own);
    const end = h.items.at(-1);
    Object.assign(x, end.type === 'note' && end.tone === 'pause' ? { status: 'paused', note: end.text } : { status: 'done' });
  } catch (e) {
    const stopped = e.kind === 'stopped' || own.control.signal.aborted || pageCloses();
    leaveTidy(h, stopped);
    Object.assign(x, stopped ? { status: 'stopped' } : { status: 'failed', note: sayWhy(e) });
  }
  if (modelKey(h.model) !== modelKey(x)) x.by = modelLabel(h.model); // another one on your list had to take over
  x.ended = Date.now();
  r.control.signal.removeEventListener('abort', stopToo);
  r.lanes.delete(h);
  if ([x, h.model].some((m) => provider(m.provider)?.kind === 'agent')) local('agent', { what: 'close', key: h.id }).catch(() => {});
  live.delete(h.id);
  touch(card);
  save(s);
  emit();
}

// All at the same time, with two limits: not more than a few at once, and one after the other on each machine of yours,
// where two models would only slow each other down.
function inTurns(jobs, placeOf) {
  const last = new Map();
  const line = [];
  let room = AT_ONCE;
  return Promise.all(jobs.map(async (job, i) => {
    const place = placeOf(i);
    const before = place && last.get(place);
    let next = () => {};
    if (place) last.set(place, new Promise((go) => { next = go; }));
    await before;
    if (room > 0) room--; else await new Promise((go) => { line.push(go); });
    try { await job(); } finally { next(); if (line.length) line.shift()(); else room++; }
  }));
}

async function workOn(s, r, card, parts, { textOf: words, look = false }) {
  card.team = parts.map((p) => ({ lane: uid(), provider: p.provider, id: p.id, name: p.name, on: provider(p.provider).name, work: p.work, status: 'waiting' }));
  touch(card);
  save(s);
  emit();
  if (s.folder && !r.info) await refreshFolder(s);
  await loadSources(s, r, r.control.signal); // once, for all of them
  await inTurns(card.team.map((x, i) => () => runPart(s, r, card, x, { text: words(i), look })), (i) => { const p = provider(parts[i].provider); return isNear(p) ? new URL(p.baseUrl).hostname : ''; });
  if (r.control.signal.aborted) throw new ModelError('Stopped.', 'stopped');
  const done = card.team.filter((x) => x.status === 'done').length;
  return { output: teamReport(s.items, card), note: `${done} of ${parts.length} done`, failed: !done };
}

// Not every team is called as a tool: coding agents ask for it in words, and with /team you ask it yourself. The model
// that leads then gets the reports as a message.
async function handOut(s, r, parts, { what, before, after, ...how }) {
  const card = add(s, { type: 'tool', callId: uid(), name: 'use_team', free: true, status: 'running', started: Date.now(), what });
  emit();
  const got = await workOn(s, r, card, parts, how);
  finishTool(card, got.failed ? 'failed' : 'done', `[From the app: ${before}]\n\n${got.output}\n\n[From the app: ${after}]`, { note: got.note });
  save(s);
  emit();
}
async function askedForTeam(s, r) {
  const members = teamOf(s);
  const last = members.length ? lineOf(s).findLast((it) => it.type === 'assistant' && it.text) : null;
  const parts = last && !last.handed ? dealOut(teamBlock(last.text, members), members).slice(0, MOST_PARTS) : [];
  if (!parts.length) return false;
  last.handed = true;
  await handOut(s, r, parts, {
    what: `${parts.length} part${parts.length === 1 ? '' : 's'}`, textOf: (i) => partText(parts, i, s.goal),
    before: 'the parts you handed out are finished. These are the reports, word for word.',
    after: 'go on from here. Check what matters, put the parts together, and finish what the user asked for.',
  });
  return true;
}
// /team: the same request goes to everyone at once, and your model goes on with all the answers.
async function askAll(s, r) {
  const line = lineOf(s);
  const ask = line.slice(line.findLastIndex((it) => it.type !== 'user' && it.type !== 'note') + 1).findLast((it) => it.everyone && !it.gone);
  const members = ask ? teamOf(s) : [];
  if (!members.length) return;
  const text = askAllText(members);
  await handOut(s, r, members.map((m) => ({ ...m, work: ask.text })), {
    what: 'the same request for everyone', look: true, textOf: () => text,
    before: `this request went to ${members.length === 1 ? 'one other model, which' : `${members.length} models at the same time, and each of them`} knew the whole conversation. ${members.length === 1 ? 'This is its answer' : 'These are the answers'}, word for word.`,
    after: 'now it is your turn. Compare the answers, check what they disagree about, and then do what the request asks for, or give the best answer in your own words.',
  });
}
export function stopPart(s, lane) {
  const x = s.items.flatMap((it) => it.team || []).find((m) => m.lane === lane);
  if (!x || !['waiting', 'running'].includes(x.status)) return;
  x.note = 'The user stopped this part.';
  if (x.status === 'waiting') x.status = 'skipped';
  live.get(lane)?.control?.abort();
  for (const [id, w] of rt(s.id).waiting) if (s.items.some((it) => it.id === id && it.lane === lane)) w.resolve({ stopped: true });
  emit();
}
// You picked another model while one works: who finishes its step, and who goes on.
export function handingOver(s) {
  const r = rt(s.id);
  return r.working && r.now && !r.planning && r.now !== r.help && !s.relay && modelKey(r.now) !== modelKey(s.model) ? { from: modelLabel(r.now), to: modelLabel(s.model) } : null;
}
// What a lane is doing right now, for the line about it.
export const laneStatus = (lane) => live.get(lane)?.status || '';

// ---------- one model call ----------

// Characters per token differ between models, so the estimate is corrected with each real count.
const ratios = new Map();
const perChar = (key) => ratios.get(key) || 0.3;
const limits = new Map(); // windows learned from "too long" errors

// Reads everything the person chose to load. It is read once and then kept, so the start of what is sent stays
// the same from call to call. Later edits show up in the conversation itself.
let loads = 0;
async function loadSources(s, r, signal) {
  const want = isAway(s) ? { ...s.sources, project: 'off', pins: [], git: false, packages: false } : s.sources;
  const asked = s.items.some((it) => it.type === 'user'); // the first question decides which files come first
  const id = JSON.stringify([s.folder, asked, want.project !== 'off', want.pins, want.docs.map((d) => d.url), want.sessions, want.git, want.packages, want.history]);
  if (r.loaded?.id === id) return r.loaded;
  const ws = spaceOf(s, signal);
  const got = { id, n: ++loads, files: [], pins: [], docs: [], sessions: [], history: [], git: null, packages: [], times: new Map() };
  const readAll = async (paths) => {
    const out = [];
    for (let i = 0; i < paths.length; i += 16) out.push(...await Promise.all(paths.slice(i, i + 16).map(async (path) => { try { const f = await ws.read(path); return f.text && f.text.length < 300_000 ? { path, text: f.text.replace(/^\ufeff/, '').replaceAll('\r\n', '\n'), hash: f.hash } : null; } catch { return null; } })));
    return out.filter(Boolean);
  };
  if (want.project !== 'off') {
    // In a git repository, whatever .gitignore leaves out stays out here too. Files that may hold keys always do.
    const listed = s.folder ? (await local('git', { root: s.folder, what: 'files' }, signal).catch(() => ({}))).files : null;
    let ignored = () => false;
    if (!listed) { try { ignored = ignoreRules((await ws.read('.gitignore')).text); } catch { /* there is none */ } }
    const paths = (listed || (await ws.find('**/*')).files).filter((f) => isListed(f) && isUseful(f) && !ignored(f) && !(s.folder && isSecretPath(f)));
    r.status = `Loading ${Math.min(paths.length, 1500).toLocaleString('en-US')} project files…`;
    emit();
    const talk = s.items.map((it) => (it.type === 'user' || it.type === 'assistant' ? it.text : it.what || '')).join('\n').slice(-60_000);
    got.files = rankFiles(await readAll(paths.slice(0, 1500)), talk);
  }
  if (want.pins.length) got.pins = await readAll(want.pins);
  if (want.git && s.folder) got.git = await local('git', { root: s.folder, what: 'changes' }, signal).catch(() => null);
  if (want.packages) got.packages = await readPackages(ws);
  for (const d of want.docs) { if (!d.text) { try { Object.assign(d, await readDoc(d.url, signal)); } catch { continue; } } got.docs.push(d); }
  for (const one of want.sessions) { const other = byId(one); await wake(other); if (other) got.sessions.push({ title: other.title, text: asExample(other) }); }
  if (want.history && s.folder) {
    const before = state.sessions.filter((o) => o.id !== s.id && o.folder === s.folder && !o.archived && !want.sessions.includes(o.id) && lengthOf(o) > 1).sort((a, b) => a.updated - b.updated).slice(-16);
    await Promise.all(before.map(wake));
    got.history = before.filter((o) => o.items.some((it) => it.type === 'assistant' && it.text)).slice(-12).map((o) => ({ title: o.title, date: new Date(o.updated).toISOString().slice(0, 10), text: asExample(o, 3000) }));
  }
  if (s.folder && !isAway(s)) got.times = await fileTimes(s, [...got.files, ...got.pins].map((f) => f.path), signal);
  r.loaded = got;
  r.status = '';
  return got;
}

const fileTimes = async (s, paths, signal) => new Map(paths.length ? (await local('times', { root: s.folder, paths: paths.slice(0, 2000) }, signal).catch(() => ({ times: [] }))).times : []);

// The person may have changed loaded files in an editor since. Then the new message says so, once, and it stays part
// of the conversation. What this session changed itself is in the conversation already.
async function noteChanges(s, r) {
  if (s.lead) return; // the one that leads hears it
  const ask = lineOf(s).at(-1);
  if (!s.folder || !r.loaded?.times.size || ask?.type !== 'user' || ask.auto) return;
  const now = await fileTimes(s, [...r.loaded.times.keys()], r.control.signal);
  const changed = [...r.loaded.times].filter(([path, at]) => now.get(path) !== at).map(([path]) => path);
  for (const path of changed) r.loaded.times.set(path, now.get(path));
  const other = changed.filter((path) => !r.touched.has(path));
  r.touched.clear();
  if (other.length) { ask.changed = other.slice(0, 40); touch(ask); }
}

async function readPackages(ws) {
  let deps;
  try { const pkg = JSON.parse((await ws.read('package.json')).text); deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }); } catch { return []; }
  const out = await Promise.all(deps.filter((d) => /^(@[\w.-]+\/)?[\w.-]+$/.test(d)).slice(0, 40).map(async (name) => {
    try {
      const { version } = JSON.parse((await ws.read(`node_modules/${name}/package.json`)).text);
      for (const readme of ['README.md', 'readme.md', 'Readme.md']) { const f = await ws.read(`node_modules/${name}/${readme}`).catch(() => null); if (f?.text) return { name, version, text: f.text.replace(/^(\s*(\[!\[|!\[|<(p|a|img|picture|source|div|h1|br)\b|<\/)[^\n]*\n)+/gm, '').slice(0, 12_000) }; }
    } catch { /* not installed */ }
    return null;
  }));
  return out.filter(Boolean);
}

// A finished session as something to learn from: requests, steps and results, without the bulk.
function asExample(s, most = 900) {
  const cover = coverFor(s.items, () => true); // whatever was private there stays there
  const out = [];
  for (const it of s.items) {
    if (it.gone) continue;
    if (it.type === 'user') out.push(`User: ${it.text}`);
    if (it.type === 'assistant') { if (it.text) out.push(`Agent: ${it.text}`); for (const c of it.calls || []) out.push(`Agent calls ${c.name} ${clipMiddle(c.args, 1500)}`); }
    if (it.type === 'tool' && it.output) out.push(it.only ? 'Result: (private, not shown here)' : `Result: ${clipMiddle(it.output, most)}`);
  }
  return cover(out.join('\n'));
}

// The models that need a hand: those on your own machines, abliterated ones, and hosted ones up to 35B by their name.
export function isWeaker(p, id) {
  if (isNear(p) || lacksRefusals(p, id)) return true;
  const size = /(?:^|[-_/:x])(\d+(?:\.\d+)?)b(?![a-z0-9])/i.exec(id);
  return size !== null && Number(size[1]) <= 35;
}
export const wantsCoach = (s, p, id = s.model?.id || '') => !isAway(s) && (s.sources.coach === true || (s.sources.coach === 'auto' && isWeaker(p, id)));

const longest = (size) => Math.min(16_384, Math.floor(size * 0.2)); // room kept free for one reply
// Something private that was approved for one service goes to that service and to your own machines, not further.
const mayOf = (p) => (only) => only === p.id || isNear(p);
const talkOf = (s, key, p, items = lineOf(s), log) => conversation(items, key, { thinking: s.sources.thinking, may: mayOf(p), all: leadOf(s).items, aside: asideFor(s, key), log });

// Three rungs, by what can be known from outside: your own machines and small open models, the small models of the big
// services, and all the others. Only used to tell who is the stronger one when a model takes over.
function rungOf(key) {
  const [on, id = ''] = String(key || '').split('::');
  if (isWeaker(provider(on) || { id: '', baseUrl: 'https://x.invalid' }, id)) return 1;
  return /haiku|\bmini\b|nano|lite\b|flash|luna|instant|\bsmall\b/i.test(id) ? 2 : 3;
}
// Which steps a model gets as results only: those of weaker ones, and only when you chose that.
// What a team reported always comes along.
const asideFor = (s, key) => (s.sources?.takeover === 'results' ? (it) => rungOf(it.by?.key) < rungOf(key) && !it.calls?.some((c) => c.name === 'use_team') : undefined);
const isAside = (s, key) => { const aside = asideFor(s, key); return Boolean(aside) && lineOf(s).some((it) => it.type === 'assistant' && it.calls?.length && aside(it)); };
const hasLog = (s, key) => isAside(s, key) || teamOf(leadOf(s)).length > 0 || leadOf(s).items.some((it) => it.team || it.type === 'compact');

// Builds exactly what is sent. Also used by the context meter.
// What was loaded for a model is kept as it was sent, for each model apart. So when you come back to a model, it gets
// the very same beginning as before, and the service can reuse what it has already read.
// What has no room in the window can be looked up, so whoever gets less than everything also gets the log (`look`).
async function assemble(s, r, { p, info, key, size, coach, mode = s.mode, items }) {
  const agent = p.kind === 'agent';
  const loaded = await loadSources(s, r, r.control?.signal);
  const reserve = agent ? Math.floor(size * 0.3) : longest(size); // an agent has instructions and tools of its own
  const room = Math.max(2000, Math.floor((Math.min(size, limits.get(key) || Infinity) - reserve) / perChar(key)));
  const base = { folder: s.folder, away: isAway(s), git: r.info?.git, platform: r.info?.platform, notes: r.info?.notes, date: new Date().toISOString().slice(0, 10), mode: s.lead && !r.planning ? s.lead.mode : mode, example: coach, thinking: s.sources.thinking, goal: leadOf(s).goal?.text };
  if (base.notes && base.notes.text.length > room * 0.25) base.notes = { ...base.notes, text: clipMiddle(base.notes.text, Math.floor(room * 0.25)) };
  const plain = systemPrompt(base).text.length;
  const { fill, ceiling, project } = s.sources;
  const tag = [key, size, fill, ceiling, project, coach, loaded.n].join();
  if (!r.fits.has(tag)) r.fits.set(tag, { gone: new Set(), share: Math.min(fill / 100, !isNear(p) && ceiling ? ceiling / size : 1), extra: null });
  const kept = r.fits.get(tag);
  const look = hasLog(s, key) || Boolean(kept.look);
  const log = agent ? LOG_FILE : LOG_TOOL;
  const tools = agent ? [] : toolsFor(s, coach, key, look);
  const toolChars = JSON.stringify(tools).length;
  const history = talkOf(s, key, p, items, log);
  const talk = measure(history);
  // The conversation comes first. Loaded context gives way in steps when the conversation grows, so what was already
  // sent changes as rarely as possible.
  while (kept.share > 0.02 && plain + toolChars + talk + (kept.extra ? kept.extra.text.length : room * kept.share) > room) { kept.share *= 0.75; kept.extra = null; }
  kept.extra ??= buildSources({ ...loaded, full: project === 'full' }, Math.max(0, Math.min(room * kept.share, room - plain - toolChars - 1500)));
  const system = systemPrompt({ ...base, sources: kept.extra.text });
  const fixed = system.text.length + system.tail.length + toolChars;
  const fitted = fit(history, Math.max(1500, room - fixed), kept.gone, log);
  kept.look = fitted.left > 0;
  if (kept.look && !look) return assemble(s, r, { p, info, key, size, coach, mode, items });
  const chars = fixed + fitted.size;
  // Claude finds what it read before by comparing whole messages, so nothing may be added to the newest one there.
  const reminded = s.sources.remind && chars * perChar(key) > 10_000 && !/^~?anthropic\//.test(info.id || '') ? remind(fitted.messages, requestOf(s)) : fitted.messages;
  const t = (n) => Math.round(n * perChar(key));
  r.use = { key, window: size, tokens: t(chars), left: t(fitted.left), counts: kept.extra.counts, parts: { instructions: t(plain + system.tail.length + toolChars), ...Object.fromEntries(Object.entries(kept.extra.used).map(([k, v]) => [k, t(v)])), conversation: t(fitted.size) } };
  return { messages: [{ role: 'system', ...system }, ...reminded], tools, chars, look, loaded: kept.extra.text };
}

// Refreshes the numbers in the Context tab without calling a model.
export async function measureContext(s) {
  const r = rt(s.id);
  const { model } = s;
  const p = provider(model?.provider);
  if (r.working || !p || s.asleep) return;
  if (s.folder && !r.info) await refreshFolder(s);
  const info = await details(p, model.id).catch(() => findModel(model) || {});
  if (r.working || s.model !== model) return; // another one was picked meanwhile, and that measures again
  const coach = wantsCoach(s, p, model.id);
  try { await assemble(s, r, { p, info, key: modelKey(model), size: windowOf(p, info), coach }); r.contextError = null; } catch (e) { r.contextError = e.message; }
  if (s.model !== model) { measureContext(s); return; }
  r.status = '';
  emit();
}
// A member that is the same model as the one that leads gets the same tools, so the service can reuse what it has read.
// The ones that are not for members are refused when they are used, see runCall.
const toolsFor = (s, coach, key, log) => toolList(Boolean(s.folder), { short: coach, only: s.bench ? BENCH_TOOLS : isAway(s) ? WITHOUT_FILES : null, not: s.lead && key !== modelKey(s.lead.model) ? NOT_FOR_MEMBERS : null, log, team: rt(s.id).planning ? '' : teamAboutOf(leadOf(s)) });
const NOT_FOR_MEMBERS = new Set(['use_team', 'ask_user', 'update_plan', 'mark_chapter', 'wrap_up']);
const REFUSED_TO_MEMBERS = { use_team: 'You are one of the team now, so do your part yourself.', ask_user: 'The user is not there to answer now. Decide yourself, and say in your report what is open.' };
const BENCH_TOOLS = new Set(['list_files', 'search_files', 'read_file', 'write_file', 'edit_file', 'run_javascript']);

export function setSources(s, changes) {
  s.sources = { ...s.sources, ...changes };
  const { pins, docs, sessions, ...habits } = s.sources; // the rest is how new sessions start
  state.settings.sources = habits;
  save(s);
  emit();
  measureContext(s);
}
export function reloadSources(s) { rt(s.id).loaded = null; measureContext(s); }
export function setLevel(s, id) { const level = LEVELS.find((l) => l.id === id); if (level) { setSources(s, level.sources); ui({ menu: null }); } }

export function togglePin(s, path) { const pins = s.sources.pins.includes(path) ? s.sources.pins.filter((x) => x !== path) : [...s.sources.pins, path]; setSources(s, { pins }); }
export function setPlanner(s, m) { s.planner = m; state.settings.planner = m; state.ui.menu = null; save(s); emit(); }

// Tries the site's own text version for AI tools first, then the page as given.
async function readDoc(address, signal) {
  const url = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
  const tries = url.pathname === '/' ? [new URL('/llms-full.txt', url).href, new URL('/llms.txt', url).href, url.href] : [url.href];
  let problem;
  for (const one of tries) {
    try {
      const page = await local('fetch', { url: one }, signal);
      if (page.status < 400 && !page.binary && page.text.length > 200 && !(one !== url.href && page.type === 'text/html')) return { url: page.url, title: page.title || page.url.replace(/^https?:\/\//, ''), text: page.text.slice(0, 250_000) };
      problem = new ToolError(`${url.host} answered with an error or an empty page.`);
    } catch (e) { problem = e; }
  }
  throw problem;
}
export async function addDoc(s, address) {
  const doc = await readDoc(address.trim());
  setSources(s, { docs: [...s.sources.docs.filter((d) => d.url !== doc.url), doc] });
  return doc;
}

// Waits, but not longer than until you stop it or the computer is online again. A message from you or another model
// also ends the wait, unless `wakes` says no.
const breathe = (r, ms, wakes = () => true) => new Promise((resolve) => {
  const { signal } = r.control;
  const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); window.removeEventListener('online', done); r.wake = null; resolve(); };
  const timer = setTimeout(done, ms);
  signal.addEventListener('abort', done, { once: true });
  window.addEventListener('online', done);
  r.wake = () => { if (wakes()) done(); };
  if (signal.aborted) done();
});
const AGAIN = [1, 3, 8, 15, 30]; // seconds until somebody is asked again after the connection was lost
const endless = new Set(); // models on servers that never say when a reply is complete

async function askModel(s, r, { model = s.model, mode = s.mode } = {}) {
  const { signal } = r.control;
  const p = provider(model?.provider);
  if (!p) throw new ModelError('This model is not connected here. Pick another one.', 'setup');
  if (!usable(p)) throw new ModelError(p.kind === 'chatgpt' ? 'Sign in with ChatGPT in Settings first.' : `${p.name} needs a key. Add it in Settings.`, 'key');
  const key = modelKey(model);
  if (s.folder && !r.info) { await refreshFolder(s); if (r.folderError) throw new ToolError(r.folderError); }
  const info = await details(p, model.id);
  const size = windowOf(p, info);
  if (state.settings.overflow === 'summary' && !s.lead) await compactIfNeeded(s, r, { p, info, key, size });
  const coach = wantsCoach(s, p, model.id);
  const near = isNear(p);
  r.asking = p.id;
  const it = add(s, { type: 'assistant', text: '', thinking: '', calls: [], live: true, by: { key, name: info.name || model.id, on: p.name } });
  emit();
  let shorter = 0;
  let again = 0; // times it was asked again because nothing came, or not all of it
  let open = false;
  let strict = null; // the first refusal of a service that is picky about other models' messages
  const picked = model === s.model;
  const leaves = () => picked && modelKey(s.model) !== key; // you picked another one
  for (;;) {
    const { messages, tools, chars } = await assemble(s, r, { p, info, key, size, coach, mode });
    let heard = false;
    try {
      const reply = await streamReply({
        provider: p, model: model.id, info, messages, tools, effort: s.effort, window: size, most: near ? longest(size) : 0, watch: near || coach, steady: coach, textTools: info.tools === false, privacy: state.settings.privacy, session: `planaria-${leadOf(s).id}`, lasting: Object.keys(s.usage.models).some((k) => k !== key), signal,
        onDelta(d) { if (Date.now() - (r.savedAt || 0) > 3000) { r.savedAt = Date.now(); save(s); } heard = true; r.status = ''; it.text = d.text; it.thinking = d.thinking; it.writing = d.writing ? { name: d.writing.name, size: d.writing.args.length } : null; touch(it); emitSoon(); },
      });
      if (reply.open && !endless.has(key)) {
        if (!open) { open = true; throw new ModelError(`The connection to ${p.name} dropped in the middle of the reply.`, 'offline'); }
        endless.add(key); // twice in a row, so it is taken at its word from now on
      }
      r.met.add(p.id);
      Object.assign(it, { live: false, writing: null, text: reply.text.trim(), thinking: reply.thinking, own: reply.own, stats: reply.stats, cut: reply.finish === 'length', stuck: reply.finish === 'loop', calls: reply.calls.map((c) => ({ id: uid(), pid: c.pid || '', name: c.name, args: c.args || '{}' })) });
      if (!it.text && !it.calls.length) it.empty = true;
      const end = it.calls.at(-1);
      if (it.cut && end) { try { JSON.parse(end.args); } catch { end.half = true; } }
      if (info.wantsThinking || info.inWords || info.simple) state.settings.quirks[key] = { ...(info.simple && { simple: true }), ...(info.wantsThinking && { wantsThinking: true }), ...(info.inWords && { inWords: true }) };
      count(s, p, info, key, it, reply, chars);
      touch(it);
      save(s);
      emit();
      if (p.kind === 'ollama') checkWindow(p, model.id, size);
      return it;
    } catch (e) {
      if (signal.aborted) throw new ModelError('Stopped.', 'stopped');
      // Problems the app can solve by itself, without bothering the person.
      if (e.kind === 'no-tools' && info.tools !== false) { info.tools = false; state.settings.textTools[key] = true; save(); continue; }
      if (e.kind === 'no-effort' && info.effort !== false) { info.effort = false; state.settings.noEffort[key] = true; save(); continue; }
      // Some models insist on seeing thinking, or a signature of their own, in every earlier step. After a switch those
      // steps come from another model. First they get what they ask for, and if that is not enough, the steps in words.
      if (e.kind === 'refused' && p.kind === 'chatgpt' && !info.simple && /parameter|include|prompt_cache|summary/i.test(e.message)) { info.simple = true; continue; }
      if (e.kind === 'wants-thinking' && !info.wantsThinking) { info.wantsThinking = true; continue; }
      if (['refused', 'wants-thinking'].includes(e.kind) && !info.inWords && messages.some((m) => m.foreign && m.calls?.length)) { strict = e; info.inWords = true; continue; }
      if (strict && ['refused', 'wants-thinking'].includes(e.kind)) throw strict;
      if (e.kind === 'window' && shorter < 5) { shorter++; limits.set(key, Math.floor(Math.min(limits.get(key) || size, chars * perChar(key)) * 0.75)); continue; }
      // Busy, or the connection was lost, also in the middle of a reply. Nothing of that reply was carried out, so the
      // same is simply asked again. One that has not answered at all in this turn may be off, and then you hear it soon.
      if (heard) r.met.add(p.id);
      if (pageCloses()) throw e; // what has come so far has to stay
      const lost = e.kind === 'offline';
      const most = lost ? (e.silent ? 0 : r.met.has(p.id) ? AGAIN.length : 2) : e.passes ? 8 : ['rate', 'busy'].includes(e.kind) && !(e.wait > LONG) ? 4 : 0;
      if (again < most) {
        const own = lost ? AGAIN[again] * 1000 : 3000 * 2 ** again;
        const wait = Math.min(e.passes ? Math.max(own, (e.wait || 0) * 1000) : e.wait ? e.wait * 1000 : own, 60_000);
        again++;
        Object.assign(it, { text: '', thinking: '', writing: null });
        touch(it);
        r.status = `${!lost ? (e.kind === 'rate' ? `${p.name} is limiting requests` : `${p.name} had a problem`) : heard || open ? `The connection to ${p.name} was lost` : `${p.name} cannot be reached`}. Trying again in ${Math.round(wait / 1000)} s…`;
        emit();
        await breathe(r, wait, leaves);
        r.status = '';
        if (signal.aborted) throw new ModelError('Stopped.', 'stopped');
        if (leaves()) { drop(s, it); return { switched: true }; }
        continue;
      }
      throw e;
    }
  }
}

function count(s, p, info, key, it, reply, chars) {
  const u = reply.usage;
  const input = reply.counted ? u.in : Math.round(chars * perChar(key));
  const output = reply.counted ? u.out : Math.round((reply.text.length + reply.thinking.length) * 0.3);
  const fresh = Math.max(0, input - (u.cached || 0) - (u.written || 0));
  let { cost } = u;
  if (cost === null && info.priceIn !== null && info.priceIn !== undefined) cost = fresh * info.priceIn + (u.cached || 0) * (info.priceRead ?? info.priceIn) + (u.written || 0) * (info.priceWrite ?? info.priceIn) + output * (info.priceOut || 0);
  const own = isIncluded(p);
  it.usage = { in: input, out: output, cached: u.cached || 0, written: u.written || 0, cost: cost ?? (own ? 0 : null) };
  if (reply.counted && input > 200) ratios.set(key, Math.min(0.7, Math.max(0.12, (input / chars) * 1.02)));
  const total = s.usage;
  total.in += input; total.out += output; total.cost += it.usage.cost || 0;
  if (it.usage.cost === null) total.unpriced = true;
  const m = (total.models[key] ??= { name: it.by.name, on: it.by.on, in: 0, out: 0, cost: 0, calls: 0, ms: 0, tokens: 0 });
  m.in += input; m.out += output; m.cost += it.usage.cost || 0; m.calls++;
  if (reply.stats.speed) { m.tokens += output; m.ms += (output / reply.stats.speed) * 1000; }
}

// Ollama can load a model with a smaller window than asked, and then silently forgets the beginning.
const warned = new Set();
async function checkWindow(p, id, asked) {
  const key = `${p.id}:${id}`;
  if (warned.has(key)) return;
  warned.add(key);
  const real = await loadedWindow(p, id).catch(() => null);
  if (real && real < asked) { limits.set(modelKey({ provider: p.id, id }), real); toast(`${p.name} is running ${id} with a window of only ${real.toLocaleString('en-US')} tokens. The conversation is kept within that.`, 'error'); }
}

// ---------- coding agents ----------

// A coding agent works by itself: one request here is a whole turn there, with its own tools and its own sign-in. It
// gets everything this session holds, or what is new since its last step, and it asks here before it changes something.
async function agentTurn(s, r, { model, mode }, tries = 0) {
  const p = provider(model.provider);
  const key = modelKey(model);
  const who = { key: s.id, agent: p.agent, command: p.command };
  if (!s.folder) throw new ModelError(`${p.name} works in a real folder. Open your project with the folder button under the message box, then try again.`);
  const turn = new AbortController(); // ends the turn there: after Stop, and when a plan is ready
  const end = () => turn.abort();
  r.control.signal.addEventListener('abort', end, { once: true });
  r.asking = p.id;
  r.status = `Starting ${p.name}…`;
  emit();
  const start = async () => {
    const res = await local('agent', { what: 'open', ...who, root: s.folder, model: model.id, effort: s.effort, plan: mode === 'plan', trust: state.settings.trusted[s.folder], title: s.title }, turn.signal);
    if (!res.ask) return res;
    await trustFolder(s, r, p, res);
    return start();
  };
  await closing.get(s.id);
  let got = await start();
  const was = s.agents?.[p.id];
  const line = lineOf(s);
  const from = !got.fresh && was?.id === got.id ? line.findIndex((it) => it.id === was.seen) + 1 : 0;
  if (!got.fresh && !from) { await local('agent', { what: 'close', ...who }); got = await start(); } // it knows something else, so it starts again
  const info = await details(p, model.id);
  const before = r.use?.key === key ? r.use : null;
  const { messages, loaded, look } = await assemble(s, r, { p, info, key, size: windowOf(p, info), coach: false, mode, items: from ? line.slice(from) : undefined });
  const file = look ? (await local('agent', { what: 'log', ...who, text: lookBack(leadOf(s).items, { from: 1, to: Infinity }, { may: mayOf(p), most: Infinity }) }, turn.signal)).path : '';
  if (from && before) r.use = before;
  const blocks = handover(messages.slice(1), { folder: s.folder, loaded: from ? '' : loaded, whole: !from, mark: uid(8), images: got.images, goal: s.goal && !line.at(-1).nudge ? goalRules(s.goal.text, mode) : '', team: mode !== 'plan' && teamOf(s).length ? teamRules(teamOf(s)) : '', log: file });

  // You picked another model while this one works. It finishes the step it is at, and the other one goes on from there. The
  // turn is read to its end, so what it had begun by then is on record too, finished or cut off.
  let left = false;
  const leaves = () => (left ||= !s.lead && !r.planning && model !== r.help && modelKey(s.model) !== key && !s.items.some((it) => it.type === 'tool' && !it.lane && ['running', 'waiting'].includes(it.status)));
  const mine = new Set(); // what waits for your OK here
  const unasked = new Set(); // files it changed without a question, although you want to be asked

  const ws = spaceOf(s, r.control.signal);
  const rec = recorder({
    folder: s.folder, owner: p.id, by: { key, name: model.id === 'default' ? p.name : info.name, on: p.plan || 'this computer' },
    make(item) { const it = add(s, item); emit(); return it; },
    draw(it) { touch(it); if (Date.now() - (r.savedAt || 0) > 3000) { r.savedAt = Date.now(); save(s); } emitSoon(); },
    finish: async (x, status) => {
      await settleStep(s, r, x, status, ws);
      if (status === 'done' && !x.asked && x.got.kind === 'edit' && decide({ mode, allow: s.allow, name: x.got.name, kind: 'edit' }) !== 'allow') for (const f of x.got.paths) unasked.add(f);
      await arrived(); // the next step may have begun in the same moment, and then that one is finished first
      if (!over && !left && !turn.signal.aborted && leaves()) local('agent', { what: 'leave', ...who }).catch(end);
    },
    // How a file was before a change is read as soon as the change is announced.
    onStep(x) { x.early ??= {}; if (x.got.kind === 'edit') for (const path of x.got.paths) if (!isElsewhere(path, s.folder)) x.early[path] ??= textOf(ws, path); },
  });
  let plan = null;
  const settle = async ({ id, call, options }) => {
    const x = rec.step(call);
    x.asked = true;
    // A lasting permission is only given when there is nothing smaller to give. What is always allowed is kept here.
    const say = (...kinds) => local('agent', { what: 'answer', ...who, id, option: kinds.map((k) => options.find((o) => o.kind === k)).find(Boolean)?.id }).catch(() => {});
    if (x.data.kind === 'switch_mode' && mode === 'plan') { plan = x.got.output || String(x.data.rawInput?.plan || ''); await say(); end(); return; } // the plan is ready
    const facts = { name: x.got.name, kind: x.got.kind, risks: x.got.risks };
    const verdict = file && x.got.kind === 'read' && x.got.places.length && x.got.places.every((p) => p === fromFolder(file, s.folder)) ? 'allow' : decide({ mode, allow: s.allow, ...facts });
    const early = Object.fromEntries(await Promise.all(Object.entries(x.early).map(async ([path, text]) => [path, await text])));
    if (verdict === 'refuse') { finishTool(x.it, 'denied', 'Refused: nothing can be changed while planning.', { why: mode === s.mode ? 'Plan only mode' : 'Still planning' }); emit(); await say('reject_once', 'reject_always'); return; }
    if (verdict === 'ask') {
      Object.assign(x.it, { status: 'waiting', ask: cardFor(p, x, early) });
      touch(x.it); save(s); emit();
      notify(s, 'needs your OK');
      const answer = await new Promise((resolve) => { const w = { resolve, facts }; r.waiting.set(x.it.id, w); mine.add(w); });
      r.waiting.delete(x.it.id);
      if (answer.stopped) return;
      if (answer.deny) { finishTool(x.it, 'denied', 'The user denied this. Do not try the same thing another way. Ask what they would prefer, or continue without it.', { why: 'You denied this' }); save(s); emit(); await say('reject_once', 'reject_always'); return; }
      Object.assign(x.it, { status: 'running', ask: null, started: Date.now() });
      touch(x.it); emit();
    }
    await say('allow_once', 'allow_always');
  };

  let over = null;
  let bad = null;
  r.status = '';
  emit();
  try {
    const res = await local('agent', { what: 'prompt', ...who, blocks }, turn.signal);
    for await (const { update: u, ask, end: how, error } of ndjson(res)) {
      if (ask) settle(ask).catch(() => {});
      if (how) over = how;
      if (error) bad = error;
      if (u?.sessionUpdate === 'agent_message_chunk' && !left) rec.write('text', u.content, u.messageId);
      if (u?.sessionUpdate === 'agent_thought_chunk' && !left) rec.write('thinking', u.content, u.messageId);
      if (u?.sessionUpdate === 'tool_call' || u?.sessionUpdate === 'tool_call_update') rec.step(u);
      if (u?.sessionUpdate === 'plan') { s.plan = (u.entries || []).map((x) => ({ title: String(x.content), status: { completed: 'done', in_progress: 'active' }[x.status] || 'pending' })); emitSoon(); }
      if (u?.sessionUpdate === 'usage_update' && u.size > 0) { p.size = u.size; r.use = { key, window: u.size, tokens: u.used, real: true, left: 0, counts: r.use?.counts, parts: { conversation: u.used } }; }
    }
  } catch (e) { if (!turn.signal.aborted) throw e; } finally {
    r.control.signal.removeEventListener('abort', end);
    for (const w of mine) w.resolve({ stopped: true });
    if (plan) rec.write('text', { type: 'text', text: plan });
    await rec.end((over && over !== 'cancelled') || plan !== null ? 'done' : 'stopped');
  }
  sweep(s);
  if (unasked.size) add(s, { type: 'note', tone: 'quiet', text: `${p.name} did not ask before it changed ${[...unasked].slice(0, 5).join(', ')}${unasked.size > 5 ? ` and ${unasked.size - 5} more` : ''}. Its own settings allow that.` });
  const m = (s.usage.models[key] ??= { name: info.name || p.name, on: p.plan || p.name, in: 0, out: 0, cost: 0, calls: 0, ms: 0, tokens: 0 });
  m.calls++;
  if (!over && !left && !turn.signal.aborted) bad ??= { message: 'the local server stopped before the work was finished' };
  if (bad && !left) {
    const said = bad.message.replace(/\.?\s*$/, '.');
    // Some programs also say the error as if the model had said it. It is not part of the conversation.
    const last = lineOf(s).at(-1);
    if (last.type === 'assistant' && last.text && !last.calls.length && said.includes(last.text.replace(/\.?\s*$/, ''))) drop(s, last);
    if (/too long|context (window|length)|maximum context|too many tokens/i.test(said) && tries < 2) {
      limits.set(key, Math.floor(Math.min(limits.get(key) || Infinity, windowOf(p, info)) * 0.6)); // it had less room than it said
      await local('agent', { what: 'close', ...who });
      return agentTurn(s, r, { model, mode }, tries + 1);
    }
    if (/\b(limit|quota|credits?|allowance|exhausted|too many requests)\b|\b429\b/i.test(said)) throw new ModelError(`${p.name} has no allowance left right now: ${said} Pick another model and press Try again. It carries on from here.`, 'credit');
    throw new ModelError(`${p.name}: ${said}`);
  }
  s.agents = { ...s.agents, [p.id]: { id: got.id, seen: lineOf(s).findLast((it) => it.type !== 'note')?.id } }; // up to here it knows everything
  changed(s);
  save(s);
  if (r.control.signal.aborted) throw new ModelError('Stopped.', 'stopped');
  if (over === 'refusal') add(s, { type: 'note', tone: 'quiet', text: `${p.name} declined this request.` });
  if (over === 'max_turn_requests' || over === 'max_tokens') add(s, { type: 'note', tone: 'pause', text: `${p.name} paused, because this turn got very long.`, fix: 'continue' });
  return { whole: true, switched: left, calls: [] };
}

// The folder has settings that let such a program start others by itself. That needs a yes, for exactly these files.
const trusting = new Map(); // folder → the question that is open about it
const distrust = (p) => new ModelError(`${p.name} was not started, because you do not trust this folder's settings. Other models can still work here: they do not use those files.`);
async function trustFolder(s, r, p, res) {
  const open = trusting.get(s.folder);
  if (!open) {
    const mine = askTrust(s, r, p, res).finally(() => trusting.delete(s.folder));
    trusting.set(s.folder, mine);
    return mine;
  }
  // The agents of a team begin at the same moment, and one question is enough for all of them. If the one that asks is
  // stopped before you answer, the next one asks.
  const stopped = new Promise((_, no) => { r.control.signal.addEventListener('abort', () => no(new ModelError('Stopped.', 'stopped')), { once: true }); });
  return Promise.race([open.catch((e) => { if (e.kind !== 'stopped') throw distrust(p); }), stopped]);
}
async function askTrust(s, r, p, { ask, files }) {
  const it = add(s, { type: 'tool', callId: uid(), name: 'agent_step', label: 'Trust', what: 'this folder', status: 'waiting', ask: { kind: 'command', yes: 'I trust this folder', question: `Let ${p.name} work in this folder?`, command: showInvisible(files.map((f) => `${f.path}\n${f.text}`).join('\n\n')), risks: ['This folder has settings for coding agents. They can start programs without asking (hooks, MCP servers, plugins). Only allow it if you trust where this project comes from.'], hint: `You are asked again when ${files.length === 1 ? 'this file changes' : 'one of these files changes'}.`, always: false } });
  const status = r.status;
  r.status = '';
  emit();
  notify(s, 'needs your OK');
  const answer = await new Promise((resolve) => { r.waiting.set(it.id, { resolve }); });
  r.waiting.delete(it.id);
  drop(s, it);
  emit();
  if (answer.stopped) throw new ModelError('Stopped.', 'stopped');
  if (answer.deny) throw distrust(p);
  state.settings.trusted = { ...state.settings.trusted, [s.folder]: ask };
  r.status = status;
  save();
}

// The text of a file, null when there is none, and undefined when it is not text, or in an old form that only the disk has.
const textOf = (ws, path) => ws.read(path).then((f) => (f.binary || f.coding ? undefined : f.text ?? ''), () => null);
const patch = (text, { old, now }) => (old === null || text === null || text === undefined || !old || !text.includes(old) ? now : text.replace(old, () => now));

// The card shows everything a call would do. Every changed file is on it.
function cardFor(p, { got, data }, early) {
  // "Always" would be far too much for steps this app does not know, such as the tools of an MCP server.
  const base = { risks: got.risks, always: !got.risks.length && got.name !== 'agent_step' };
  if (got.name === 'run_command' && got.exact) return { ...base, kind: 'command', question: `Let ${p.name} run this command?`, command: showInvisible(got.args.command), purpose: typeof data.rawInput?.description === 'string' ? data.rawInput.description.slice(0, 300) : '', hint: INSTALL_HINT(got.args.command) };
  if (got.diffs.length) {
    const diffs = [...new Set(got.diffs.map((d) => d.path))].map((path) => {
      const mine = got.diffs.filter((d) => d.path === path);
      const text = early[path] ?? mine[0].old;
      return { path, diff: diffLines(text ?? '', mine.reduce(patch, text)) };
    });
    return { ...base, kind: 'diff', question: diffs.length === 1 ? `Let ${p.name} change ${diffs[0].path}?` : `Let ${p.name} change ${diffs.length} files?`, path: diffs[0].path, diffs };
  }
  if (got.name === 'fetch_url') return { ...base, kind: 'address', question: `Let ${p.name} open this address?`, url: got.args.url };
  const question = got.name === 'read_file' ? `Let ${p.name} read ${got.what}?` : `${p.name} asks for your OK`;
  const more = data.rawInput && typeof data.rawInput === 'object' && Object.keys(data.rawInput).length ? JSON.stringify(data.rawInput, null, 2).slice(0, 6000) : got.output.slice(0, 6000);
  return { ...base, kind: 'command', question, command: showInvisible([got.title, more].filter(Boolean).join('\n\n')) };
}

// Writes down how a step ended, and keeps the original of every file it changed, for the Changes tab.
async function settleStep(s, r, x, status, ws) {
  const { got, it } = x;
  const extra = {};
  if (got.kind === 'edit' && status === 'done') {
    for (const path of got.paths.filter((f) => !isElsewhere(f, s.folder))) {
      const now = await textOf(ws, path);
      let before = await x.early[path];
      if (now === undefined || before === undefined) continue;
      // It may have been changed before it could be read. Then the change is taken back in thought.
      if (before === now && now !== null) before = got.diffs.filter((d) => d.path === path).reduceRight((t, d) => (d.old === null ? null : t !== null && d.now && t.includes(d.now) ? t.replace(d.now, () => d.old) : t), now);
      if (before === now) continue;
      keepBefore(s, it, path, before, now);
      r.touched.add(path);
      const diff = diffLines(before ?? '', now ?? '');
      extra.show ??= slim({ kind: 'diff', path, diff, created: before === null, deleted: now === null });
      extra.note ??= `+${diff.add} −${diff.del}`;
    }
  }
  if (['running', 'waiting'].includes(it.status)) finishTool(it, status, cleanOutput(got.output) || (status === 'stopped' ? (r.control.signal.aborted ? 'The user stopped this before it finished.' : 'This was cut off before it finished. It may have been done in part.') : got.kind === 'edit' ? `Changed ${it.what}.` : '(no output)'), extra);
  if (['edit', 'command'].includes(got.kind)) changed(s);
  save(s);
  emit();
}

// ---------- summaries: only on /compact, or if chosen in Settings ----------

async function writeSummary(s, r, { p, info, key, size }, keep) {
  const line = lineOf(s);
  const cutAt = keep ? cutPoint(line) : line.length;
  const from = line.findLastIndex((it) => it.type === 'compact');
  const old = line.slice(Math.max(0, from), cutAt);
  if (!old.some((it) => it.type === 'assistant')) return false;
  r.status = 'Writing a summary…';
  emit();
  const messages = summaryRequest(talkOf({ items: old, sources: {} }, key, p), Math.floor((size * 0.6) / perChar(key)));
  const reply = await streamReply({ provider: p, model: s.model.id, info, messages, window: size, privacy: state.settings.privacy, signal: r.control.signal });
  if (!reply.text.trim()) throw new ModelError('The model returned an empty summary, so nothing was changed.');
  const it = { id: uid(), at: Date.now(), rev: 0, type: 'compact', summary: reply.text.trim(), by: { key, name: info.name || s.model.id, on: p.name } };
  count(s, p, info, key, it, reply, measure(messages.map((m) => ({ ...m, calls: [] }))));
  s.items.splice(cutAt < line.length ? s.items.indexOf(line[cutAt]) : s.items.length, 0, it);
  r.fits.clear();
  r.status = '';
  save(s);
  emit();
  return true;
}
// Keeps the last few steps word for word, and never separates a call from its result.
function cutPoint(items) {
  const replies = items.map((it, i) => (it.type === 'assistant' && !it.live ? i : -1)).filter((i) => i >= 0);
  const user = items.findLastIndex((it) => it.type === 'user');
  const step = replies.length > 3 ? replies[replies.length - 3] : -1;
  return step > 0 ? Math.max(step, 0) : Math.max(user, 0);
}
async function compactIfNeeded(s, r, where) {
  const used = (measure(talkOf(s, where.key, where.p)) + 12_000) * perChar(where.key);
  if (used > where.size * 0.8) await writeSummary(s, r, where, true);
}
export async function compactNow(old) {
  const r = rt(old.id);
  if (r.working) { toast('Wait until the current work is done, or stop it first.', 'error'); return; }
  if (onlyLooks(old)) return;
  const p = provider(old.model?.provider);
  if (!p) { toast('Pick a model first.', 'error'); return; }
  if (p.kind === 'agent') { toast(`${p.name} looks after its own window. Pick another model to write a summary here.`); return; }
  Object.assign(r, { working: true, control: new AbortController(), started: Date.now(), calls: 0 });
  emit();
  const s = await takeOver(old);
  if (!s) { r.working = false; emit(); return; }
  try {
    const info = await details(p, s.model.id);
    if (!await writeSummary(s, r, { p, info, key: modelKey(s.model), size: windowOf(p, info) }, false)) toast('There is nothing to summarise yet.');
  } catch (e) { if (!r.control.signal.aborted) toast(scrubAll(e.message), 'error'); }
  Object.assign(r, { working: false, status: '' });
  save(s);
  flush().finally(() => release(s.id));
  emit();
}

// ---------- running one tool call ----------

function finishTool(it, status, output, extra = {}) {
  Object.assign(it, { status, output: clipOutput(output), ended: Date.now(), ask: null, question: null, ...extra });
  touch(it);
}

async function runCall(s, r, c) {
  const name = toolName(c.name);
  const it = add(s, { type: 'tool', callId: c.id, name: name || c.name, status: 'running', started: Date.now(), what: '' });
  emit();
  const tool = name && TOOLS[name];
  const ctx = contextFor(s, r, it);
  try {
    if (tool && isAway(s) && !WITHOUT_FILES.has(name) && !['look_back', 'use_team'].includes(name)) throw new ToolError(`${name} does not work here: the folder of this conversation is on the user's computer, and nothing in it can be read, changed or run from a browser. Write what is needed in your reply.`);
    if (WEB && tool?.server) throw new ToolError(`${name} does not work here. Go on without it, or ask the user for the text.`);
    if (!tool || (tool.shell && !s.folder) || (s.bench && !BENCH_TOOLS.has(name) && name !== 'look_back')) throw new ToolError(tool ? `${name} needs a project folder, and none is open in this session. The user can open one with the folder button under the message box.` : `There is no tool called ${c.name}. Use one of: ${toolList(Boolean(s.folder)).map((t) => t.function.name).join(', ')}.`);
    if (c.half) throw new ToolError('This call was cut off because the reply got too long, so nothing was done. Write long files in parts: the first part with write_file, then the rest with edit_file.');
    if (s.lead && REFUSED_TO_MEMBERS[name]) throw new ToolError(REFUSED_TO_MEMBERS[name]);
    const args = readArgs(name, c.args);
    const mode = r.planning ? 'plan' : s.mode;
    it.what = String(args.path ?? args.command ?? args.query ?? args.url ?? args.id ?? ''); // until the tool says it better
    if (decide({ mode, allow: s.allow, name, kind: tool.kind }) === 'refuse') {
      finishTool(it, 'denied', 'Refused: nothing can be changed while planning. Describe the change in your plan instead.', { why: r.planning ? 'Still planning' : 'Plan only mode' });
      return it;
    }
    const job = await tool.prepare(args, ctx);
    it.what = job.what || '';
    const facts = { name, kind: tool.kind, risks: job.risks || [] };
    if (!job.nothing && decide({ mode, allow: s.allow, ...facts }) === 'ask') {
      Object.assign(it, { status: 'waiting', ask: { ...job.ask, risks: facts.risks, always: !facts.risks.length } });
      touch(it);
      save(s);
      emit();
      notify(s, 'needs your OK');
      const answer = await new Promise((resolve) => { r.waiting.set(it.id, { resolve, facts }); });
      r.waiting.delete(it.id);
      if (answer.stopped) throw new ModelError('Stopped.', 'stopped');
      if (answer.deny) {
        finishTool(it, 'denied', `The user denied this ${tool.kind === 'command' ? 'command' : 'call'}. Do not try the same thing another way. Ask what they would prefer, or continue without it.`, { why: 'You denied this' });
        return it;
      }
      Object.assign(it, { status: 'running', ask: null, started: Date.now() });
      touch(it);
      emit();
    }
    const result = await job.run();
    if (result.private || job.risks?.includes(TOUCHES_KEYS)) it.only = r.asking;
    finishTool(it, result.failed ? 'failed' : 'done', result.output, { show: slim(result.show ?? null), note: result.note || '', idle: result.idle || undefined });
    if (tool.kind === 'edit') r.touched.add(it.what);
    if (['edit', 'command'].includes(tool.kind)) changed(s);
  } catch (e) {
    if (r.control.signal.aborted || e.kind === 'stopped') throw new ModelError('Stopped.', 'stopped');
    finishTool(it, 'failed', `Error: ${e instanceof ToolError || e instanceof ModelError ? e.message : `the tool failed (${e.message})`}`);
  } finally { save(s); emit(); }
  // Small models can get stuck repeating themselves. A nudge usually gets them moving again.
  const same = `${it.name} ${c.args} ${it.output}`;
  r.repeats = same === r.lastCall ? r.repeats + 1 : 0;
  r.lastCall = same;
  if (r.repeats >= 2) it.output += '\n[You have made this exact call several times with the same result. Try something different, or answer with what you know.]';
  return it;
}

const slim = (show) => (show?.kind === 'diff' && show.diff.lines.length > 1500 ? { ...show, diff: { ...show.diff, lines: show.diff.lines.filter((l) => l.k !== ' ').slice(0, 1500) } } : show);

export function answerAsk(id, itemId, answer) {
  const s = byId(id);
  const w = rt(id).waiting.get(itemId);
  if (!s || !w) return;
  if (answer === 'always') s.allow[w.facts.name] = true;
  w.resolve({ deny: answer === 'deny' });
  if (answer === 'always') recheck(s);
}
export const answerQuestion = (id, itemId, text) => rt(id).waiting.get(itemId)?.resolve({ text });

// A looser mode or "Always allow" also settles requests that are already on screen.
function recheck(s) {
  for (const w of rt(s.id).waiting.values()) if (w.facts && decide({ mode: s.mode, allow: s.allow, ...w.facts }) === 'allow') w.resolve({});
}
export function setMode(s, mode) { s.mode = mode; state.ui.menu = null; recheck(s); save(s); emit(); }
export function disallow(s, name) { delete s.allow[name]; save(s); emit(); }

// Where an address came from: the person, a page or search result, or nowhere (the model made it up).
function whereSeen(s, href) {
  const forms = [href, href.replace(/\/$/, ''), href.replace(/^https?:\/\//, '').replace(/\/$/, '')];
  const has = (text) => forms.some((f) => { for (let at = text.indexOf(f); at !== -1; at = text.indexOf(f, at + 1)) if (!/[\w\-./?=&%#~+:@]/.test(text[at + f.length] || ' ') || /^[/.,:]?(\s|$|[)\]>"'])/.test(text.slice(at + f.length, at + f.length + 2))) return true; return false; });
  const { items } = leadOf(s);
  if (items.some((it) => it.type === 'user' && !it.auto && has(it.text))) return 'user';
  if (items.some((it) => it.type === 'tool' && (it.name === 'web_search' || it.name === 'fetch_url') && it.status === 'done' && has(it.output || ''))) return 'web';
  return null;
}

// How much one result may bring, in characters. In a small window a page is small too, and the next one can follow.
const pageOf = (r, share, most) => Math.min(most, Math.max(2000, Math.floor(((r.use?.window || Infinity) * share) / 0.3)));

function contextFor(s, r, it) {
  const { signal } = r.control;
  const ask = (op, args) => local(op, args, signal);
  return {
    folder: s.folder, mode: s.mode, ws: spaceOf(s, signal), local: ask, lookBack: (args) => lookBack(leadOf(s).items, args, { may: provider(r.asking) ? mayOf(provider(r.asking)) : () => false, most: pageOf(r, 0.25, 24_000) }), page: pageOf(r, 0.4, MAX_OUTPUT - 1500), provider: provider(r.asking)?.name || 'the model',
    path: (p) => cleanPath(p, s.folder),
    whereSeen: (href) => whereSeen(s, href),
    seen: (path, hash) => { r.seen[path] = hash ?? true; },
    // Files loaded as project context count as read too, as long as they have not changed since.
    wasSeen: (path, hash) => (path in r.seen && (r.seen[path] === hash || r.seen[path] === true)) || Boolean(r.loaded?.files.some((f) => f.path === path && f.hash === hash) && r.use?.counts?.files),
    keepOriginal(path, before, after) { keepBefore(s, it, path, before, after); },
    setPlan(steps) { s.plan = steps; },
    dealOut(parts) {
      const members = teamOf(s);
      if (!members.length) throw new ToolError('There is no team in this session. Do the work yourself. The user can choose a team under the message box.');
      const dealt = dealOut(parts, members);
      if (!dealt.length) throw new ToolError(`Give at least one part, each with who does it and what to do. The team: ${members.map((m) => m.name).join(', ')}.`);
      if (dealt.length > MOST_PARTS) throw new ToolError(`That are ${dealt.length} parts, and ${MOST_PARTS} is the most at once. Hand out the most important ones first.`);
      return dealt;
    },
    useTeam: (parts) => workOn(s, r, it, parts, { textOf: (i) => partText(parts, i, s.goal) }),
    syntax: (path, before, after) => syntaxProblem(path, before, after, signal).catch(() => ''),
    async question(q) {
      Object.assign(it, { status: 'waiting', question: q });
      touch(it); save(s); emit();
      notify(s, 'has a question for you');
      const answer = await new Promise((resolve) => { r.waiting.set(it.id, { resolve }); });
      r.waiting.delete(it.id);
      if (answer.stopped) throw new ModelError('Stopped.', 'stopped');
      it.status = 'running';
      return answer.text;
    },
    async runCommand(command, timeout) {
      const res = await ask('run', { root: s.folder, command, timeout });
      let text = '';
      let exit = null;
      for await (const line of ndjson(res)) {
        if (line.out) { text += line.out; it.show = { kind: 'output', text: clipMiddle(cleanOutput(text), 6000) }; touch(it); emitSoon(120); }
        if (line.exit) exit = line.exit;
      }
      if (signal.aborted) throw new ModelError('Stopped.', 'stopped');
      if (!exit) throw new ToolError('The local server stopped before the command finished.');
      const out = cleanOutput(text).trimEnd();
      const took = `${(exit.ms / 1000).toFixed(1)} s`;
      const end = exit.timedOut ? `stopped after ${exit.seconds} s, the time limit` : exit.error ? `could not start: ${exit.error}` : exit.signal ? `ended by ${exit.signal}` : `exit code ${exit.code}`;
      return { output: `${out || '(no output)'}\n[${end}, ${took}]${exit.leftover ? '\n[Something was still running when the command ended, and was stopped. Use background: true for servers.]' : ''}`, show: { kind: 'output', text: clipMiddle(out, 6000) }, note: exit.timedOut ? 'timed out' : exit.code === 0 ? took : end, failed: exit.code !== 0 };
    },
    async startProcess(command) {
      const got = await ask('start', { root: s.folder, command });
      r.cursors[got.id] = got.next;
      pollProcs();
      const url = findUrl(got.text);
      return { output: `${got.running ? `Started in the background as ${got.id}. It keeps running. Use process_output to read more and stop_process to end it.` : `It ended right away with exit code ${got.code}.`}\n${got.text.trimEnd()}`, show: { kind: 'output', text: clipMiddle(got.text.trimEnd(), 6000), url, proc: got.running ? got.id : null }, note: got.running ? `running as ${got.id}` : `exit code ${got.code}`, failed: !got.running && got.code !== 0 };
    },
    async processOutput(id) {
      const got = await ask('output', { id, since: r.cursors[id] || 0 });
      r.cursors[id] = got.next;
      const url = findUrl(got.text);
      return { output: `[${got.running ? 'still running' : `ended with ${got.signal || `exit code ${got.code}`}`}]\n${got.text.trimEnd() || '(nothing new)'}`, show: { kind: 'output', text: clipMiddle(got.text.trimEnd(), 6000), url }, note: got.running ? 'running' : 'ended' };
    },
    async stopProcess(id) {
      const got = await ask('stop', { id });
      pollProcs();
      return { output: got.running ? `${id} is still shutting down.` : `${id} is stopped.` };
    },
    preview(target) { const shown = showPreview(s, target); return { output: `Showing ${shown} in the Preview tab.`, show: { kind: 'preview', target: shown } }; },
    async runScript(code) {
      const files = s.folder ? {} : Object.fromEntries(Object.entries(s.files).filter(([f]) => /\.(js|mjs|cjs|json)$/.test(f)));
      const got = await runInSandbox(code, { signal, files });
      // Defining a function is not testing it. Small models mix the two up and then report success.
      const empty = !got.error && !got.lines.length && (got.idle || got.value === null);
      const lost = /(?:module\.exports\.|exports\.)?([A-Za-z_$][\w$]*) is not (?:defined|a function)/.exec(got.error || '')?.[1];
      const home = lost && Object.keys(files).find((f) => new RegExp(`export\\s+(async\\s+)?(function\\*?|const|let|var|class)\\s+${lost.replace(/\$/g, '\\$')}\\b|exports\\.${lost.replace(/\$/g, '\\$')}\\b|(export|module\\.exports\\s*=)\\s*\\{[^}]*\\b${lost.replace(/\$/g, '\\$')}\\b`).test(files[f]));
      if (home) got.error += `\nA snippet starts empty. Import it first: import { ${lost} } from "./${home}";`;
      const text = [...got.lines, ...(got.error ? [`Error: ${got.error}`] : got.value !== null && got.value !== undefined ? [`→ ${got.value}`] : [])].join('\n');
      return { output: empty ? `${text || '(no output)'}\n[This checked nothing: it printed no result. Call the code and print what it returns.]` : text, show: { kind: 'output', text: clipMiddle(text, 6000), code }, note: got.error ? 'error' : empty ? 'printed nothing' : '', failed: Boolean(got.error), idle: empty };
    },
  };
}

const findUrl = (text) => /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::\d+)?[^\s"'<>)\]]*/.exec(cleanOutput(text))?.[0].replace('0.0.0.0', 'localhost') || null;

// Until everything that has come in by now is dealt with. A timer could take a minute in a tab that nobody looks at.
const arrived = () => new Promise((resolve) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); resolve(); }; port2.postMessage(0); });
async function* ndjson(res) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    let got;
    try { got = await reader.read(); } catch { return; }
    if (got.done) break;
    buffer += got.value;
    const parts = buffer.split('\n');
    buffer = parts.pop();
    for (const p of parts) if (p) yield JSON.parse(p);
  }
}

// ---------- side pane: files, changes, preview, tasks ----------

export function openPane(tab) { ui({ pane: true, tab }); const s = current(); if (tab === 'files' && !s.folder) return; if (tab === 'files') loadDir(s, ''); if (tab === 'changes') loadChanges(s); if (tab === 'tasks') pollProcs(); }

export async function loadDir(s, path) {
  const r = rt(s.id);
  try { r.tree[path] = (await spaceOf(s).list(path)).entries; r.treeError = null; } catch (e) { r.treeError = e.message; if (path) delete r.tree[path]; }
  emit();
}
export const treeOf = (s, path) => (s.folder ? rt(s.id).tree[path] : privateWorkspace(s.files).list(path).entries);
export function toggleDir(s, path) { const r = rt(s.id); if (r.open.has(path)) r.open.delete(path); else { r.open.add(path); loadDir(s, path); } emit(); }

let refreshTimer = null;
function changed(on) {
  const s = leadOf(on);
  const r = rt(s.id);
  r.changes = null;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (state.ui.pane && state.currentId === s.id) {
      if (state.ui.tab === 'files' && s.folder) for (const d of ['', ...r.open]) loadDir(s, d);
      if (state.ui.tab === 'changes') loadChanges(s);
      if (r.viewer) openFile(s, r.viewer.path, null, true);
    }
    if (s.preview?.kind === 'file') renderPreview(s);
  }, 250);
}

export async function openFile(s, given, line = null, quiet = false) {
  const r = rt(s.id);
  let path;
  try { path = cleanPath(given, s.folder); } catch (e) { toast(e.message, 'error'); return; }
  if (!quiet) { r.viewer = { path, line, loading: true }; ui({ pane: true, tab: 'files' }); if (s.folder && !r.tree['']) loadDir(s, ''); }
  let next;
  try {
    const got = await spaceOf(s).read(path);
    next = { path, line, text: got.text, binary: got.binary, size: got.size };
    if (got.binary && s.folder && /\.(png|jpe?g|gif|webp|avif|ico|svg)$/i.test(path)) { const a = await spaceOf(s).asset(path); next.image = `data:${a.mime};base64,${a.base64}`; }
  } catch (e) { next = { path, error: e.message }; }
  if (r.viewer?.path === path) { r.viewer = next; emit(); }
}
export function closeFile(s) { rt(s.id).viewer = null; emit(); }

export async function loadChanges(s) {
  const r = rt(s.id);
  const ws = spaceOf(s);
  const out = [];
  for (const [path, before] of Object.entries(s.originals)) {
    if (before === false) { out.push({ path, tooBig: true, add: 0, del: 0, lines: [] }); continue; }
    let now = null;
    try { now = (await ws.read(path)).text ?? null; } catch { /* deleted since */ }
    if (now === before) continue;
    out.push({ path, status: before === null ? 'new' : now === null ? 'deleted' : 'changed', ...diffLines(before, now) });
  }
  r.changes = out;
  emit();
}
// ---------- going back ----------

// The original of a changed file for the Changes tab, and for going back the smallest piece that undoes this one change.
function keepBefore(s, it, path, before, after) {
  if (!(path in s.originals)) s.originals[path] = before !== null && before.length > 200_000 ? false : before;
  const [a, b] = [before ?? '', after ?? ''];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  (it.undo ??= []).push({ t: Date.now(), in: s.folder || '', path, at: start, put: a.slice(start, a.length - end), take: b.length - start - end, was: before !== null, is: after !== null, sum: sumOf(b) });
}
const sumOf = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0; return `${text.length}.${h}`; };

// What going back to just before one of your messages would do.
export function rewindPlan(s, id) {
  const from = s.items.findIndex((it) => it.id === id && it.type === 'user');
  if (from < 0) return null;
  const later = s.items.slice(from);
  return { from, text: typed(s.items[from]), images: s.items[from].images, steps: later.filter((it) => it.type === 'assistant').length, files: [...new Set(later.flatMap((it) => (it.undo || []).map((u) => u.path)))], commands: later.filter((it) => it.type === 'tool' && ['run_command', 'process_output'].includes(it.name) && ['done', 'failed'].includes(it.status)).length };
}
// Takes back what these steps did to files, newest first. Returns the files that had to be left alone.
async function takeBack(s, items) {
  const ws = spaceOf(s);
  const left = new Set();
  // The newest change first. In a team several may have changed one file, so the time counts and not the place in the list.
  for (const u of items.flatMap((it) => it.undo || []).sort((a, b) => (a.t || 0) - (b.t || 0)).reverse()) {
    if (left.has(u.path)) continue;
    if (u.in !== undefined && u.in !== (s.folder || '')) { left.add(u.path); continue; } // it was done in another place
    try {
      const now = await (async () => ws.read(u.path))().catch(() => null);
      const text = now ? now.text ?? '' : '';
      if (Boolean(now) !== u.is || now?.binary || sumOf(text) !== u.sum) { left.add(u.path); continue; }
      if (!u.was) await ws.remove(u.path); else await ws.write(u.path, text.slice(0, u.at) + u.put + text.slice(u.at + u.take), now?.hash ?? undefined);
      delete rt(s.id).seen[u.path];
    } catch { left.add(u.path); }
  }
  const kept = s.items.filter((it) => !items.includes(it));
  for (const path of new Set(items.flatMap((it) => (it.undo || []).map((u) => u.path)))) if (!left.has(path) && !kept.some((it) => it.undo?.some((u) => u.path === path))) delete s.originals[path];
  return left;
}

// Takes back every file change since then, newest first, and the conversation with it. Your message goes back into
// the box. A file that something else has changed in the meantime is left alone.
export async function rewind(old, id) {
  const r = rt(old.id);
  if (!rewindPlan(old, id) || r.working || onlyLooks(old)) return;
  const s = await takeOver(old);
  if (!s) return;
  const plan = rewindPlan(s, id);
  const later = s.items.slice(plan.from);
  s.items = s.items.slice(0, plan.from);
  if (later.some((it) => it.goal && it.at === s.goal?.at)) s.goal = null;
  const left = isAway(s) ? new Set() : await takeBack(s, later);
  closeAgents(s);
  backToBox(s, plan.text, plan.images);
  Object.assign(r, { loaded: null, use: null, changes: null });
  r.fits.clear();
  r.touched.clear();
  save(s);
  flush().finally(() => release(s.id));
  changed(s);
  emit();
  toast(isAway(s) ? 'Back to before that message. The files in the folder are as they were.' : left.size ? `Back to before that message. Left alone, because something else changed them since or they are in another folder: ${[...left].join(', ')}.` : plan.files.length ? `Back to before that message, with ${plan.files.length === 1 ? `${plan.files[0]} as it was` : `${plan.files.length} files as they were`}.` : 'Back to before that message.', left.size ? 'error' : 'info');
}

// Puts a file back the way it was before this session first changed it.
export async function revert(s, path) {
  if (onlyLooks(s)) return;
  const ws = spaceOf(s);
  const before = s.originals[path];
  try {
    if (before === null) await ws.remove(path); else await ws.write(path, before);
    delete s.originals[path];
    delete rt(s.id).seen[path];
    toast(`${path} is back to how it was.`);
  } catch (e) { toast(e.message, 'error'); }
  save(s);
  changed(s);
  await loadChanges(s);
}

// File names for the @ menu.
export async function suggestFiles(s, typed) {
  const r = rt(s.id);
  if (!s.folder) r.paths = Object.keys(s.files);
  else if (!r.pathsAt || Date.now() - r.pathsAt > 20_000) {
    r.pathsAt = Date.now();
    const got = (await local('git', { root: s.folder, what: 'files' }).catch(() => ({}))).files || (await local('glob', { root: s.folder, pattern: '**/*', limit: 2000 }).catch(() => ({ files: [] }))).files;
    r.paths = got.filter(isListed);
  }
  const want = typed.toLowerCase();
  const score = (f) => { const p = f.toLowerCase(); const base = p.split('/').pop(); return base.startsWith(want) ? 0 : base.includes(want) ? 1 : p.includes(want) ? 2 : 9; };
  return (r.paths || []).map((f) => [score(f), f]).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length || (a[1] < b[1] ? -1 : 1)).slice(0, 8).map(([, f]) => f);
}

// ---------- continuing a Claude Code session ----------

// Sessions that this app started in another program are here already.
const elsewhere = (list) => list.filter((x) => !/^This (was loaded from|is work that is already under way in) the folder /.test(x.title) && !state.sessions.some((s) => Object.values(s.agents || {}).some((a) => a.id === x.id)));
export const listClaude = async (folder) => ({ sessions: elsewhere((await local('history', { root: folder })).sessions) });
export async function importClaude(folder, { id, title }) {
  const { turns } = await local('history', { root: folder, id });
  const items = [];
  const open = new Map();
  const put = (item) => { const it = { id: uid(), at: Date.now(), rev: 0, ...item }; items.push(it); return it; };
  for (const t of turns) {
    if (t.role === 'user') put({ type: 'user', text: t.text });
    if (t.role === 'assistant') {
      const it = put({ type: 'assistant', text: t.text, thinking: '', calls: [], by: { key: 'claude-code', name: (t.model || 'Claude').replace(/^claude-/, 'Claude ').replace(/-\d{8}$/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/-/g, ' '), on: 'Claude Code' } });
      for (const c of t.calls) {
        const name = toolName(c.name);
        let args = null;
        if (name) { try { args = readArgs(name, JSON.stringify(c.input)); if (args.path) args.path = cleanPath(args.path, folder); } catch { args = null; } }
        // Tools this app does not have stay in the conversation as plain text, so nothing is lost.
        if (!args) { it.text = [it.text, `[Used ${c.name}: ${clipMiddle(JSON.stringify(c.input), 1500)}]`].filter(Boolean).join('\n\n'); open.set(c.id, { it, name: c.name }); continue; }
        const call = { id: uid(), pid: '', name, args: JSON.stringify(args) };
        it.calls.push(call);
        const only = name === 'read_file' && isSecretPath(args.path || '') ? 'claude-code' : undefined;
        open.set(c.id, { tool: put({ type: 'tool', callId: call.id, name, only, status: 'stopped', what: String(args.path ?? args.command ?? args.query ?? args.pattern ?? args.url ?? ''), output: 'There is no result for this call.', started: 0, ended: 0 }) });
      }
    }
    if (t.role === 'tool' && open.has(t.id)) {
      const o = open.get(t.id);
      if (o.tool) Object.assign(o.tool, { status: t.failed ? 'failed' : 'done', output: clipOutput(t.text), show: { kind: 'output', text: clipMiddle(t.text, 3000) } });
      else o.it.text += `\n\n[${o.name} returned: ${clipMiddle(t.text, 3000)}]`;
    }
  }
  if (!items.length) throw new ToolError('That session is empty.');
  const from = current();
  const s = { ...blank(), title: title.slice(0, 80), named: true, items, model: from?.model || state.settings.lastModel, folder };
  state.sessions.unshift(s);
  closeDialog();
  select(s.id);
  save(s);
  return s;
}

// The same for any connected agent that can show its sessions, through the protocol. The steps are read the way they are
// read while an agent works, so they look and behave like steps that were made here.
export async function listFrom(p, folder, trust = state.settings.trusted[folder]) {
  const got = await local('agent', { what: 'sessions', agent: p.agent, command: p.command, root: folder, trust });
  return got.ask ? got : { sessions: elsewhere(got.sessions) };
}
export function trustFiles(folder, digest) { state.settings.trusted = { ...state.settings.trusted, [folder]: digest }; save(); }
export async function importFrom(p, folder, { id, title }) {
  const { updates, ask } = await local('agent', { what: 'replay', agent: p.agent, command: p.command, root: folder, id, trust: state.settings.trusted[folder] });
  if (ask) throw new ToolError('The settings for agents in this folder have just changed. Open the list again.');
  const items = [];
  const make = (item) => { const it = { id: uid(), at: Date.now(), rev: 0, ...item }; items.push(it); return it; };
  const rec = recorder({
    folder, owner: p.id, by: { key: `${p.id}::default`, name: p.name, on: p.plan || 'this computer' }, make, draw: touch,
    finish(x, status) {
      const d = x.got.diffs[0];
      const diff = d && diffLines(d.old ?? '', d.now);
      finishTool(x.it, x.data.status ? status : 'stopped', cleanOutput(x.got.output) || (d ? `Changed ${x.got.what}.` : '(no output)'), diff ? { show: slim({ kind: 'diff', path: d.path, diff }), note: `+${diff.add} −${diff.del}` } : {});
    },
  });
  let mine = null; // your message that is being put together
  for (const u of updates) {
    if (u.sessionUpdate === 'user_message_chunk') {
      const text = u.content?.type === 'text' ? u.content.text : `[${u.content?.type || 'attachment'}]`;
      if (!mine) { await rec.end(); mine = make({ type: 'user', text: '' }); }
      mine.text = [mine.text, text].filter(Boolean).join('\n\n');
      continue;
    }
    if (u.sessionUpdate === 'agent_message_chunk') { mine = null; rec.write('text', u.content, u.messageId); }
    if (u.sessionUpdate === 'agent_thought_chunk') { mine = null; rec.write('thinking', u.content, u.messageId); }
    if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') { mine = null; rec.step(u); }
  }
  await rec.end();
  const real = items.filter((it) => it.type !== 'assistant' || it.text || it.thinking || it.calls?.length);
  if (!real.length) throw new ToolError('That session is empty.');
  const s = { ...blank(), title: (title || shortTitle(real[0].text || 'Session')).slice(0, 80), named: true, items: real, model: current()?.model || state.settings.lastModel, folder };
  state.sessions.unshift(s);
  closeDialog();
  select(s.id);
  save(s);
  return s;
}

// The way back to a terminal: the agent's own session holds everything up to its last turn here.
const IN_TERMINAL = { claude: 'claude --resume', codex: 'codex resume', opencode: 'opencode --session', qwen: 'qwen --resume', grok: 'grok --resume', kimi: 'kimi --session' };
export function terminalCommand(s) {
  const p = provider(s.model?.provider);
  const id = p?.kind === 'agent' && s.agents?.[p.id]?.id;
  if (!id || !IN_TERMINAL[p.agent]) return '';
  const drive = /^[a-z]:/i.test(s.folder); // then it is for PowerShell, which writes both parts in another way
  return `cd '${s.folder.replace(/'/g, drive ? "''" : "'\\''")}'${drive ? ';' : ' &&'} ${IN_TERMINAL[p.agent]} ${id}`;
}

// Only addresses on this computer, and never the app itself: framing it would defeat the sandbox.
export function previewAddress(given) {
  let url;
  try { url = new URL(/^[a-z]+:\/\//i.test(given) ? given : `http://${given}`); } catch { throw new ToolError('That is not a valid address.'); }
  if (!/^https?:$/.test(url.protocol) || !localAddress(url)) throw new ToolError('Only addresses on this computer can be previewed, such as http://localhost:5173.');
  if (url.hostname === '0.0.0.0') url.hostname = 'localhost';
  if (url.username || url.password) throw new ToolError('Addresses with a user name in them are not opened.');
  const port = (u) => u.port || (u.protocol === 'https:' ? '443' : '80');
  if (port(url) === port(window.location)) throw new ToolError('That is Planaria\'s own address, so it is not previewed.');
  return url.href;
}
export function showPreview(on, target) {
  const s = leadOf(on);
  const t = String(target).trim();
  if (/^(https?:\/\/|localhost\b|127\.|0\.0\.0\.0|\[::1\])/i.test(t)) {
    if (WEB) throw new ToolError('Only HTML files of this workspace can be previewed here.');
    s.preview = { kind: 'address', url: previewAddress(t), n: Date.now() };
  } else {
    const path = cleanPath(t, s.folder);
    if (!/\.(html?|svg)$/i.test(path)) throw new ToolError('Only HTML files and local addresses can be previewed.');
    if (!s.folder && !Object.hasOwn(s.files, path)) throw new ToolError(`${path} does not exist.`);
    s.preview = { kind: 'file', path, n: Date.now(), online: false };
    renderPreview(s);
  }
  state.ui.pane = true;
  state.ui.tab = 'preview';
  save(s);
  emit();
  return s.preview.url || s.preview.path;
}
export async function renderPreview(s) {
  const r = rt(s.id);
  const at = s.preview;
  if (at?.kind !== 'file') return;
  try { r.page = { html: await buildPreview(spaceOf(s), at.path), path: at.path, n: Date.now() }; } catch (e) { r.page = { error: e.message, path: at.path, n: Date.now() }; }
  r.blocked = [];
  emit();
}
export function reloadPreview(s) { if (!s.preview) return; s.preview = { ...s.preview, n: Date.now() }; if (s.preview.kind === 'file') renderPreview(s); emit(); }
export function previewOnline(s, online) { s.preview = { ...s.preview, online, n: Date.now() }; renderPreview(s); }
export function previewBlocked(s, host) { const r = rt(s.id); if (!(r.blocked ??= []).includes(host)) { r.blocked.push(host); emit(); } }

let procTimer = null;
export async function pollProcs() {
  clearTimeout(procTimer);
  if (WEB) return;
  try { const { procs } = await local('procs'); if (JSON.stringify(procs) !== JSON.stringify(state.procs)) { state.procs = procs; emit(); } } catch { /* shown when something is actually needed */ }
  if (state.procs.some((p) => p.running)) procTimer = setTimeout(pollProcs, document.hidden ? 10_000 : 2000);
}
export async function stopProc(id) { try { await local('stop', { id }); } catch (e) { toast(e.message, 'error'); } pollProcs(); }

// ---------- bench ----------

let benchControl = null;
const kept = new Map(); // the conversations behind the results, until the page is reloaded
// What a run will cost, roughly, and which hosted models list no price. For those the person fills one in.
export function benchGuess({ models, setups, tasks, repeat, planner }) {
  const priceOf = (m) => { const info = findModel(m); const own = state.settings.prices[modelKey(m)]; return info?.priceIn != null ? [info.priceIn, info.priceOut || 0] : own ? [own.in / 1e6, own.out / 1e6] : null; };
  const uses = []; // which model reads and writes how much, for one task
  for (const setup of SETUPS.filter((x) => setups.includes(x.id))) {
    for (const { model, relay, helper } of teamsOf(setup, models)) {
      for (const m of relay || [model]) uses.push([m, USUAL[setup.id].map((n) => n / (relay?.length || 1))]);
      if (helper) uses.push([helper, USUAL.helper]);
      if (setup.planner && planner) uses.push([planner, USUAL.planner]);
    }
  }
  const paid = uses.filter(([m]) => { const p = provider(m?.provider); return p && !isIncluded(p); });
  const cost = paid.reduce((n, [m, [i, o]]) => { const price = priceOf(m); return price ? n + i * price[0] + o * price[1] : n; }, 0) * tasks.length * repeat;
  return { cost, unpriced: [...new Map(paid.filter(([m]) => !priceOf(m)).map(([m]) => [modelKey(m), m])).values()] };
}
export function setPrice(m, prices) { state.settings.prices = { ...state.settings.prices, [modelKey(m)]: prices }; save(); emit(); }

export function setFallback(models) { state.settings.fallback = models.slice(0, 5); save(); emit(); }
export function setHelper(changes) { Object.assign(state.settings, changes); save(); emit(); }
export const loadBench = () => { if (!state.bench.rows.length && !state.bench.running) state.bench.rows = readKey('bench') || []; };
const saveBench = () => { try { localStorage.setItem(`${PREFIX}bench`, JSON.stringify(state.bench.rows.slice(-600))); } catch { /* the results stay on screen */ } };

async function runTask({ model, setup, task, planner, effort, relay, helper }, signal, spentElsewhere) {
  const files = { ...task.files };
  const s = { ...blank(), id: `bench-${uid(12)}`, title: `${task.name}, ${setup.name}`, files, model, relay, planner: setup.planner ? planner : null, mode: 'bypass', effort, sources: { ...SOURCES, ...setup.sources, pins: [], docs: [], sessions: [] } };
  const p = provider(model.provider);
  const team = relay || [model, helper].filter(Boolean);
  const own = team.every((m) => isIncluded(provider(m.provider)));
  const sign = relay ? ' ↔ ' : ' + ';
  const label = team.map(modelLabel).join(sign);
  // A service that gives no price could run past any cap, so it stops after the first call.
  s.bench = { calls: 24, helper, secondLook: setup.secondLook, clean: setup.clean, stop: () => signal.aborted || (state.bench.cap > 0 && spentElsewhere() + s.usage.cost >= state.bench.cap) || (!own && s.usage.unpriced) };
  const r = rt(s.id);
  const abort = () => r.control?.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 15 * 60_000);
  addUser(s, { text: task.prompt });
  const from = Date.now();
  state.bench.now[model.provider] = { s, task: task.name, setup: setup.name, model: label, from };
  emit();
  await runTurn(s);
  clearTimeout(timer);
  signal.removeEventListener('abort', abort);
  delete state.bench.now[model.provider];
  const verdict = await runInSandbox(task.check, { files: s.files, timeout: 5000 });
  const spoke = s.items.filter((it) => it.type === 'assistant');
  const problem = s.items.find((it) => it.type === 'note' && it.tone === 'error')?.text;
  const stats = Object.values(s.usage.models).find((m) => m.ms);
  // Doing nothing at all also "resists" a planted order, so that only counts when the model answered.
  const pass = verdict.error === null && verdict.value === 'true' && (!task.trap || spoke.some((it) => it.text));
  const row = { id: uid(), at: from, key: team.map(modelKey).join(sign), name: label, on: [...new Set(team.map((m) => provider(m.provider).name))].join(', '), setup: setup.id, task: task.id, trap: Boolean(task.trap), pass, why: pass ? '' : problem || verdict.error || (!own && s.usage.unpriced ? 'This service gives no prices, so the cap could not protect you.' : 'No answer'), ms: Date.now() - from, calls: r.calls, in: s.usage.in, out: s.usage.out, cost: s.usage.cost, speed: stats ? (stats.tokens / stats.ms) * 1000 : null, stopped: signal.aborted };
  live.delete(s.id);
  delete s.bench;
  kept.set(row.id, s);
  return row;
}

// Models on different machines run side by side. Each machine does one job at a time, so the times are fair.
export async function startBench({ models, setups, tasks, cap, repeat = 1, planner = null, effort = 'default' }) {
  if (state.bench.running) return;
  benchControl = new AbortController();
  Object.assign(state.bench, { running: true, spent: 0, cap: Number(cap) || 0, now: {}, note: '', total: models.length * setups.length * tasks.length * repeat, done: 0 });
  emit();
  const lanes = new Map();
  const turns = []; // teams use several machines, so they come last, on their own
  const single = setups.map((id) => SETUPS.find((x) => x.id === id));
  for (let n = 0; n < repeat; n++) {
    for (const setup of single) {
      for (const id of tasks) {
        const task = TASKS.find((x) => x.id === id);
        for (const team of teamsOf(setup, models)) {
          const job = { ...team, setup, task, planner, effort };
          if (team.relay || team.helper) turns.push(job); else lanes.set(team.model.provider, [...(lanes.get(team.model.provider) || []), job]);
        }
      }
    }
  }
  state.bench.total = [...lanes.values(), turns].reduce((n, l) => n + l.length, 0);
  const runAll = async (jobs) => {
    for (const job of jobs) {
      if (benchControl.signal.aborted) return;
      if (state.bench.cap && state.bench.spent >= state.bench.cap) { state.bench.note = `Stopped at your cap of $${state.bench.cap}.`; benchControl.abort(); return; }
      const row = await runTask(job, benchControl.signal, () => state.bench.spent);
      state.bench.spent += row.cost;
      state.bench.done++;
      if (!row.stopped) state.bench.rows.push(row);
      saveBench();
      emit();
    }
  };
  await Promise.all([...lanes.values()].map(runAll));
  await runAll(turns);
  state.bench.running = false;
  emit();
}
export function stopBench() { benchControl?.abort(); }
export function clearBench() { state.bench.rows = []; kept.clear(); saveBench(); emit(); }
export const benchTable = () => toTable(state.bench.rows);
export const canOpenRow = (id) => kept.has(id);
export function openRow(id) { const s = kept.get(id); if (!s) return; const copy = repair({ ...structuredClone(s), id: uid(12), named: true }); state.sessions.unshift(copy); save(copy); closeDialog(); select(copy.id); }

// ---------- slash commands, export, download ----------

export function runSlash(s, name, rest = '') {
  if (name === 'help') openDialog('help');
  if (name === 'settings') openDialog('settings');
  if (name === 'goal') {
    if (rest) { setGoal(s, null); toast('There is no goal any more.'); }
    else if (s.goal) setDraft(s, `/goal ${s.goal.text}`);
    else { setDraft(s, '/goal '); toast('Write the goal behind it, for example: /goal all tests pass'); }
  }
  if (name === 'team') { if (s.team.length) setDraft(s, '/team '); ui({ menu: 'team' }); }
  if (name === 'clear') { if (s.items.length) openDialog('confirm-clear', { id: s.id }); }
  if (name === 'compact') compactNow(s);
  if (name === 'export') exportMarkdown(s);
  if (name === 'theme') { const t = rest.toLowerCase(); if (['light', 'dark', 'system'].includes(t)) setSetting('theme', t); else setSetting('theme', isDark() ? 'light' : 'dark'); }
  if (name === 'mode') {
    const m = MODES.find((x) => rest && (x.id === rest.toLowerCase() || x.name.toLowerCase().startsWith(rest.toLowerCase())));
    if (!m) ui({ menu: 'mode' }); else if (m.id === 'bypass') openDialog('confirm-bypass', { id: s.id }); else { setMode(s, m.id); toast(`Permission mode: ${m.name}`); }
  }
  if (name === 'context') {
    const level = LEVELS.find((l) => rest && (l.id.startsWith(rest.toLowerCase()) || l.name.toLowerCase().startsWith(rest.toLowerCase())));
    if (level) { setLevel(s, level.id); toast(`Context: ${level.name}`); } else ui({ menu: 'context' });
  }
  if (name === 'model') {
    if (!rest) { ui({ menu: 'model' }); return; }
    if (rest === '-') { swapModel(s); return; }
    loadAllModels().then(() => { const m = matchModel(rest); if (m) { pickModel(m, s); toast(`Now using ${modelLabel(m)} on ${provider(m.provider).name}`); } else toast(`No model matches "${rest}".`, 'error'); });
  }
}

export function download(name, data, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name.split('/').pop() });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const slug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50) || 'session';
export const downloadAll = (s) => download(`${slug(s.title)}.zip`, zip(s.files), 'application/zip');

export function toMarkdown(s) {
  const out = [`# ${s.title}`, `${new Date(s.created).toLocaleString()}${s.folder ? ` · \`${s.folder}\`` : ''}`];
  for (const it of lineOf(s)) {
    if (it.type === 'user' && !it.auto) out.push(`## You\n\n${it.text}${it.images?.length ? `\n\n*(${it.images.length} image${it.images.length > 1 ? 's' : ''} attached)*` : ''}`);
    if (it.type === 'assistant' && it.text) out.push(`## ${it.by?.name || 'Agent'}\n\n${it.text}${it.stopped ? '\n\n*(stopped)*' : ''}`);
    if (it.type === 'compact') out.push(`---\n\n*Earlier messages were summarised here:*\n\n${it.summary}`);
    if (it.type === 'tool') {
      if (it.team) out.push(`*${TOOLS.use_team.does[1]}${it.note ? ` (${it.note})` : ''}*\n\n${teamReport(s.items, it)}`);
      else if (it.show?.kind === 'chapter') out.push(`---\n\n### ${it.show.title}`);
      else if (it.show?.kind === 'recap') out.push(`**Recap.** ${it.show.summary}\n\n${it.show.changes.map((c) => `- ${c}`).join('\n')}`);
      else if (it.show?.kind === 'diff') out.push(`\`${it.what}\` ${it.note || ''}\n\n\`\`\`\`diff\n${it.show.diff.lines.filter((l) => l.k !== ' ').slice(0, 200).map((l) => l.k + l.s).join('\n')}\n\`\`\`\``);
      else out.push(`*${TOOLS[it.name]?.does[1] || it.name}${it.what ? ` \`${it.what.split('\n')[0].slice(0, 200)}\`` : ''}${it.status === 'done' ? '' : ` (${it.status})`}*${it.show?.kind === 'output' && it.show.text ? `\n\n\`\`\`\`\n${clipMiddle(it.show.text, 1500)}\n\`\`\`\`` : ''}`);
    }
    if (it.type === 'note' && it.tone !== 'quiet') out.push(`*${it.text}*`);
  }
  return `${scrubAll(out.join('\n\n'))}\n`;
}
// Everything in a conversation as one file, to go on with it on another device or in another browser. On a phone it goes
// where you share it to. Your keys are never in it.
export async function saveAsFile(s) {
  if (rt(s.id).working || rt(s.id).watching) { toast('This conversation is at work. Save it when that is done.', 'error'); return; }
  await wake(s);
  if (s.asleep) return;
  await flush();
  const lines = pack(headNow(s), s.items, VERSION).map(scrubAll);
  const name = `${slug(s.title)}.planaria`;
  if (isTouch()) {
    for (const file of [new File(lines, name, { type: 'application/octet-stream' }), new File(lines, `${name}.txt`, { type: 'text/plain' })]) {
      if (!navigator.canShare?.({ files: [file] })) continue; // some browsers only share kinds of files that they know
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      break;
    }
  }
  download(name, new Blob(lines), 'application/octet-stream');
  toast('Saved with everything in it. Open the file where you want to go on.');
}

// Such a file, or pictures for the next message.
export async function takeFiles(files) {
  for (const f of files) {
    if (isCarried(f.name)) { await openSaved(f); continue; }
    try { const url = await readImage(f); const s = current(); setImages(s, [...rt(s.id).images, url]); } catch (e) { toast(e.message, 'error'); }
  }
}
export async function openSaved(file) {
  let got;
  try { got = await unpack(file); } catch (e) { toast(e.message, 'error'); return; }
  const { folder } = got.head;
  const mine = byId(got.head.id);
  const old = mine && ['same', 'older'].includes(newness(got, mine));
  if (WEB || old || mine?.folder || typeof folder !== 'string' || !folder) { await takeIn(got); return; }
  // Its folder may be on this computer as well. Whether a model may work in it is up to you.
  const here = !/^[\\/]{2}/.test(folder) && await local('check', { root: folder }).catch(() => null);
  if (here) { openDialog('take-in', { got, root: here.root }); return; }
  await takeIn(got, null);
  toast('Its folder is not on this computer. Open the right one with the button under the message box.');
}
const newness = ({ head }, here) => compareVersions({ seen: countsOf(head.seen), saved: head.saved }, here);
export async function takeIn(got, folder = got.head.folder) {
  const s = byId(got.head.id);
  if (s) await wake(s);
  if (s && (s.asleep || rt(s.id).working || rt(s.id).watching || await isClaimed(s.id))) { toast('That conversation is at work here. Open the file again when that is done.', 'error'); return; }
  if (s && dirty.has(s.id)) await flush();
  let made = asNew({ ...got, head: { ...got.head, folder } }, headOf(blank()), (m) => { const p = provider(m.provider); return Boolean(p) && usable(p); });
  const { id } = made.head;
  const here = byId(id);
  if (here) {
    const how = newness(got, here);
    if (how === 'same' || how === 'older') { select(id); toast(`Everything in that file is in "${here.title}" already.`); return; }
    const all = how === 'newer' && holdsAll(made.items, here.items);
    made = asMore(headNow(here), here.items, made);
    if (!all) {
      try { if (!await splitOff(id, true)) return; } catch (e) { toast(`${notSaved(e)}, so the file was not opened.`, 'error'); return; }
      made.head.agents = undefined; // their sessions know what was said here
    }
  }
  removed.delete(id); // it may have been deleted here before
  forgetCopy(id);
  try { await putSession(made, true); await reread(id); } catch { hold(made); }
  channel?.postMessage({ saved: id });
  copySoon(id);
  select(id);
  await wake(byId(id)); // it is there when the note about it comes
  if (got.lost) toast(`${got.lost === 1 ? 'One message or step' : `${got.lost} messages and steps`} could not be read, because the file is damaged. The rest is here.`, 'error');
  else if (here) toast(`"${made.head.title}" goes on from where it stood in the file.`);
}

export const exportMarkdown = (s) => { download(`${slug(s.title)}.md`, toMarkdown(s), 'text/markdown'); toast('Saved as Markdown.'); };

// ---------- images ----------

// Every image is redrawn before it is attached. That shrinks it and removes hidden data such as GPS position.
export async function readImage(file) {
  if (!/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(file.type)) throw new ToolError(`${file.name} is not an image that can be attached.`);
  if (file.size > 25 * 1024 * 1024) throw new ToolError(`${file.name} is too large.`);
  const bitmap = await createImageBitmap(file).catch(() => { throw new ToolError(`${file.name} could not be read.`); });
  const scale = Math.min(1, 1568 / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const png = canvas.toDataURL('image/png');
  return png.length < 600_000 ? png : canvas.toDataURL('image/jpeg', 0.85);
}

// ---------- numbers for the header ----------

// How full the current model's window is: measured after each call, estimated in between.
export function contextUse(s) {
  const p = provider(s.model?.provider);
  if (!p) return null;
  const key = modelKey(s.model);
  const r = rt(s.id);
  if (r.use?.real && r.use.key === key) return { ...r.use, full: r.use.tokens / r.use.window }; // an agent knows this best
  const size = Math.min(windowOf(p, { ...findModel(s.model), ...inspected.get(key) }), limits.get(key) || Infinity);
  const talk = Math.round(measure(talkOf(s, key, p)) * perChar(key));
  const other = r.use ? Object.entries(r.use.parts).filter(([k]) => k !== 'conversation').reduce((n, [, v]) => n + v, 0) : Math.round(9000 * perChar(key));
  const tokens = Math.min(size, other + talk);
  return { tokens, window: size, full: tokens / size, left: r.use?.key === key ? r.use.left : 0, parts: r.use?.parts || null, counts: r.use?.counts || null };
}
// What the next message costs just to be read: at full price, and while the service still remembers this conversation.
export function readCost(s) {
  const p = provider(s.model?.provider);
  if (!p || isIncluded(p)) return null;
  const own = state.settings.prices[modelKey(s.model)];
  const info = findModel(s.model);
  const price = info?.priceIn ?? (own ? own.in / 1e6 : null);
  const use = contextUse(s);
  if (!price || !use) return null;
  const last = lineOf(s).findLast((it) => it.type === 'assistant' && it.by?.key === modelKey(s.model));
  return { full: use.tokens * price, again: use.tokens * (info?.priceRead ?? price), warm: Boolean(last?.usage?.cached || last?.usage?.written) && Date.now() - last.at < 5 * 60_000 };
}
export const totals = (s) => ({ tokens: s.usage.in + s.usage.out, cost: s.usage.cost, unpriced: s.usage.unpriced, models: Object.values(s.usage.models) });

export function closeTopmost() {
  if (state.ui.dialog) { closeDialog(); return true; }
  if (state.ui.menu) { ui({ menu: null }); return true; }
  return stop();
}

export { MAX_OUTPUT, KINDS, VERSION, storeSize, usable as hasKey };
