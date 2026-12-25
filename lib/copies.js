// The page's side of the copies on disk (lib/server/copies.js). The browser's own store is what the app works with. This
// is for the day when the browser has cleared it, or when you open the app in another one.
import { headOf, stampsOf } from './store.js';

const PART = 3_000_000; // characters in one request, which may take three bytes each
let ask = null; // how to reach the local server, once it said that it keeps copies
const disk = new Map(); // session → when its copy was saved
const there = new Map(); // session → what its copy holds, as stamps
const same = new Set(); // sessions whose copy was as new as the browser's at the start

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

// At the start: which sessions are newer on disk, or only there? Which ones were deleted in another browser? And which
// ones does the disk still miss?
export async function compare(local, sessions) {
  const { list = [], off } = await inLine(() => local('copies', { what: 'list' }));
  if (off) return { toRead: [], gone: [], toCopy: [] };
  ask = local;
  forgetAll();
  const here = new Map(sessions.map((s) => [s.id, s.saved || 0]));
  const newer = list.filter((x) => !here.has(x.id) || here.get(x.id) < x.saved);
  for (const x of list) if (!x.gone) disk.set(x.id, x.saved);
  for (const [id, saved] of here) if (saved && disk.get(id) === saved) same.add(id);
  return { toRead: newer.filter((x) => !x.gone).map((x) => x.id), gone: newer.filter((x) => x.gone && here.has(x.id)).map((x) => x.id), toCopy: [...here].filter(([id, saved]) => (disk.get(id) ?? -1) < saved).map(([id]) => id) };
}
export const readCopy = (id) => ask('copies', { what: 'read', id });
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
  if (!ask) return;
  const mine = round(s.id);
  const send = (more) => inLine(() => (ask && round(s.id) === mine ? ask('copies', { what: 'save', id: s.id, ...more }) : null));
  if (s.asleep) { if (same.has(s.id)) await send({ head: headOf(s), items: [] }); return; }
  const had = there.get(s.id);
  const now = stampsOf(s);
  const head = headOf(s);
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
  disk.set(s.id, s.saved);
}
