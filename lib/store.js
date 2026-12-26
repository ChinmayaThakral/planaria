// Conversations are kept in the browser's large store (IndexedDB), one record for each message and step. A save writes
// only what is new, so a project of many weeks stays there word for word. Nothing is ever shortened to make room.
// Settings and keys are small and stay in localStorage.
import { isClaimed } from './claims.js';
import { compareVersions, otherName } from './versions.js';

const NAME = 'planaria';
const LATE = 'planaria:late:';
const DRAFT = 'planaria:draft:';
const PLACE = 'planaria:place';
const uid = () => crypto.randomUUID().slice(0, 13);
const ME = uid(); // this window

let opening = null;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('sessions', { keyPath: 'id' }); req.result.createObjectStore('items'); };
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; req.result.onclose = () => { opening = null; }; resolve(req.result); };
    req.onerror = () => { opening = null; reject(req.error); };
  });
  return opening;
}
// A browser may cut the connection to the store at any time. Phones do it to pages in the background. Whatever was going on
// then is done once more over a new one, because the old one stays dead until the page is loaded again.
const CUT = ['InvalidStateError', 'UnknownError', 'AbortError'];
async function withStore(job) {
  const mine = open();
  try { return await job(await mine); } catch (e) {
    if (!CUT.includes(e?.name)) throw e;
    if (opening === mine) opening = null;
    return job(await open());
  }
}
// All of it or nothing: what goes wrong in the middle takes back what was done before it.
async function whole(db, job) {
  const tx = db.transaction(['sessions', 'items'], 'readwrite');
  try { return await job(tx.objectStore('sessions'), tx.objectStore('items'), tx); } catch (e) {
    try { tx.abort(); } catch { /* it is over already */ }
    throw e;
  }
}
const answer = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
const finished = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error || new DOMException('The browser did not save this.', 'AbortError')); });
const allOf = (id) => IDBKeyRange.bound([id], [id, []]);

// Whether a record has to be written again. Looking at sizes and counters is enough, and quick for thousands of them.
const stamp = (it) => [it.rev, it.status, it.type, it.text?.length, it.thinking?.length, it.output?.length, it.calls?.length, it.undo?.length, it.changed?.length, it.gone, it.live, Boolean(it.ask), Boolean(it.own)].join();

// What stays of a deleted session for a day is its id. Another window may be just about to save it, and would bring it back.
const DAY = 24 * 60 * 60_000;
const goneNow = (id) => ({ id, gone: true, saved: Date.now() });

// For each session: what was handed to the browser, and what it has confirmed. After a save that failed, nothing counts as
// handed over, so the next one writes all of it.
const known = new Map();
export const stampsOf = (s) => new Map(s.items.map((it) => [it.id, stamp(it)]));
export const headOf = ({ items, order, asleep, draft, ...head }) => ({ ...head, order: asleep ? order : items.map((it) => it.id) });

// The version that this window last read or wrote of each session. If the store holds another one, a second window has
// saved it since, and nothing of that may be written over.
const bases = new Map();
const CONTENT = ['items', 'order', 'asleep', 'files', 'originals', 'saved', 'seen', 'draft'];
export const aboutIt = (s) => Object.fromEntries(Object.entries(s).filter(([k]) => !CONTENT.includes(k))); // its title, its model and so on
const factsOf = (s) => Object.fromEntries(Object.entries(aboutIt(s)).map(([k, v]) => [k, JSON.stringify(v)]));
const NONE = { facts: {}, files: {}, stamps: null, own: new Set() }; // this window has never seen it in the store
function remember(s, own = []) {
  const base = { seen: s.seen, facts: factsOf(s), files: { ...s.files }, stamps: s.asleep ? null : stampsOf(s), own: new Set([...own, s.saved].slice(-30)) };
  bases.set(s.id, base);
  return base;
}
const sameWords = (a, b) => compareVersions({ seen: a.seen }, { seen: b.seen }) === 'same';
const sameList = (a, b) => a.length === b.length && a.every(([k, v], i) => k === b[i][0] && v === b[i][1]);
const pick = (from, names) => Object.fromEntries(names.map((k) => [k, from[k]]));
const changedHere = (s, now, base) => Boolean(now) && !(base?.stamps && sameList([...base.stamps], [...now]) && sameList(Object.entries(base.files), Object.entries(s.files || {})));
// Takes note that this window has a session in memory now the way the store has it.
export function took(s) {
  const now = s.asleep ? null : stampsOf(s);
  if (now) known.set(s.id, { sent: now, sure: now }); else known.delete(s.id);
  remember(s);
}
// Tidying up what a closed window has left half done is no change of its own.
export function tidied(s) { const base = bases.get(s.id); if (base) base.stamps = stampsOf(s); }

