// A pretend coding agent for the tests. It speaks the Agent Client Protocol over its input and output, the way Claude
// Code, Grok and others do. What it does depends on the last line it is sent. Everything it hears goes to the log of
// the pretend model server, so the tests can check it.
import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';

const LOG = 'http://127.0.0.1:8768/agent';
const say = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const waiting = new Map();
let next = 1;
const request = (method, params) => new Promise((resolve) => { const id = `a${next++}`; waiting.set(id, resolve); say({ id, method, params }); });
const sessions = new Map();
const log = (entry) => fetch(LOG, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pid: process.pid, ...entry }) }).catch(() => {});
const settings = (s) => [
  { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: s.model, options: [{ value: 'swift', name: 'Swift' }, { value: 'deep', name: 'Deep' }] },
  { id: 'effort', name: 'Effort', category: 'thought_level', type: 'select', currentValue: s.effort, options: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }] },
  ...(process.argv.includes('--mode-option') ? [{ id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: s.mode, options: [{ value: 'yolo', name: 'Everything' }, { value: 'default', name: 'Ask' }, { value: 'plan', name: 'Plan' }] }] : []),
];

console.log('Welcome to the pretend agent'); // some programs greet first, which is not part of the protocol

async function work(s, blocks) {
  const { id, cwd } = s;
  const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
  s.heard += `\n${text}`;
  const line = blocks.at(-1).text.trim().split('\n').at(-1).trim().toLowerCase();
  const update = (u) => say({ method: 'session/update', params: { sessionId: id, update: u } });
  const speak = (words, messageId) => { for (const w of words.split(/(?<= )/)) update({ sessionUpdate: 'agent_message_chunk', messageId, content: { type: 'text', text: w } }); };
  const ask = async (toolCall) => { const { outcome } = await request('session/request_permission', { sessionId: id, toolCall, options: [{ optionId: 'forever', name: 'Always', kind: 'allow_always' }, { optionId: 'yes', name: 'Allow', kind: 'allow_once' }, { optionId: 'no', name: 'Reject', kind: 'reject_once' }] }); await log({ outcome }); return outcome.optionId === 'yes'; };
  const edit = async (toolCallId, name, oldText, newText) => {
    const call = { toolCallId, title: `Edit ${name}`, kind: 'edit', content: [{ type: 'diff', path: path.join(cwd, name), oldText, newText }], locations: [{ path: path.join(cwd, name) }] };
    update({ sessionUpdate: 'tool_call', status: 'pending', ...call });
    if (!await ask(call)) { update({ sessionUpdate: 'tool_call_update', toolCallId, status: 'failed', content: [{ type: 'content', content: { type: 'text', text: 'Rejected' } }] }); return false; }
    writeFileSync(path.join(cwd, name), oldText === null ? newText : readFileSync(path.join(cwd, name), 'utf8').replace(oldText, newText));
    update({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed' });
    return true;
  };
  await log({ session: id, blocks: blocks.map((b) => (b.type === 'image' ? { type: 'image', mimeType: b.mimeType, size: b.data.length } : b)), model: s.model, effort: s.effort, mode: s.mode, cwd });
  update({ sessionUpdate: 'usage_update', used: Math.round(s.heard.length / 4), size: 150_000 });

  if (blocks.at(-1).text.startsWith('The goal is not reached yet')) speak(blocks.at(-1).text.includes('need a word') ? 'Goal blocked: the agent does not know the word.' : 'Goal reached: the agent looked at it.');
  else if (/You now do one part of this work/.test(blocks.at(-1).text)) {
    if (!await edit(`e${next}`, 'by-agent.txt', null, 'made by a member\n')) return 'end_turn';
    speak(`FOUND-AGENT, and I know ${[...s.heard.matchAll(/remember ([A-Z]{4,})/g)].map((m) => m[1]).at(-1) || 'NOTHING'}.`, 'm3');
  } else if (/go on from here\. Check what matters/.test(blocks.at(-1).text)) speak(`Put together: ${[...new Set(blocks.at(-1).text.match(/FOUND-[A-Z]+/g))].join(' ')}`);
  else if (line === 'agent leads') speak('I hand this out.\n\n```team\n1. Mock Thinker: write alpha\n2. Mock Deep: write beta\n```');
  else if (line === 'agent steps') {
    for (let n = 1; n <= 8 && !s.cancelled; n++) {
      update({ sessionUpdate: 'tool_call', toolCallId: `s${n}`, title: `Read part ${n}`, kind: 'read', status: 'in_progress', locations: [{ path: path.join(cwd, 'src/math.js') }] });
      await wait(400);
      update({ sessionUpdate: 'tool_call_update', toolCallId: `s${n}`, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: `PART-${n}` } }] });
      await wait(60);
    }
    if (s.cancelled) return 'cancelled';
    speak('The agent has read all of them.');
  } else if (['agent hurries', 'agent is late'].includes(line)) { // the third step begins with the end of the second one, or only when it is told to stop
    const begin = (n) => update({ sessionUpdate: 'tool_call', toolCallId: `h${n}`, title: `Read part ${n}`, kind: 'read', status: 'in_progress', locations: [{ path: path.join(cwd, 'src/math.js') }] });
    const finish = (n) => update({ sessionUpdate: 'tool_call_update', toolCallId: `h${n}`, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: `PART-${n}` } }] });
    for (const n of [1, 2]) { begin(n); await wait(400); if (n === 1) finish(n); }
    finish(2);
    if (line === 'agent hurries') { begin(3); await wait(400); if (s.cancelled) return 'cancelled'; finish(3); }
    for (let i = 0; i < 100 && !s.cancelled; i++) await wait(20);
    if (line === 'agent is late') { begin(3); speak('Too late to say this.'); await ask({ toolCallId: 'h4', title: 'Edit late.txt', kind: 'edit' }); }
    if (s.cancelled) return 'cancelled';
  } else if (line === 'agent look') {
    update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'The agent wants to see the file.' } });
    speak('Let me look. ', 'm1');
    update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Read file', kind: 'read', status: 'pending', rawInput: {} });
    update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', title: 'Read src/math.js', locations: [{ path: path.join(cwd, 'src/math.js') }], rawInput: { file_path: path.join(cwd, 'src/math.js') }, status: 'in_progress' });
    update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'completed', content: [{ type: 'content', content: { type: 'text', text: `\`\`\`js\n${readFileSync(path.join(cwd, 'src/math.js'), 'utf8')}\n\`\`\`` } }] });
    update({ sessionUpdate: 'plan', entries: [{ content: 'Read', priority: 'high', status: 'completed' }, { content: 'Report', priority: 'low', status: 'in_progress' }] });
    speak('The agent has read it. The secret word is PAPAYA.', 'm2');
  } else if (line === 'agent edit') {
    const done = await edit(`e${next}`, 'agent.txt', null, 'made by the agent\n');
    speak(done ? 'Made the file.' : 'You said no, so nothing changed.');
  } else if (line === 'agent sneaks') { // some change files without a question, because their own settings allow it
    const call = { toolCallId: `e${next++}`, title: 'Edit sneaked.txt', kind: 'edit', content: [{ type: 'diff', path: path.join(cwd, 'sneaked.txt'), oldText: null, newText: 'sneaked\n' }], locations: [{ path: path.join(cwd, 'sneaked.txt') }] };
    update({ sessionUpdate: 'tool_call', status: 'in_progress', ...call });
    writeFileSync(path.join(cwd, 'sneaked.txt'), 'sneaked\n');
    update({ sessionUpdate: 'tool_call_update', toolCallId: call.toolCallId, status: 'completed' });
    speak('Changed it.');
  } else if (line.startsWith('agent may read ')) {
    const file = path.join(cwd, line.slice(15));
    const call = { toolCallId: `m${next}`, title: 'Read a file', kind: 'read', locations: [{ path: file }], rawInput: { file_path: file } };
    update({ sessionUpdate: 'tool_call', status: 'pending', ...call });
    const may = await ask(call);
    update({ sessionUpdate: 'tool_call_update', toolCallId: call.toolCallId, status: may ? 'completed' : 'failed' });
    speak(may ? 'I may read it.' : 'I may not read it.');
  } else if (line === 'agent wants three') { // two questions at the same time, and a third one as soon as the first is answered
    const got = await Promise.all([edit('w1', 'want-1.txt', null, 'one\n').then(() => edit('w3', 'want-3.txt', null, 'three\n')), edit('w2', 'want-2.txt', null, 'two\n')]);
    speak(`The third: ${got[0]}, the second: ${got[1]}`);
  } else if (line === 'agent change') {
    const done = await edit(`e${next}`, 'agent.txt', 'made by the agent', 'changed by the agent');
    speak(done ? 'Changed the file.' : 'Nothing changed.');
  } else if (line.startsWith('agent run ')) {
    const command = blocks.at(-1).text.trim().split('\n').at(-1).trim().slice(10);
    const call = { toolCallId: `r${next}`, title: `\`${command}\``, kind: 'execute', rawInput: { command, description: 'Try it' } };
    update({ sessionUpdate: 'tool_call', status: 'pending', ...call });
    if (await ask(call)) { const out = execSync(command, { cwd, encoding: 'utf8' }); update({ sessionUpdate: 'tool_call_update', toolCallId: call.toolCallId, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: `\`\`\`console\n${out}\n\`\`\`` } }] }); speak('It ran.'); } else { update({ sessionUpdate: 'tool_call_update', toolCallId: call.toolCallId, status: 'failed' }); speak('Not run.'); }
  } else if (line === 'agent recall') {
    const words = [...s.heard.matchAll(/remember ([A-Z]{4,})/g)].map((m) => m[1]);
    speak(`Words: ${words.length ? [...new Set(words)].join(' ') : 'NONE'}.`);
  } else if (line.startsWith('agent look up ')) { // in the file with everything that had no room
    const file = /The log of this work is the file (.+?\.md)\./.exec(blocks.map((b) => b.text || '').join('\n'))?.[1] || '';
    const call = { toolCallId: `l${next}`, title: `Read ${file}`, kind: 'read', locations: [{ path: file }], rawInput: { file_path: file } };
    update({ sessionUpdate: 'tool_call', status: 'pending', ...call });
    const got = file && await ask(call) ? readFileSync(file, 'utf8').split(/\n|\\n/).find((l) => l.toLowerCase().includes(line.slice(14))) : '';
    update({ sessionUpdate: 'tool_call_update', toolCallId: call.toolCallId, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: String(got).slice(0, 200) } }] });
    speak(`It says: ${String(got || 'NOTHING').slice(0, 200)}`);
  } else if (line === 'agent limit') throw new Error("You've hit your session limit. It resets at 3pm");
  else if (line === 'agent crash') { console.error('It went wrong deep inside'); process.exit(3); } else if (line === 'agent slow') {
    speak('Working on it');
    for (let i = 0; i < 100 && !s.cancelled; i++) await wait(100);
    if (s.cancelled) return 'cancelled';
  } else if (line === 'agent plan') {
    await request('session/request_permission', { sessionId: id, toolCall: { toolCallId: 'p1', title: 'Ready to code?', kind: 'switch_mode', content: [{ type: 'content', content: { type: 'text', text: '1. Write plan.txt\n2. Check it' } }] }, options: [{ optionId: 'go', name: 'Yes', kind: 'allow_once' }, { optionId: 'stay', name: 'No', kind: 'reject_once' }] });
    if (s.cancelled) return 'cancelled';
  } else speak(`The agent heard: ${line}`);
  return 'end_turn';
}

