// A copy of every conversation on disk, in ~/.planaria/sessions, because a browser may clear what a page keeps, and
// because the desktop app and a browser both go on from here.
// Two files for each session: `<id>.json` holds the facts and the order, `<id>.jsonl` one message or step per line. A save
// adds lines at the end and the newest line for an id wins, so a crash can cost the last line and nothing else.
import fs from 'node:fs/promises';
import path from 'node:path';
import { compareVersions } from '../versions.js';
import { alone } from './alone.js';
import { AccountError, HOME } from './chatgpt.js';
import { moveOver } from './windows.js';

const DIR = () => path.join(HOME(), 'sessions');
const ID = /^[a-z0-9]{6,40}$/i;
const checked = (id) => { if (typeof id !== 'string' || !ID.test(id)) throw new AccountError('That is not a session.', 'copies'); return id; };
const headFile = (id) => `${DIR()}/${checked(id)}.json`; // joined as text: the build follows path.join and would pack whole folders
const listFile = (id) => `${DIR()}/${checked(id)}.jsonl`;
const partFile = (id) => `${listFile(id)}.${process.pid}.part`; // a whole new list that comes in several requests
const readText = (file) => fs.readFile(/* turbopackIgnore: true */ file, 'utf8').catch(() => '');
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const plain = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const sizeOf = async (file) => (await fs.stat(/* turbopackIgnore: true */ file).catch(() => null))?.size || 0;

async function whole(file, text) { // whole or not at all
  const temp = `${file}.${process.pid}.tmp`;
  try { await fs.writeFile(/* turbopackIgnore: true */ temp, text, { mode: 0o600 }); await moveOver(temp, file); } catch (e) { await fs.rm(/* turbopackIgnore: true */ temp, { force: true }).catch(() => {}); throw e; }
}

// One after the other for each session, or two saves could mix their lines. That also holds for the server of the app and
// that of the command, which both save here.
const G = (globalThis.__planariaCopies ??= { queue: new Map(), tidy: new Map(), parts: new Map(), lists: new Map() });
function inTurn(id, work) {
  const run = () => alone(`${DIR()}/${id}.lock`, work);
  const next = (G.queue.get(id) || Promise.resolve()).then(run, run);
  G.queue.set(id, next);
  next.catch(() => {}).finally(() => { if (G.queue.get(id) === next) G.queue.delete(id); });
  return next;
}

async function newest(id) {
  const items = new Map();
  for (const line of (await readText(listFile(id))).split('\n')) { const it = line && parse(line); if (typeof it?.id === 'string' && typeof it.type === 'string') items.set(it.id, it); }
  return items;
}

// The facts of a session. After a power cut such a file can be empty, or full of zeros. The messages are in the other
// one, so the facts are made anew from them. Only the folder and the model have to be picked again. A session without
// this file is on its way to its first copy, so nothing is made up for it.
async function facts(id) {
  const text = await fs.readFile(/* turbopackIgnore: true */ headFile(id), 'utf8').catch(() => null);
  if (text === null) return null;
  const head = parse(text);
  if (plain(head) && (head.gone || Array.isArray(head.order))) return head.id === id ? head : null;
  return inTurn(id, async () => {
    const now = parse(await readText(headFile(id)));
    if (plain(now)) return now.id === id && (now.gone || Array.isArray(now.order)) ? now : null; // a save was faster, or it is something else
    const items = [...(await newest(id)).values()];
    if (!items.length) return null;
    const { mtimeMs } = await fs.stat(/* turbopackIgnore: true */ listFile(id));
    const said = items.find((it) => it.type === 'user' && !it.auto && typeof it.text === 'string' && it.text.trim())?.text.trim().split('\n')[0];
    const made = { id, title: (said || 'Restored session').slice(0, 60), created: Math.round(mtimeMs), updated: Math.round(mtimeMs), saved: Math.round(mtimeMs), order: items.map((it) => it.id) };
    await whole(headFile(id), JSON.stringify(made)).catch(() => {});
    return made;
  });
}
const lines = (items) => items.map((it) => `${JSON.stringify(it)}\n`).join('');

// Which messages the list holds. This server knows it from its own saves, and reads the list again when somebody else has
// changed it since.
const look = (file) => fs.stat(/* turbopackIgnore: true */ file).then(({ size, mtimeMs, ino }) => `${size} ${mtimeMs} ${ino}`, () => '');
async function idsIn(id) {
  const [known, now] = [G.lists.get(id), await look(listFile(id))];
  return known?.look === now ? known.ids : new Set((await newest(id)).keys());
}
const nowHolds = async (id, ids) => { G.lists.set(id, { look: await look(listFile(id)), ids }); };

// What a server that was ended in the middle of a save has left behind.
const dropOld = async (file) => { const { mtimeMs } = await fs.stat(/* turbopackIgnore: true */ file); if (Date.now() - mtimeMs > 24 * 60 * 60_000) await fs.rm(/* turbopackIgnore: true */ file); };

