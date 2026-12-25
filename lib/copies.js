// The page's side of the copies on disk (lib/server/copies.js). The browser's own store is what the app works with. This
// is for the day when the browser has cleared it, and for going on in another one, or in the desktop app.
import { headOf, stampsOf } from './store.js';
import { compareVersions } from './versions.js';

const PART = 3_000_000; // characters in one request, which may take three bytes each
let ask = null; // how to reach the local server, once it said that it keeps copies
const disk = new Map(); // session → when its copy was saved
const there = new Map(); // session → what its copy holds, as stamps
const same = new Set(); // sessions whose copy is the version that the browser has

// One request after the other. A save that is still on its way must not bring back what is deleted meanwhile, so a
// deletion waits for it, and what was left to save is given up.
let line = Promise.resolve();
const inLine = (job) => { const next = line.then(job); line = next.catch(() => {}); return next; };
let wipes = 0;
const drops = new Map(); // session → how often its copy was deleted
const round = (id) => `${wipes} ${drops.get(id) || 0}`;

export const keepsCopies = () => Boolean(ask);
export const hasCopy = (id) => disk.has(id);
export const isSame = (id) => same.has(id);
const forgetAll = () => [disk, there, same].forEach((x) => x.clear());
export function stopCopies() { ask = null; forgetAll(); }
export function forgetCopy(id) { there.delete(id); same.delete(id); } // the next one is written as a whole

// At the start, and whenever you come back to this window: which sessions are newer on disk, or only there? Which ones
// went on both here and there? Which ones were deleted in another browser? And which ones does the disk still miss?
export async function compare(local, sessions) {
  const { list = [], off } = await inLine(() => local('copies', { what: 'list' }));
  const plan = { toRead: [], apart: [], gone: [], toCopy: [] };
  if (off) return plan;
  ask = local;
  const before = new Map(disk);
  disk.clear();
  same.clear();
  const missing = new Map(sessions.map((s) => [s.id, s]));
  for (const x of list) {
    const s = missing.get(x.id);
    if (x.gone) { if (s && (s.saved || 0) < x.saved) { missing.delete(x.id); plan.gone.push(x.id); } continue; }
    missing.delete(x.id);
    disk.set(x.id, x.saved);
    const how = s ? compareVersions(x, s) : 'newer';
    if (how === 'same') same.add(x.id); else plan[{ newer: 'toRead', older: 'toCopy', apart: 'apart' }[how]].push(x.id);
  }
  plan.toCopy.push(...missing.keys());
  for (const id of there.keys()) if (!disk.has(id) || disk.get(id) !== before.get(id)) there.delete(id);
  return plan;
}
export const readCopy = (id) => ask('copies', { what: 'read', id });
// Whether the copy has something that this version lacks. No answer within a moment counts as no.
export async function copyWentOn(s) {
  if (!ask) return false;
  const late = new Promise((resolve) => { setTimeout(resolve, 1500, {}); });
  const { list = [] } = await Promise.race([ask('copies', { what: 'list', id: s.id }), late]).catch(() => ({}));
  return list.some((x) => !x.gone && x.seen && ['newer', 'apart'].includes(compareVersions({ seen: x.seen }, { seen: s.seen })));
}
export function dropCopy(id) {
  const how = ask;
  drops.set(id, (drops.get(id) || 0) + 1);
  [disk, there, same].forEach((x) => x.delete(id));
  return how ? inLine(() => how('copies', { what: 'drop', id })) : Promise.reject(new Error('The copies cannot be reached now.'));
}
export function wipeCopies(local) {
  wipes++;
  forgetAll();
  return inLine(() => local('copies', { what: 'wipe' }));
}

// Called when a session was read from the browser's store, before anything can change in it.
export function wasRead(s) { if (same.has(s.id)) there.set(s.id, stampsOf(s)); }

export async function copy(s) {
  try { await sendCopy(s); } catch (e) {
    if (e.code !== 'again') throw e;
    forgetCopy(s.id); // somebody else has written the list anew meanwhile, so all of it goes there once more
    if (s.asleep) throw e;
    await sendCopy(s);
  }
}
async function sendCopy(s) {
  if (!ask) return;
  const mine = round(s.id);
  const head = headOf(s);
  const { seen, saved } = head;
  const send = (more) => inLine(() => (ask && round(s.id) === mine ? ask('copies', { what: 'save', id: s.id, seen, saved, ...more }) : null));
  if (s.asleep) { if (same.has(s.id) && await send({ head, items: [] })) disk.set(s.id, saved); return; }
  const had = there.get(s.id);
  const now = stampsOf(s);
  let left = s.items.filter((it) => had?.get(it.id) !== now.get(it.id));
  let fresh = !had;
  do {
    let size = 0;
    const cut = left.findIndex((it) => { size += JSON.stringify(it).length; return size > PART; });
    const part = cut < 1 ? left.slice(0, cut === 0 ? 1 : undefined) : left.slice(0, cut);
    left = left.slice(part.length);
    if (!await send({ items: part, fresh, ...(!left.length && { head }) }) || round(s.id) !== mine) return;
    fresh = false;
  } while (left.length);
  there.set(s.id, now);
  same.add(s.id);
  disk.set(s.id, saved);
}
