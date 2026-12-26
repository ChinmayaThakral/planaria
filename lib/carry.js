// A whole conversation as a file, to go on with it on another device or in another browser. No server is in between.
// The first line holds the facts, and each further line is one message or step, word for word.
//
// Such a file can come from anybody. So it brings no permissions along, nothing in it is loaded or sent before you ask
// for it, and nothing in it can be written into a folder. And it never takes the place of words that it lacks.
import { cleanPath } from './tools.js';

const MARK = 'planaria-conversation';
const FORMAT = 1;
const MOST = 400_000_000; // bytes
const LONGEST = 100_000_000; // characters in one message, with its pictures

export const isCarried = (name) => /\.planaria(\.txt)?$/i.test(name);

// What you allowed, what waits to be sent and the sessions of coding agents belong to the place where they are.
const STAYS = new Set(['allow', 'queue', 'agents', 'preview', 'pinned', 'archived', 'bench']);
export function pack(head, items, version) {
  const facts = Object.fromEntries(Object.entries(head).filter(([k]) => !STAYS.has(k)));
  return [{ [MARK]: FORMAT, version, head: facts }, ...items].map((x) => `${JSON.stringify(x)}\n`);
}

const isMap = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const isText = (x) => typeof x === 'string';
const list = (x) => (Array.isArray(x) ? x : []);
const amount = (x) => (Number.isFinite(x) && x > 0 ? x : 0);

// Reads it piece by piece, because a long conversation with pictures can be larger than one text may be.
export async function unpack(file) {
  const no = (why) => new Error(`${file.name} ${why}`);
  if (file.size > MOST) throw no('is too large to be opened.');
  let [facts, broken] = [null, 0];
  const items = new Map();
  const take = (line) => {
    if (!line.trim()) return;
    let x = null;
    try { x = JSON.parse(line); } catch { /* damaged */ }
    if (!facts) {
      if (!isMap(x) || !Number.isInteger(x[MARK]) || !isMap(x.head)) throw no('is not a conversation from Planaria.');
      if (x[MARK] > FORMAT) throw no('comes from a newer version of Planaria. Update this one first.');
      facts = x.head;
    } else if (isMap(x) && isText(x.id) && isText(x.type) && !items.has(x.id)) items.set(x.id, x); else broken++;
  };
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let [parts, long] = [[], 0];
  try {
    for (let end = false; !end;) {
      const { done, value } = await reader.read();
      end = done;
      const [first, ...more] = (done ? decoder.decode() : decoder.decode(value, { stream: true })).split('\n');
      parts.push(first);
      long += first.length;
      if (long > LONGEST) throw no('is not a conversation from Planaria.');
      for (const next of more) { take(parts.join('')); parts = [next]; long = next.length; }
    }
    take(parts.join(''));
  } finally { reader.cancel().catch(() => {}); }
  if (!facts) throw no('is not a conversation from Planaria.');
  const missing = list(facts.order).filter((id) => !items.has(id)).length;
  return { head: facts, items: [...items.values()], lost: Math.max(broken, missing) };
}

const filesOf = (x, fits) => Object.fromEntries(Object.entries(isMap(x) ? x : {}).filter(([path, text]) => { try { return path !== '' && cleanPath(path) === path && fits(text); } catch { return false; } }));
export const countsOf = (x) => Object.fromEntries(Object.entries(isMap(x) ? x : {}).filter(([place, n]) => /^[a-z0-9-]{1,40}$/i.test(place) && Number.isSafeInteger(n) && n > 0));
const numbers = (x, names) => Object.fromEntries(names.map((k) => [k, amount(x?.[k])]));
const usageOf = (u) => ({
  ...numbers(u, ['in', 'out', 'cost']), unpriced: Boolean(u?.unpriced),
  models: Object.fromEntries(Object.entries(isMap(u?.models) ? u.models : {}).filter(([k, m]) => k !== '__proto__' && isMap(m)).map(([k, m]) => [k, { name: String(m.name ?? ''), on: String(m.on ?? ''), ...numbers(m, ['in', 'out', 'cost', 'calls', 'ms', 'tokens']) }])),
});

// A conversation that is new here. `base` is how a new one starts, and `known` says which models are connected here.
export function asNew({ head, items }, base, known) {
  const folder = isText(head.folder) && head.folder ? head.folder : null;
  const model = (m) => (isMap(m) && isText(m.provider) && isText(m.id) && known(m) ? { provider: m.provider, id: m.id } : null);
  const { goal } = head;
  return {
    head: {
      ...base,
      id: /^[a-z0-9]{6,40}$/.test(head.id) ? head.id : base.id,
      title: isText(head.title) && head.title.trim() ? head.title.trim().slice(0, 200) : base.title, named: Boolean(head.named),
      created: amount(head.created) || base.created, updated: amount(head.updated) || base.updated,
      folder, files: filesOf(head.files, isText), originals: folder ? {} : filesOf(head.originals, (t) => isText(t) || t === null || t === false),
      model: model(head.model) || base.model, planner: model(head.planner), team: list(head.team).map(model).filter(Boolean), effort: isText(head.effort) ? head.effort : base.effort,
      mode: head.mode === 'plan' ? 'plan' : 'ask', allow: {}, queue: [], preview: null,
      sources: { ...base.sources, pins: [], sessions: [], docs: list(head.sources?.docs).filter((d) => isMap(d) && [d.url, d.title, d.text].every(isText) && d.text).map(({ url, title, text }) => ({ url, title, text })) },
      goal: isMap(goal) && isText(goal.text) ? { text: goal.text, at: amount(goal.at) } : null,
      plan: list(head.plan).filter((x) => isMap(x) && isText(x.title)).map(({ title, status }) => ({ title, status: ['active', 'done'].includes(status) ? status : 'pending' })),
      usage: usageOf(head.usage), seen: countsOf(head.seen), saved: Date.now(), order: items.map((it) => it.id),
    },
    // Going back takes changes to files back. In a folder nobody may do that with a file from outside.
    items: items.map((it) => {
      if (!it.undo) return it;
      const own = folder ? [] : list(it.undo).filter((u) => isMap(u) && !u.in).map((u) => ({ ...u, in: '' }));
      return { ...it, undo: own.length ? own : undefined };
    }),
  };
}

// Whether a file has every word of what is here.
const same = (a, b) => ['type', 'text', 'output'].every((k) => (a[k] ?? '') === (b[k] ?? ''));
export function holdsAll(items, here) {
  const by = new Map(items.map((it) => [it.id, it]));
  return here.every((it) => by.has(it.id) && same(by.get(it.id), it));
}

// The same conversation is here already, and the file goes on from it. The folder, what you allowed and everything else
// that belongs to this place stays. Only when it has moved into a folder since then does it go there too, and what you
// allowed before was not meant for that. `made` comes from asNew.
export function asMore(head, here, made) {
  const [undo, now] = [new Map(here.map((it) => [it.id, it.undo])), made.head];
  const { title, named, updated, model, effort, goal, plan, usage, seen, saved, order, files, originals } = now;
  const place = head.folder || !now.folder ? head : { ...head, folder: now.folder, mode: now.mode, allow: {}, preview: null };
  return {
    head: { ...place, title, named, updated, model, effort, goal, plan, usage, seen, saved, order, files, ...(!head.folder && { originals }) },
    items: made.items.map((it) => (undo.has(it.id) ? { ...it, undo: undo.get(it.id) } : head.folder ? { ...it, undo: undefined } : it)),
  };
}