const DO = {
  async list({ id }) {
    const names = id ? [`${checked(id)}.json`] : await fs.readdir(/* turbopackIgnore: true */ DIR()).catch(() => []);
    for (const n of names) if (/\.(tmp|part)$/.test(n)) dropOld(`${DIR()}/${n}`).catch(() => {});
    const heads = await Promise.all(names.filter((n) => /^[a-z0-9]{6,40}\.json$/i.test(n)).map(async (n) => {
      const h = await facts(n.slice(0, -5));
      if (!h || h.gone) return h && { id: h.id, saved: h.saved || 0, gone: true };
      // When its messages are missing, it counts as older than any other version, so the browser writes them again.
      return h.order.length && !await sizeOf(listFile(h.id)) ? { id: h.id, saved: 0 } : { id: h.id, saved: h.saved || 0, seen: plain(h.seen) ? h.seen : undefined };
    }));
    return { list: heads.filter(Boolean) };
  },
  async read({ id }) {
    await facts(checked(id));
    return inTurn(id, async () => {
      const head = parse(await readText(headFile(id)));
      if (!plain(head) || head.id !== id || head.gone || !Array.isArray(head.order)) throw new AccountError('There is no copy of that session.', 'copies');
      const items = await newest(id);
      return { head, items: head.order.map((one) => items.get(one)).filter(Boolean) };
    });
  },
  // `fresh` starts the list again. Without `head`, more of the same save follows. `seen` and `saved` tell which version
  // it is. A copy that holds something which this one lacks stays as it is. The facts are only written when the list has
  // every message that they name. If it does not, the answer is `again`, and the page sends all of it.
  async save({ id, head, items, fresh, seen, saved }) {
    checked(id);
    if (!Array.isArray(items) || !items.every((it) => plain(it) && typeof it.id === 'string') || (head && (!plain(head) || head.id !== id || !Array.isArray(head.order)))) throw new AccountError('That is not a session.', 'copies');
    await fs.mkdir(/* turbopackIgnore: true */ DIR(), { recursive: true, mode: 0o700 });
    return inTurn(id, async () => {
      const old = saved ? parse(await readText(headFile(id))) : null;
      const there = plain(old) ? old : null;
      if (there?.gone && saved <= there.saved) throw new AccountError('This conversation was deleted in another window.', 'gone');
      if (there && !there.gone && ['newer', 'apart'].includes(compareVersions(there, { seen, saved }))) throw new AccountError('This conversation went on in another window.', 'newer');
      const [file, part, version] = [listFile(id), partFile(id), JSON.stringify([seen, saved])];
      if (fresh) G.parts.set(id, { version, ids: new Set() });
      const anew = G.parts.get(id)?.version === version ? G.parts.get(id) : null;
      const ids = anew ? anew.ids : new Set(await idsIn(id));
      if (anew) await fs.writeFile(/* turbopackIgnore: true */ part, lines(items), { mode: 0o600, flag: fresh ? 'w' : 'a' });
      else if (items.length) {
        const tail = await readTail(file); // a line that a crash cut off must not swallow the next one
        await fs.appendFile(/* turbopackIgnore: true */ file, (tail && tail !== '\n' ? '\n' : '') + lines(items), { mode: 0o600 });
      }
      for (const it of items) ids.add(it.id);
      if (!anew) await nowHolds(id, ids);
      if (!head) return { ok: true };
      if (head.order.some((one) => !ids.has(one))) throw new AccountError('The copy lacks some messages.', 'again');
      if (anew) { await moveOver(part, file); G.parts.delete(id); G.tidy.delete(id); await nowHolds(id, ids); }
      await whole(headFile(id), JSON.stringify(head));
      // A reply that is saved while it grows leaves older versions behind. They go when they are most of the file.
      const size = await sizeOf(file);
      if (size > Math.max(4_000_000, 3 * (G.tidy.get(id) || 0))) {
        const now = await newest(id);
        const text = lines(head.order.map((one) => now.get(one)).filter(Boolean));
        await whole(file, text);
        G.tidy.set(id, Buffer.byteLength(text));
        await nowHolds(id, new Set(head.order));
      }
      return { ok: true };
    });
  },
  // What stays is the id and the time, so that another browser does not bring it back.
  async drop({ id }) {
    return inTurn(checked(id), async () => {
      for (const kept of [G.parts, G.lists, G.tidy]) kept.delete(id);
      await Promise.all([listFile(id), partFile(id)].map((file) => fs.rm(/* turbopackIgnore: true */ file, { force: true })));
      if (await readText(headFile(id))) await whole(headFile(id), JSON.stringify({ id, gone: true, saved: Date.now() }));
      return { ok: true };
    });
  },
  // Also what a crash left half written. Each one waits for a save that is still running.
  async wipe() {
    const names = await fs.readdir(/* turbopackIgnore: true */ DIR()).catch(() => []);
    const mine = names.map((n) => [n, /^([a-z0-9]{6,40})\.jsonl?(\.\d+\.(tmp|part))?$/i.exec(n)?.[1]]).filter(([, id]) => id);
    const ids = new Set([...mine.map(([, id]) => id), ...G.queue.keys()]);
    await Promise.all([...ids].map((id) => inTurn(id, () => Promise.all([listFile(id), headFile(id), ...mine.filter(([, x]) => x === id).map(([n]) => `${DIR()}/${n}`)].map((file) => fs.rm(/* turbopackIgnore: true */ file, { force: true }))))));
    for (const kept of [G.parts, G.lists, G.tidy]) kept.clear();
    return { ok: true };
  },
};
async function readTail(file) {
  const handle = await fs.open(/* turbopackIgnore: true */ file).catch(() => null);
  if (!handle) return '';
  try { const { size } = await handle.stat(); return size ? (await handle.read(Buffer.alloc(1), 0, 1, size - 1)).buffer.toString('latin1') : ''; } finally { await handle.close(); }
}

// Conversations are private, so only a browser with the pass gets at them. A server that was started without one keeps
// no copies.
export async function copies({ what, ...args }, { guarded }) {
  if (!guarded && process.env.PLANARIA_TESTING !== '1') return { off: true };
  if (typeof what !== 'string' || !Object.hasOwn(DO, what)) throw new AccountError('Unknown operation.', 'copies');
  return DO[what](args);
}
