// Conversations are kept in the browser's large store (IndexedDB), one record for each message and step. A save writes
// only what is new, so a project of many weeks stays there word for word. Nothing is ever shortened to make room.
// Settings and keys are small and stay in localStorage.
const NAME = 'planaria';
const LATE = 'planaria:late:';

let opening = null;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('sessions', { keyPath: 'id' }); req.result.createObjectStore('items'); };
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; resolve(req.result); };
    req.onerror = () => { opening = null; reject(req.error); };
  });
  return opening;
}
const answer = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
const finished = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error || new Error('The browser did not save this.')); });
const allOf = (id) => IDBKeyRange.bound([id], [id, []]);

// Whether a record has to be written again. Looking at sizes and counters is enough, and quick for thousands of them.
const stamp = (it) => [it.rev, it.status, it.type, it.text?.length, it.thinking?.length, it.output?.length, it.calls?.length, it.undo?.length, it.changed?.length, it.gone, it.live, Boolean(it.ask), Boolean(it.own)].join();

// For each session: what was handed to the browser, and what it has confirmed.
const known = new Map();
export const stampsOf = (s) => new Map(s.items.map((it) => [it.id, stamp(it)]));
export const headOf = ({ items, order, asleep, ...head }) => ({ ...head, order: asleep ? order : items.map((it) => it.id) });

export async function writeSession(s) {
  const db = await open();
  const tx = db.transaction(['sessions', 'items'], 'readwrite');
  const records = tx.objectStore('items');
  s.saved = Date.now(); // tells the newer of two versions
  const head = headOf(s);
  const was = known.get(s.id);
  let now = null;
  if (!s.asleep) {
    now = stampsOf(s);
    if (!was) records.delete(allOf(s.id));
    for (const it of s.items) if (was?.sent.get(it.id) !== now.get(it.id)) records.put(it, [s.id, it.id]);
    for (const id of was?.sent.keys() || []) if (!now.has(id)) records.delete([s.id, id]);
    known.set(s.id, { sent: now, sure: was?.sure || new Map() });
  }
  tx.objectStore('sessions').put(head);
  tx.commit?.();
  try { await finished(tx); } catch (e) { known.delete(s.id); throw e; } // the next save writes all of it again
  const got = known.get(s.id);
  if (now && got) got.sure = now;
  localStorage.removeItem(LATE + s.id);
}

// A page that is being closed cannot wait for the large store. What that has not confirmed yet is left in the small one,
// which is written at once, and is put in its place at the next start.
export function writeLate(s) {
  if (s.asleep) return;
  const sure = known.get(s.id)?.sure || new Map();
  const now = stampsOf(s);
  const items = s.items.filter((it) => sure.get(it.id) !== now.get(it.id));
  if (!items.length && sure.size === now.size) return;
  s.saved = Date.now();
  try { localStorage.setItem(LATE + s.id, JSON.stringify({ head: headOf(s), items })); } catch { /* too large, so only the large store has a chance */ }
}
async function bringIn(db) {
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(LATE))) {
    try {
      const { head, items } = JSON.parse(localStorage.getItem(key));
      const tx = db.transaction(['sessions', 'items'], 'readwrite');
      const was = await answer(tx.objectStore('sessions').get(head.id));
      if (!was || was.saved <= head.saved) {
        const there = new Set((await answer(tx.objectStore('items').getAllKeys(allOf(head.id)))).map(([, id]) => id));
        for (const it of items) { tx.objectStore('items').put(it, [head.id, it.id]); there.add(it.id); }
        tx.objectStore('sessions').put({ ...head, order: head.order.filter((id) => there.has(id)) });
      }
      await finished(tx);
    } catch { /* a broken note is no reason not to start */ }
    localStorage.removeItem(key);
  }
}

// Every session without its messages, which are read when it is opened.
export async function readSessions() {
  const db = await open();
  await bringIn(db);
  return (await answer(db.transaction('sessions').objectStore('sessions').getAll())).filter((s) => s?.id && Array.isArray(s.order)).map((s) => ({ ...s, items: [], asleep: true }));
}
export async function readSession(id) {
  const tx = (await open()).transaction(['sessions', 'items']);
  const [head, list] = await Promise.all([answer(tx.objectStore('sessions').get(id)), answer(tx.objectStore('items').getAll(allOf(id)))]);
  if (!head) return null;
  const by = new Map(list.map((it) => [it.id, it]));
  const items = head.order.map((one) => by.get(one)).filter(Boolean);
  const { order, ...s } = head;
  const whole = { ...s, items };
  known.set(id, { sent: stampsOf(whole), sure: stampsOf(whole) });
  return whole;
}
// A session that comes from somewhere else, as a whole.
export async function putSession({ head, items }) {
  const tx = (await open()).transaction(['sessions', 'items'], 'readwrite');
  tx.objectStore('items').delete(allOf(head.id));
  for (const it of items) tx.objectStore('items').put(it, [head.id, it.id]);
  tx.objectStore('sessions').put(head);
  await finished(tx);
}
export async function dropSession(id) {
  known.delete(id);
  localStorage.removeItem(LATE + id);
  const tx = (await open()).transaction(['sessions', 'items'], 'readwrite');
  tx.objectStore('sessions').delete(id);
  tx.objectStore('items').delete(allOf(id));
  await finished(tx);
}
export async function wipe() {
  known.clear();
  for (const k of Object.keys(localStorage)) if (k.startsWith(LATE)) localStorage.removeItem(k);
  const tx = (await open()).transaction(['sessions', 'items'], 'readwrite');
  tx.objectStore('sessions').clear();
  tx.objectStore('items').clear();
  await finished(tx);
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
