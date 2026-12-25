// A team: several models work on parts of one job at the same time. Each of them has the whole conversation, so nobody
// starts from nothing, and the one that handed out the parts goes on with what they report. This file holds the words
// and the rules. The work itself is done by the ordinary loop in core.js.
import { clipMiddle } from './text.js';

export const MOST_PARTS = 8;
const MOST_REPORT = 28_000; // characters of all reports together

// Models hand out work in many shapes: with other names for the same thing, or simply as sentences.
const first = (x, ...names) => names.map((k) => x[k]).find((v) => v !== undefined && v !== null);
const readPart = (x) => (x && typeof x === 'object' ? { who: first(x, 'who', 'name', 'member', 'model', 'agent', 'to', 'role'), work: first(x, 'work', 'task', 'part', 'prompt', 'description', 'instructions', 'text') } : { work: x });

function findMember(who, members) {
  const w = String(who ?? '').trim().toLowerCase();
  if (!w) return null;
  const names = members.map((m) => m.name.toLowerCase());
  const number = Number(/^(?:member|part|model|#)?\s*(\d+)\.?$/.exec(w)?.[1] || 0) - 1;
  return members[[names.indexOf(w), number, names.findIndex((n) => n.includes(w) || w.includes(n))].find((i) => i >= 0 && i < members.length)] || null;
}

// Who does which part. A member is called by its name or number. Somebody who is not on the team, such as "the tester",
// is a role, and whoever has the least to do takes it.
export function dealOut(parts, members) {
  if (!members.length) return [];
  const load = new Map(members.map((m) => [m, 0]));
  const wanted = parts.map(readPart).map(({ who, work }) => ({ who, member: findMember(who, members), work: (typeof work === 'string' ? work : work ? JSON.stringify(work) : '').trim() })).filter((x) => x.work);
  for (const x of wanted) if (x.member) load.set(x.member, load.get(x.member) + 1);
  return wanted.map(({ who, member, work }) => {
    if (member) return { ...member, work };
    const free = [...load].reduce((a, b) => (b[1] < a[1] ? b : a))[0];
    load.set(free, load.get(free) + 1);
    return { ...free, work: who ? `${who}: ${work}` : work };
  });
}

const listed = (members) => members.map((m, i) => `${i + 1}. ${m.name}${m.about ? ` (${m.about})` : ''}`);
const WHAT = 'Everyone on it knows this whole conversation, works at the same time as the others, and reports back to you. Use it for parts that do not depend on each other, such as different files or different questions, or to hear a second opinion. Do small things yourself.';
export const teamAbout = (members) => `Hand out parts of the work to your team. ${WHAT} The team: ${listed(members).join(', ')}.`;

// Coding agents have tools of their own and cannot call this one, so they ask for it in words.
export const teamRules = (members) => `You lead a team and can hand out parts of the work to it. ${WHAT} The team:
${listed(members).join('\n')}
To hand out parts, end your reply with a block like this one, with one line for each part:
\`\`\`team
${members.slice(0, 2).map((m) => `${m.name}: what to do, with everything that matters for it`).join('\n')}
\`\`\`
Your next message then brings you their reports.`;
export function teamBlock(text, members) {
  const block = [...String(text || '').matchAll(/^[ \t]*```team[ \t]*\n([\s\S]*?)^[ \t]*```/gim)].at(-1)?.[1];
  if (!block) return [];
  // A name can have a colon in it, such as "deepseek-r1:14b", so the names of the team are looked for first.
  const known = members.map((m) => m.name).sort((a, b) => b.length - a.length).map((name) => [name, new RegExp(`^[*_\`]*${name.replace(/[^\w\s]/g, '\\$&')}[*_\`]*(?:\\s*\\([^)]*\\))?[*_\`]*:[*_\`]*\\s*(\\S.*)$`, 'i')]);
  const lines = block.split('\n').map((l) => l.replace(/^[\s*>-]*(?:\d+[.)]\s*)?/, '').trimEnd()).filter(Boolean);
  const parts = [];
  for (const line of lines) {
    const [name, , work] = known.map(([n, is]) => [n, ...(is.exec(line) || [])]).find((x) => x[2]) || [];
    const [, who, what] = (!name && /^([^:]{1,80}):[*_`]*\s*(\S.*)$/.exec(line)) || [];
    const role = who?.replace(/[*_`]/g, '').trim();
    if (name) parts.push({ who: name, work });
    else if (role && (!parts.length || findMember(role, members))) parts.push({ who: role, work: what });
    else if (parts.length) parts.at(-1).work += `\n${line}`;
  }
  return parts.length ? parts : lines.map((work) => ({ work }));
}

// ---------- what a member is told ----------

export const HANDED_OUT = 'The parts are handed out. All of them are being worked on now, at the same time.';

export function partText(parts, i, goal) {
  const others = parts.map((p, j) => (j === i ? '' : `- ${p.name}: ${clipMiddle(p.work, 400)}`)).filter(Boolean);
  return `You now do one part of this work${others.length ? ', while others do the other parts at the same time. They know this whole conversation, as you do' : ''}. Your part:

${parts[i].work}${others.length ? `\n\nThese parts are not yours:\n${others.join('\n')}\nDo not change files that belong to one of them.` : ''}

Do your part completely and check it. The user is not there to answer, so decide yourself what is open. When you are done, end with a report: what you did, which files you changed, how you checked it, and what is still open or uncertain. Only this report is handed back, so put everything you found out into it.${goal ? ' Your goal is now this part alone. Close the report with a line that begins with "Goal reached:", or with "Goal blocked:" if it cannot be done.' : ''}`;
}

export const askAllText = (members) => `This request went to ${members.length === 1 ? 'you' : `${members.length} models at the same time, so that the answers can be compared: ${members.map((m) => m.name).join(', ')}. They know this whole conversation, as you do`}. Give your own answer to it, as well as you can. Read and look up what you need, but do not change anything: say exactly what you would change. Only your last message is handed back, so put your complete answer into it.`;

// ---------- what comes back ----------

const STATES = { done: 'done', failed: 'could not be done', stopped: 'was stopped before it was done', paused: 'was paused before it was done', skipped: 'was not begun' };
// After a stop or a reload nobody is at work any more.
export function endTeam(card) { for (const x of card.team || []) if (x.status === 'running') x.status = 'stopped'; else if (x.status === 'waiting') x.status = 'skipped'; }

// Everything here is read from the steps themselves, so it can be written at any time, also after a stop or a reload.
export function teamReport(items, card) {
  const each = Math.floor(MOST_REPORT / card.team.length);
  return card.team.map((x, i) => {
    const mine = items.filter((it) => it.lane === x.lane);
    const steps = mine.reduce((n, it) => n + (it.type === 'assistant' ? it.calls?.length || 0 : 0), 0);
    const files = new Map();
    for (const u of mine.flatMap((it) => it.undo || [])) files.set(u.path, { made: files.get(u.path)?.made ?? !u.was, gone: !u.is });
    // The last words can be a short answer to a question of the app, so every reply that did not lead to a step counts.
    const words = mine.filter((it) => (it.type === 'assistant' && it.text && !it.calls?.length) || it.show?.kind === 'recap').map((it) => (it.show ? [it.show.summary, ...it.show.changes.map((c) => `- ${c}`)].join('\n') : it.text));
    const lately = words.length ? words : mine.filter((it) => it.type === 'assistant' && it.text).slice(-3).map((it) => it.text);
    return [
      `### Part ${i + 1}, ${x.by || x.name}: ${STATES[x.status] || x.status}${steps ? `, ${steps} step${steps === 1 ? '' : 's'}` : ''}`,
      x.work && `The part: ${clipMiddle(x.work, 600)}`,
      x.note && `Why: ${x.note}`,
      files.size && `Files changed: ${[...files].map(([f, y]) => `${f}${y.gone ? ' (deleted)' : y.made ? ' (new)' : ''}`).join(', ')}`,
      `\n${clipMiddle(lately.join('\n\n'), each) || '(It wrote nothing.)'}`,
    ].filter(Boolean).join('\n');
  }).join('\n\n');
}
export const changedBy = (items, card) => [...new Set(items.filter((it) => card.team.some((x) => x.lane === it.lane)).flatMap((it) => (it.undo || []).map((u) => u.path)))];

// For the log: whose step it was.
export const laneNames = (items) => new Map(items.flatMap((it) => (it.team || []).map((x, i) => [x.lane, `part ${i + 1}, ${x.by || x.name}`])));