// This browser, or the app, among all the places that keep a conversation. It counts what was changed here. Words that could
// not be saved are only in this window, while others may go on from the older version. So until they are saved, this window
// is a place of its own.
let place = null;
const alone = new Set();
function counted(s) {
  place ??= localStorage.getItem(PLACE);
  if (!place) { place = uid(); try { localStorage.setItem(PLACE, place); } catch { /* then it is a new place next time */ } }
  const here = alone.has(s.id) ? ME : place;
  return { ...s.seen, [here]: (s.seen?.[here] || 0) + 1 };
}
// Whether this window has words that the store has not confirmed. They may be nowhere else.
export function unsaved(s) {
  if (s.asleep || (!s.items.length && !Object.keys(s.files || {}).length)) return false;
  const was = known.get(s.id);
  return !was || was.sent !== was.sure || changedHere(s, stampsOf(s), bases.get(s.id));
}

// Tells what else has to be done: 'facts' when the session has taken over a new title or the like from another window,
// 'read' when its messages have to be read again. When both windows have changed what was said, it saves nothing and
// throws `apart`.
export const writeSession = (s) => withStore((db) => whole(db, (heads, records, tx) => writeTo(s, heads, records, tx)));
async function writeTo(s, heads, records, tx) {
  const there = await answer(heads.get(s.id));
  if (there?.gone) throw Object.assign(new Error('This conversation was deleted in another window.'), { code: 'gone' });
  // Nothing waits from here to the commit. So this is one moment of the session, and no other window can come between.
  const base = bases.get(s.id) || NONE;
  const was = known.get(s.id);
  const { seen } = s;
  const now = s.asleep ? null : stampsOf(s);
  const mine = changedHere(s, now, base);
  const saved = Math.max(Date.now(), (there?.saved || 0) + 1); // tells the newer of two versions
  let news = '';
  if (there && !base.own.has(there.saved)) {
    const theirs = !sameWords(there, base);
    if (theirs && mine) throw Object.assign(new Error('This conversation went on in another window.'), { code: 'apart' });
    const [other, own] = [factsOf(there), factsOf(s)];
    const changed = (list) => Object.keys({ ...base.facts, ...list }).filter((k) => list[k] !== base.facts[k]);
    const here = changed(own);
    if (theirs) {
      heads.put({ ...there, ...pick(s, here), saved });
      await finished(tx);
      if (now) known.set(s.id, { sent: now, sure: now }); // all that was said here is in there too
      return 'read';
    }
    const taken = changed(other).filter((k) => k in there && !here.includes(k));
    Object.assign(s, pick(there, taken));
    if (taken.length) news = 'facts';
  }
  const [had, sure] = [was?.sent, was?.sure || new Map()];
  let [sent, next] = [had, null];
  try {
    s.saved = saved;
    if (mine) s.seen = counted(s);
    if (now && (mine || !had)) {
      if (!had) records.delete(allOf(s.id));
      for (const it of s.items) if (had?.get(it.id) !== now.get(it.id)) records.put(it, [s.id, it.id]);
      for (const id of had?.keys() || []) if (!now.has(id)) records.delete([s.id, id]);
      sent = now;
      known.set(s.id, { sent, sure });
    }
    heads.put(headOf(s));
    next = remember(s, base.own);
    tx.commit?.();
    await finished(tx);
  } catch (e) { // it still counts as new here. Perhaps only the answer was cut off, so this version may be in the store
    known.set(s.id, { sent: null, sure });
    if (next && bases.get(s.id) === next) bases.set(s.id, { ...base, own: next.own });
    if (mine) { s.seen = seen; alone.add(s.id); }
    throw e;
  }
  alone.delete(s.id);
  const got = known.get(s.id);
  if (sent && got) got.sure = sent;
  localStorage.removeItem(`${LATE}${s.id}:${ME}`);
  return news;
}