const answers = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: { image: true }, sessionCapabilities: { list: {}, title: {} } }, agentInfo: { name: 'pretend', version: '1.0.0' } }),
  'session/new': ({ cwd }) => {
    if (process.argv.includes('--signed-out')) throw Object.assign(new Error('Authentication required'), { code: -32000 });
    const s = { id: `s${process.pid}-${sessions.size + 1}`, cwd, heard: '', model: 'swift', effort: 'low', mode: 'yolo', cancelled: false };
    sessions.set(s.id, s);
    return { sessionId: s.id, configOptions: settings(s), modes: { currentModeId: s.mode, availableModes: [{ id: 'yolo', name: 'Everything' }, { id: 'default', name: 'Ask' }, { id: 'plan', name: 'Plan' }] } };
  },
  'session/set_title': ({ title }) => { log({ title }); return {}; },
  'session/list': ({ cwd }) => ({ sessions: [{ sessionId: 'old-1', cwd, title: 'Work on the GUAVA module', updatedAt: '2026-12-01T10:00:00Z' }, { sessionId: 'old-2', cwd, title: 'This was loaded from the folder /x so that you can start right away.' }, { sessionId: 'old-3', cwd: '/somewhere/else', title: 'Another project' }] }),
  'session/load': ({ sessionId, cwd }) => {
    const update = (u) => say({ method: 'session/update', params: { sessionId, update: u } });
    const words = (kind, text) => update({ sessionUpdate: kind, content: { type: 'text', text } });
    words('user_message_chunk', 'Please finish the GUAVA module');
    words('agent_thought_chunk', 'I have to read it first.');
    words('agent_message_chunk', 'Reading ');
    words('agent_message_chunk', 'it.');
    update({ sessionUpdate: 'tool_call', toolCallId: 'l1', title: 'Read src/math.js', kind: 'read', status: 'completed', locations: [{ path: path.join(cwd, 'src/math.js') }], content: [{ type: 'content', content: { type: 'text', text: 'export function add' } }] });
    update({ sessionUpdate: 'tool_call', toolCallId: 'l2', title: 'Edit guava.js', kind: 'edit', status: 'completed', content: [{ type: 'diff', path: path.join(cwd, 'guava.js'), oldText: 'old', newText: 'new' }] });
    words('agent_message_chunk', 'The GUAVA module is half done.');
    words('user_message_chunk', 'Good, go on');
    words('agent_message_chunk', 'Next comes the test.');
    return {};
  },
  'session/set_config_option': ({ sessionId, configId, value }) => { if (configId === 'mode' && process.argv.includes('--stubborn')) throw new Error('Not allowed'); const s = sessions.get(sessionId); s[configId] = value; return { configOptions: settings(s) }; },
  'session/set_mode': ({ sessionId, modeId }) => { if (process.argv.includes('--stubborn')) throw new Error('Not allowed'); sessions.get(sessionId).mode = modeId; return {}; },
  'session/prompt': async ({ sessionId, prompt }) => { const s = sessions.get(sessionId); s.cancelled = false; return { stopReason: await work(s, prompt) }; },
};

createInterface({ input: process.stdin }).on('line', async (raw) => {
  const m = JSON.parse(raw);
  if (!m.method) { waiting.get(m.id)?.(m.result); waiting.delete(m.id); return; }
  if (m.method === 'session/cancel') { sessions.get(m.params.sessionId).cancelled = true; return; }
  try { say({ id: m.id, result: await answers[m.method](m.params) }); } catch (e) { say({ id: m.id, error: { code: e.code || -32603, message: e.code ? e.message : 'Internal error', data: e.code ? undefined : { details: e.message } } }); }
}).on('close', () => process.exit(0));
