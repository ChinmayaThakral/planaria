// A goal stays in front of every model until it is reached, whichever one is at work. Models say how it stands in words
// and not with a tool, because it also has to work for weak models, and for agents that bring tools of their own.
import { clipMiddle } from './text.js';

const quoted = (goal) => `"${clipMiddle(goal, 2000)}"`;

export const goalRules = (goal, mode) => `The goal the user has set for this work: ${quoted(goal)}${mode === 'plan' ? '' : `
Keep working until it is reached. Do not stop to report progress, and do not ask whether you should go on. When it is reached and you have checked that, end your reply with a line that begins with "Goal reached:" and says how you checked it. If you cannot get there without the user, end with a line that begins with "Goal blocked:" and says what you need.`}`;

export const goalNudge = (goal) => `The goal is not reached yet, or you did not say that it is: ${quoted(goal)}
Compare it with how things really are now, and take the next step with your tools. If nothing is missing, check it once more and end with a line that begins with "Goal reached:". If you cannot go on without the user, end with a line that begins with "Goal blocked:" and say what you need.`;

// What a reply says about the goal, in a line of its own. If there are several such lines, the last one counts.
// Some models fill it in like a form, and then "Goal reached: no" means what it says.
export function goalSaid(text) {
  const line = [...String(text || '').matchAll(/^[\s>*_#-]*goal (reached|blocked)\b(?![\s:*_-]*(?:no|not yet|false)[\s*_]*(?:[.,;!-]|$))/gim)].at(-1);
  return line ? line[1].toLowerCase() : '';
}

// Who did how much of it, for the line that says that it is reached.
export function goalSteps(items) {
  const by = new Map();
  for (const it of items) if (it.type === 'assistant' && it.calls?.length && it.by && !it.gone) by.set(it.by.name, (by.get(it.by.name) || 0) + it.calls.length);
  const all = [...by.values()].reduce((a, b) => a + b, 0);
  if (!all) return '';
  return ` in ${all} step${all === 1 ? '' : 's'}${by.size > 1 ? `: ${[...by].map(([name, n]) => `${n} by ${name}`).join(', ')}` : ` by ${[...by.keys()][0]}`}`;
}