// The facts as they are now, also when the last change is not in the store yet.
export const headNow = (s) => (changedHere(s, s.asleep ? null : stampsOf(s), bases.get(s.id)) ? { ...headOf(s), saved: Math.max(Date.now(), (s.saved || 0) + 1), seen: counted(s) } : headOf(s));

// A page that is being closed cannot wait for the large store. What that has not confirmed yet is left in the small one,
// which is written at once, and is put in its place at the next start.
export function writeLate(s) {
  if (s.asleep) return;
  const was = known.get(s.id);
  const now = stampsOf(s);
  const base = bases.get(s.id);
  if (!changedHere(s, now, base) && was && was.sent === was.sure) return;
  const items = s.items.filter((it) => was?.sure.get(it.id) !== now.get(it.id));
  if (!items.length && !was?.sure.size) return; // nothing was ever said in it
  const head = { ...headNow(s), saved: Math.max(Date.now(), (s.saved || 0) + 1) };
  base?.own.add(head.saved); // the page may stay open after all, and find it in the store
  try { localStorage.setItem(`${LATE}${s.id}:${ME}`, JSON.stringify({ head, items })); } catch { /* too large, so only the large store has a chance */ }
}
// Also done when another window has closed in the middle of its work, and before this one goes on. If the conversation went
// on in both, what was left behind gets a name of its own. Tells which conversations are not the way they were.
export const bringIn = () => withStore(async (db) => {
  const changed = [];
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(LATE) && !k.endsWith(ME))) {
    if (await isClaimed(key.slice(LATE.length).split(':')[0])) continue; // that window is still there, and saves it itself
    try {
      const { head, items } = JSON.parse(localStorage.getItem(key));
      await whole(db, async (heads, records, tx) => {
        const was = await answer(heads.get(head.id));
        const how = !was ? 'newer' : was.gone ? 'older' : compareVersions(head, was);
        if (how !== 'older') {
          const all = new Map((await answer(records.getAll(allOf(head.id)))).map((it) => [it.id, it]));
          for (const it of items) all.set(it.id, it);
          const order = head.order.filter((id) => all.has(id));
          const apart = how === 'apart' && { id: crypto.randomUUID().replaceAll('-', ''), title: otherName(head.title, (await answer(heads.getAll())).map((s) => s.title)), named: true, agents: undefined, seen: undefined };
          const s = { ...head, ...apart, order };
          for (const id of apart ? order : items.map((it) => it.id)) records.put(all.get(id), [s.id, id]);
          heads.put(s);
          changed.push(s.id);
        }
        await finished(tx);
      });
    } catch (e) {
      if (CUT.includes(e?.name)) throw e;
      if (e?.name === 'QuotaExceededError') continue; // it stays until there is room
    }
    localStorage.removeItem(key); // a broken note is no reason not to start
  }
  return changed;
});

// What you are typing, kept with every letter. It has a place of its own, because another window may be in the middle of
// the same conversation.
let closed = false; // another window deletes everything, so nothing may be left behind
export const stopWriting = () => { closed = true; };
export const draftOf = (id) => localStorage.getItem(DRAFT + id);
export function keepDraft(id, text) {
  if (closed) return;
  try { if (text) localStorage.setItem(DRAFT + id, text); else localStorage.removeItem(DRAFT + id); } catch { localStorage.removeItem(DRAFT + id); } // far too long for the small store, so only the page has it
}

// Every session without its messages, which are read when it is opened.
export async function readSessions() {
  await bringIn().catch(() => {});
  return withStore(allHeads);
}
async function allHeads(db) {
  const heads = await answer(db.transaction('sessions').objectStore('sessions').getAll());
  const old = heads.filter((s) => s?.gone && s.saved < Date.now() - DAY);
  if (old.length) { const store = db.transaction('sessions', 'readwrite').objectStore('sessions'); for (const s of old) store.delete(s.id); }
  return heads.filter((s) => s?.id && Array.isArray(s.order)).map((s) => ({ ...s, items: [], asleep: true }));
}
const headIn = (id) => withStore((db) => answer(db.transaction('sessions').objectStore('sessions').get(id)));
export async function readHead(id) {
  const head = await headIn(id);
  return head && !head.gone ? { ...head, items: [], asleep: true } : null;
}
export const readSession = (id) => withStore(async (db) => {
  const tx = db.transaction(['sessions', 'items']);
  const [head, list] = await Promise.all([answer(tx.objectStore('sessions').get(id)), answer(tx.objectStore('items').getAll(allOf(id)))]);
  if (!head || head.gone) return null;
  const by = new Map(list.map((it) => [it.id, it]));
  const { order, ...s } = head;
  return { ...s, items: order.map((one) => by.get(one)).filter(Boolean) };
});
// Whether another window has added something to it since this one read it.
export async function wentOn(id) {
  const base = bases.get(id);
  const there = base && await headIn(id);
  return Boolean(there) && !base.own.has(there.saved) && !sameWords(there, base);
}
// A session that comes from somewhere else, as a whole. It only takes the place of one that it holds completely, unless
// that one has been kept under another name (`over`).
export const putSession = ({ head, items }, over = false) => withStore((db) => whole(db, async (heads, records, tx) => {
  const was = await answer(heads.get(head.id));
  if (was && !over && compareVersions(head, was) !== 'newer') return false;
  records.delete(allOf(head.id));
  for (const it of items) records.put(it, [head.id, it.id]);
  heads.put(head);
  await finished(tx);
  return true;
}));
const dropNotes = (id = '') => { for (const k of Object.keys(localStorage)) if (k.startsWith(LATE + id) || k.startsWith(DRAFT + id)) localStorage.removeItem(k); };
export async function dropSession(id) {
  known.delete(id);
  bases.delete(id);
  dropNotes(id);
  const drop = (keep) => withStore((db) => { const tx = db.transaction(['sessions', 'items'], 'readwrite'); if (keep) tx.objectStore('sessions').put(goneNow(id)); else tx.objectStore('sessions').delete(id); tx.objectStore('items').delete(allOf(id)); return finished(tx); });
  await drop(true).catch(() => drop(false)); // without any room, not even the id can be written
}
export async function wipe() {
  known.clear();
  bases.clear();
  dropNotes();
  await withStore(async (db) => {
    const tx = db.transaction(['sessions', 'items'], 'readwrite');
    const heads = tx.objectStore('sessions');
    tx.objectStore('items').clear();
    for (const id of await answer(heads.getAllKeys())) heads.put(goneNow(id));
    await finished(tx);
  });
}

// How much this browser keeps for the app, and how much it would.
export async function storeSize() {
  try { const { usage, quota } = await navigator.storage.estimate(); return { used: usage, room: quota }; } catch { return null; }
}
// Browsers may clear what a page keeps when the disk gets full. This asks for an exception.
let asked = false;
export function askToKeep() {
  if (asked) return;
  asked = true;
  navigator.storage?.persist?.().catch(() => {});
}
