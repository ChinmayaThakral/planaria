// Coding agents that are already on this computer, such as Claude Code or Grok, with the sign-in you made there.
// They are started as they are, and spoken to through the Agent Client Protocol (agentclientprotocol.com): JSON-RPC,
// one message per line. This app never asks for, sees or keeps those sign-ins.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { cleanOutput, clipMiddle } from '../text.js';
import { alone } from './alone.js';
import { AccountError, HOME } from './chatgpt.js';
import { G as P, asNode, childEnv, launch, stopTree } from './processes.js';
import { WINDOWS } from './system.js';
import { PLACES as WINDOWS_PLACES, argvOf, drivePath, namesOf } from './windows.js';
import { VERSION } from '../version.js';

const exec = promisify(execFile);

// `bins`: the program that has to be installed. `args`: how it is asked to speak the protocol. Two of them do that
// through a connector: a small open-source package of the protocol's own project. Its version is fixed here, it is
// installed without running any install script, and it uses the program you have.
// `plan`: runs on a plan you pay for, so keys for paid use are kept from it. `env`: what else it is started with.
const KNOWN = {
  claude: { name: 'Claude Code', plan: 'your Claude plan', bins: ['claude'], least: '2.1.327', connector: ['@agentclientprotocol/claude-agent-acp', '0.119.2', 'CLAUDE_CODE_EXECUTABLE'] },
  codex: { name: 'Codex', plan: 'your ChatGPT plan', bins: ['codex'], connector: ['@agentclientprotocol/codex-acp', '2.18.0', 'CODEX_PATH'], ask: 'read-only' },
  grok: { name: 'Grok', plan: 'your SuperGrok or X Premium plan', bins: ['grok'], args: ['agent', 'stdio'] },
  antigravity: { name: 'Antigravity', plan: 'your Google AI plan', bins: ['antigravity', 'agy'], args: ['acp', '--process-per-session'] },
  copilot: { name: 'GitHub Copilot', plan: 'your Copilot plan', bins: ['copilot'], args: ['--acp'] },
  cursor: { name: 'Cursor', plan: 'your Cursor plan', bins: ['cursor-agent'], args: ['acp'], login: 'cursor_login', ask: 'agent' },
  kimi: { name: 'Kimi Code', plan: 'your Kimi plan', bins: ['kimi'], args: ['acp'] },
  qwen: { name: 'Qwen Code', bins: ['qwen'], args: ['--acp'] },
  opencode: { name: 'OpenCode', bins: ['opencode'], args: ['acp'], env: () => ({ OPENCODE_CONFIG_CONTENT: askFirst(process.env.OPENCODE_CONFIG_CONTENT) }) },
};
// By itself OpenCode asks for nothing. These settings count after yours and those of the project, in all its versions.
export function askFirst(own) {
  let mine = {};
  try { mine = JSON.parse(own) || {}; } catch { /* there are none */ }
  const all = { '*': 'ask' };
  return JSON.stringify({ ...mine, permission: { ...(typeof mine.permission === 'object' && mine.permission), edit: all, bash: all, external_directory: all, webfetch: 'ask', websearch: 'ask' } });
}
// With one of these set, a program would quietly bill per use, or send your sign-in to another address.
const PAID = /^(ANTHROPIC_|OPENAI_|CODEX_API_KEY$|XAI_|GROK_API|GEMINI_API|GOOGLE_(API_KEY$|GENAI|GEMINI|VERTEX)|CURSOR_API|KIMI_API|MOONSHOT_|CLAUDE_CODE_USE_)/;
// If this app was started from inside Claude Code, that session left its own settings behind. They are not meant for a new one.
const NESTED = /^(CLAUDECODE$|CLAUDE_(?!CODE_OAUTH_TOKEN$|CONFIG_DIR$))/;

const A = (globalThis.__planariaAgents ??= { sessions: new Map(), installing: {}, timer: null });
const MOST = 6; // programs kept open at once
const IDLE = 60 * 60_000;
const MAX_LINE = 64 * 1024 * 1024;

// ---------- finding and preparing ----------

const PLACES = ['.local/bin', '.npm-global/bin', '.bun/bin', '.volta/bin', '.cargo/bin', '.grok/bin', '.opencode/bin', '.claude/local', '.antigravity/bin'];
// The terminal cmux puts stand-ins for these programs in front of all others, whether they are installed or not.
const STAND_INS = /[\\/](cmux\.app|\.cmuxterm)[\\/]/;
async function findProgram(names) {
  const dirs = [...childEnv().PATH.split(path.delimiter), ...PLACES.map((d) => path.join(/* turbopackIgnore: true */ os.homedir(), d)), ...(WINDOWS ? WINDOWS_PLACES() : ['/opt/homebrew/bin', '/usr/local/bin'])].filter((d) => path.isAbsolute(d) && !STAND_INS.test(d));
  for (const name of WINDOWS ? names.flatMap(namesOf) : names) {
    for (const dir of dirs) {
      const file = path.join(/* turbopackIgnore: true */ dir, name);
      try { if ((await fs.stat(file)).isFile()) { await fs.access(file, fs.constants.X_OK); return file; } } catch { /* not here */ }
    }
  }
  return null;
}
function start(file, name) {
  const argv = WINDOWS ? argvOf(file) : [file];
  if (!argv) throw new AccountError(`${name} was found as ${file}, and that kind of file cannot be started from here. Install it again with npm or its own installer.`, 'missing');
  return argv;
}

const older = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
const connectorHome = (id) => { const [pkg, version] = KNOWN[id].connector; return { dir: path.join(HOME(), 'agents', `${id}-${version}`), pkg, version }; };
async function connectorFile(id) {
  const { dir, pkg } = connectorHome(id);
  try {
    const base = path.join(dir, 'node_modules', pkg);
    const { bin } = JSON.parse(await fs.readFile(/* turbopackIgnore: true */ path.join(base, 'package.json'), 'utf8'));
    const file = path.join(base, typeof bin === 'string' ? bin : Object.values(bin)[0]);
    await fs.access(file);
    return file;
  } catch { return null; }
}

async function list() {
  return { agents: await Promise.all(Object.entries(KNOWN).map(async ([id, a]) => ({ id, name: a.name, plan: a.plan || '', program: a.bins[0], found: Boolean(await findProgram(a.bins)), needs: a.connector && !await connectorFile(id) ? `${a.connector[0]} ${a.connector[1]}` : '' }))) };
}

// One installation at a time for each connector, also when the app and the command both want it. Like every program here,
// it ends when the app ends.
const install = (id) => (A.installing[id] ??= fetchOnce(id).finally(() => { delete A.installing[id]; }));
async function fetchOnce(id) {
  const { dir } = connectorHome(id);
  await fs.mkdir(/* turbopackIgnore: true */ dir, { recursive: true, mode: 0o700 });
  return alone(`${dir}.lock`, async () => await connectorFile(id) || fetchConnector(id));
}
async function fetchConnector(id) {
  const { dir, pkg, version } = connectorHome(id);
  await fs.writeFile(/* turbopackIgnore: true */ path.join(dir, 'package.json'), '{ "private": true }\n');
  // The desktop app brings npm along, so it also works where Node.js is not installed.
  const own = process.env.PLANARIA_NPM;
  const npm = own || (WINDOWS ? await findProgram(['npm']) : 'npm');
  if (!npm) throw new AccountError(`The connector for ${KNOWN[id].name} could not be downloaded, because npm was not found. It comes with Node.js.`, 'install');
  const child = launch(dir, [...(own ? [process.execPath, own] : start(npm, 'npm')), 'install', `${pkg}@${version}`, '--omit=optional', '--ignore-scripts', '--no-audit', '--no-fund', '--save-exact', '--loglevel=error', '--fetch-retries=1', '--fetch-timeout=30000', '--fetch-retry-mintimeout=1000', '--fetch-retry-maxtimeout=3000']);
  let said = '';
  child.stdout.resume();
  child.stderr.on('data', (d) => { said = (said + d).slice(-6000); });
  const timer = setTimeout(() => stopTree(child.pid), 5 * 60_000);
  const code = await new Promise((resolve) => { child.on('error', (e) => { said += e.code === 'ENOENT' ? 'npm was not found.' : e.message; resolve(1); }); child.on('close', resolve); });
  clearTimeout(timer);
  P.running.delete(child.pid);
  const file = code === 0 ? await connectorFile(id) : null;
  if (file) return file;
  const why = cleanOutput(said).split('\n').map((l) => l.replace(/^npm (error|ERR!)\s*/i, '').trim()).find((l) => l && !/^(code|errno|syscall|type)\b|complete log/i.test(l)) || 'Try again.';
  throw new AccountError(`The connector for ${KNOWN[id].name} could not be downloaded from npm. ${why.slice(0, 300)}`, 'install');
}

// Words of a command you typed yourself, without a shell.
export const splitCommand = (text) => [...String(text).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);

async function howToStart(id, command) {
  const hide = Object.fromEntries(Object.keys(process.env).filter((k) => (process.env.CLAUDECODE && NESTED.test(k)) || (KNOWN[id]?.plan && PAID.test(k))).map((k) => [k, undefined]));
  if (id === 'custom') {
    const [program, ...args] = splitCommand(command);
    if (!program) throw new AccountError('Give the command that starts the agent.', 'missing');
    const file = path.isAbsolute(program) ? program : await findProgram([program]);
    if (!file) throw new AccountError(`${program} was not found on this computer.`, 'missing');
    return { name: path.basename(program), argv: [...start(file, program), ...args], env: hide };
  }
  if (!Object.hasOwn(KNOWN, id)) throw new AccountError('That agent is not known here.', 'missing');
  const a = KNOWN[id];
  const file = await findProgram(a.bins);
  if (!file) throw new AccountError(`${a.name} is not installed on this computer. Install it, run ${a.bins[0]} once in a terminal and sign in there.`, 'missing');
  if (!a.connector) return { name: a.name, argv: [...start(file, a.name), ...a.args], env: { ...hide, ...a.env?.() } };
  if (a.least) {
    const { argv: [program, ...before], env } = asNode(start(file, a.name));
    const { stdout } = await exec(program, [...before, '--version'], { env: { ...childEnv(), ...hide, ...env }, timeout: 20_000, windowsHide: true }).catch(() => ({ stdout: '' }));
    const version = /\d+\.\d+\.\d+/.exec(stdout)?.[0];
    if (version && older(version, a.least)) throw new AccountError(`This needs ${a.name} ${a.least} or newer, and you have ${version}. Update it, then try again.`, 'old');
  }
  return { name: a.name, argv: [process.execPath, await connectorFile(id) || await install(id)], env: { ...hide, [a.connector[2]]: file } };
}

// A project can bring settings for these programs, and those can start other programs without asking (hooks, MCP
// servers, plugins). In a terminal the programs ask whether you trust a new folder. Started by another app they do
// not, so this app asks instead, and again whenever one of these files has changed.
const RULES = ['.claude/settings.json', '.claude/settings.local.json', '.mcp.json', '.codex/config.toml', '.codex/hooks.json', '.gemini/settings.json', '.qwen/settings.json', '.cursor/mcp.json', '.cursor/hooks.json', '.cursor/cli.json', '.grok/settings.json', '.grok/config.toml', '.kimi/config.toml', '.copilot/config.json', '.github/hooks', 'opencode.json', 'opencode.jsonc', '.opencode/opencode.json', '.opencode/opencode.jsonc', '.opencode/plugin', '.opencode/plugins', '.agents/settings.json'];
async function projectRules(root) {
  const files = [];
  for (const name of RULES) {
    const file = path.join(/* turbopackIgnore: true */ root, name);
    const st = await fs.stat(file).catch(() => null);
    if (st?.isFile()) files.push({ path: name, text: st.size > 200_000 ? `(${st.size} bytes, changed ${st.mtimeMs})` : await fs.readFile(file, 'utf8').catch(() => '(cannot be read)') });
    if (st?.isDirectory()) for (const inside of (await fs.readdir(file).catch(() => [])).slice(0, 50)) files.push({ path: `${name}/${inside}`, text: await fs.readFile(path.join(file, inside), 'utf8').then((t) => t.slice(0, 200_000), () => '(a folder)') });
  }
  return { files, digest: files.length ? createHash('sha256').update(JSON.stringify(files)).digest('base64url') : '' };
}

// ---------- one running program ----------

const lastLine = (text) => clipMiddle(cleanOutput(text).trim().split('\n').filter((l) => l.trim() && !/^\s+at /.test(l)).at(-1) || '', 300);

class Connection {
  constructor(child, name) {
    Object.assign(this, { child, name, next: 1, waiting: new Map(), errors: '', gone: '', onUpdate: () => {}, onAsk: () => null });
    const decoder = new StringDecoder('utf8');
    let parts = [];
    let size = 0;
    child.stdout.on('data', (d) => {
      const text = decoder.write(d);
      size += text.length;
      parts.push(text);
      if (size > MAX_LINE) { this.stop(`${name} sent more at once than this app accepts.`); return; }
      if (!text.includes('\n')) return;
      const lines = parts.join('').split('\n');
      parts = [lines.pop()];
      size = parts[0].length;
      for (const line of lines) if (line.trim()) this.hear(line);
    });
    child.stderr.on('data', (d) => { this.errors = (this.errors + d).slice(-4000); });
    child.stdin.on('error', () => {}); // it may be gone already
    child.on('error', (e) => this.ended(`${name} could not be started (${e.code || e.message}).`));
    child.on('exit', () => P.running.delete(child.pid));
    child.on('exit', () => setTimeout(() => this.ended(`${name} closed by itself. ${lastLine(this.errors)}`.trim()), 50));
  }
  hear(line) {
    let m;
    try { m = JSON.parse(line); } catch { return; } // a greeting or a log line
    if (m?.method === undefined) {
      const w = this.waiting.get(m?.id);
      if (!w) return;
      this.waiting.delete(m.id);
      if (m.error) w.reject(Object.assign(new AccountError(readError(m.error, this.name), m.error.code === -32000 ? 'signin' : 'agent'), { rpc: m.error.code })); else w.resolve(m.result ?? {});
    } else if (m.id === undefined) { if (m.method === 'session/update') this.onUpdate(m.params?.update || {}); } else if (m.method === 'session/request_permission') {
      if (this.onAsk(m.id, m.params || {}) === null) this.reply(m.id, { outcome: { outcome: 'cancelled' } });
    } else this.write({ id: m.id, error: { code: -32601, message: 'This client does not offer that.' } });
  }
  write(message) { if (!this.gone) this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`); }
  reply(id, result) { this.write({ id, result }); }
  notify(method, params) { this.write({ method, params }); }
  request(method, params, ms = 0) {
    return new Promise((resolve, reject) => {
      if (this.gone) { reject(new AccountError(this.gone, 'agent')); return; }
      const id = this.next++;
      const timer = ms && setTimeout(() => { this.waiting.delete(id); reject(new AccountError(`${this.name} did not answer in time. ${lastLine(this.errors)}`.trim(), 'agent')); }, ms);
      const settle = (fn) => (v) => { clearTimeout(timer); fn(v); };
      this.waiting.set(id, { resolve: settle(resolve), reject: settle(reject) });
      this.write({ id, method, params });
    });
  }
  ended(why) {
    if (this.gone) return;
    this.gone = why;
    for (const w of this.waiting.values()) w.reject(new AccountError(why, 'agent'));
    this.waiting.clear();
  }
  stop(why = `${this.name} was closed.`) { this.ended(why); if (this.child.pid && this.child.exitCode === null) stopTree(this.child.pid); }
}

function readError(error, name) {
  const more = error.data && (typeof error.data === 'string' ? error.data : error.data.details || error.data.message || error.data.error || '');
  const detail = typeof more === 'string' && more !== error.message ? more : '';
  const text = [detail && /^internal error$/i.test(error.message) ? '' : error.message, detail].filter(Boolean).join(': ');
  return cleanOutput(text).slice(0, 600) || `${name} reported a problem.`;
}

async function greet(id, command, cwd) {
  const how = await howToStart(id, command);
  const conn = new Connection(launch(cwd, how.argv, { env: how.env, input: 'pipe' }), how.name);
  try {
    // It gets no access through this app: it reads, writes and runs by itself, and asks before it changes something.
    const hello = await conn.request('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'planaria', title: 'Planaria', version: VERSION } }, 120_000);
    if (hello.protocolVersion !== 1) throw new AccountError(`${how.name} speaks another version of the protocol. Update it, then try again.`, 'old');
    conn.can = hello.agentCapabilities || {};
    conn.images = Boolean(conn.can.promptCapabilities?.image);
    if (id === 'custom') conn.name = cleanOutput(hello.agentInfo?.title || hello.agentInfo?.name || conn.name).slice(0, 40);
    return conn;
  } catch (e) { conn.stop(); throw e; }
}

async function connect(id, command, cwd) {
  const conn = await greet(id, command, cwd);
  try {
    const begin = () => conn.request('session/new', { cwd, mcpServers: [] }, 180_000);
    let got;
    try { got = await begin(); } catch (e) {
      if (e.code !== 'signin') throw e;
      const { login, bins, name } = KNOWN[id] || {};
      if (login) { await conn.request('authenticate', { methodId: login }, 20_000).catch(() => {}); got = await begin().catch(() => null); }
      if (!got) throw new AccountError(`${name || conn.name} is not signed in. Open a terminal, run ${bins?.[0] || 'it'} there, sign in, and try again.`, 'signin');
    }
    return { conn, got };
  } catch (e) { conn.stop(); throw e; }
}

// ---------- its settings: model, effort and mode ----------

const flat = (options) => (options || []).flatMap((o) => (o.options ? o.options : [o]));
const optionOf = (s, category) => s.options.find((o) => o.category === category && o.type === 'select');
const choices = (s) => {
  const now = optionOf(s, 'model');
  if (now) return flat(now.options).map((o) => ({ id: o.value, name: o.name, about: o.description || '' }));
  return (s.models?.availableModels || []).map((m) => ({ id: m.modelId, name: m.name, about: m.description || '' }));
};
async function setOption(s, option, value) {
  if (!option || option.currentValue === value || !flat(option.options).some((o) => o.value === value)) return;
  const res = await s.conn.request('session/set_config_option', { sessionId: s.acp, configId: option.id, value }, 60_000);
  if (Array.isArray(res.configOptions)) s.options = res.configOptions; else option.currentValue = value;
}

const LOOSE = /bypass|yolo|full|dont|auto|accept|trust|unsafe/i;
// The strictest of its modes that still works, so that everything it wants to do reaches this app as a question.
export function modeFor(modes, now, plan, ask) {
  const find = (re) => modes.find((m) => re.test(m.id))?.id;
  const careful = modes.find((m) => m.id === ask)?.id || find(/^default$/i) || (LOOSE.test(now) || /^plan/i.test(now) ? modes.find((m) => !LOOSE.test(m.id) && !/^plan/i.test(m.id))?.id || now : now);
  return (plan && (find(/^plan/i) || find(/read-?only|architect/i) || find(/^ask$/i))) || careful;
}

async function configure(s, { model, effort, plan }) {
  // An agent that refuses one of these still works, with its own choice.
  const tryTo = async (job) => { try { await job(); } catch (e) { if (s.conn.gone) throw e; } };
  const first = s.first ??= { model: optionOf(s, 'model')?.currentValue ?? s.models?.currentModelId, effort: optionOf(s, 'thought_level')?.currentValue };
  const wanted = model && model !== 'default' ? model : first.model;
  if (wanted !== undefined) {
    if (optionOf(s, 'model')) await tryTo(() => setOption(s, optionOf(s, 'model'), wanted));
    else if (s.models && s.models.currentModelId !== wanted) await tryTo(async () => { await s.conn.request('session/set_model', { sessionId: s.acp, modelId: wanted }, 60_000); s.models.currentModelId = wanted; });
  }
  const level = optionOf(s, 'thought_level');
  if (level) await tryTo(() => setOption(s, level, effort && effort !== 'default' ? effort : first.effort));
  const option = optionOf(s, 'mode');
  const modes = option ? flat(option.options).map((o) => ({ id: o.value })) : s.modes?.availableModes || [];
  const now = option ? option.currentValue : s.modes?.currentModeId;
  const next = modes.length ? modeFor(modes, now, plan, KNOWN[s.agent]?.ask) : now;
  if (next !== now) await tryTo(async () => { if (option) await setOption(s, option, next); else { await s.conn.request('session/set_mode', { sessionId: s.acp, modeId: next }, 60_000); s.modes.currentModeId = next; } });
  // It has to ask before it changes something, or the mode you chose here would promise too much.
  // Read it again: an agent may answer a change with a new list of its options.
  const stays = option ? optionOf(s, 'mode')?.currentValue ?? option.currentValue : s.modes?.currentModeId;
  if (stays !== next && LOOSE.test(stays)) throw new AccountError(`${s.conn.name} works in its mode "${stays}" and did not leave it. In that mode it does not ask you before it changes something. Choose another one in its own settings, then try again.`, 'agent');
}

// ---------- sessions ----------

const nameOf = (key, agent) => `${key}|${agent}`;
function drop(s, why) { if (A.sessions.get(s.name) === s) A.sessions.delete(s.name); s.conn.stop(why); }
function tidy() {
  const quiet = [...A.sessions.values()].filter((s) => !s.turn).sort((a, b) => a.used - b.used);
  for (const s of quiet) if (s.conn.gone || Date.now() - s.used > IDLE || A.sessions.size > MOST) drop(s);
}

async function open({ key, agent, command, root, model, effort, plan, trust, title }) {
  A.timer ??= setInterval(tidy, 5 * 60_000).unref();
  const name = nameOf(key, agent);
  let s = A.sessions.get(name);
  await s?.turn?.over; // after a stop, the turn before may still be ending
  if (s && (s.conn.gone || s.root !== root || s.command !== command)) { drop(s); s = null; }
  const fresh = !s;
  if (!s) {
    const { files, digest } = await projectRules(root);
    if (digest && digest !== trust) return { ask: digest, files: files.map((f) => ({ path: f.path, text: clipMiddle(f.text, 4000) })) };
    const { conn, got } = await connect(agent, command, root);
    s = { name, agent, command, root, conn, acp: got.sessionId, options: got.configOptions || [], modes: got.modes, models: got.models, turn: null, used: Date.now() };
    // So you find it again in that program's own list.
    if (conn.can.sessionCapabilities?.title && title) conn.request('session/set_title', { sessionId: s.acp, title: String(title).slice(0, 100) }, 20_000).catch(() => {});
    conn.onUpdate = (u) => {
      if (u.sessionUpdate === 'config_option_update' && Array.isArray(u.configOptions)) s.options = u.configOptions;
      if (u.sessionUpdate === 'current_mode_update' && s.modes) s.modes.currentModeId = u.currentModeId;
      s.turn?.send({ update: u });
    };
    conn.onAsk = (id, params) => (s.turn ? s.turn.ask(id, params) : null);
    A.sessions.set(name, s);
    tidy();
  }
  try { await configure(s, { model, effort, plan }); } catch (e) { drop(s); throw e; }
  s.used = Date.now();
  return { id: s.acp, fresh, images: s.conn.images, models: choices(s) };
}

// The sessions an agent has kept for a folder, and one of them from the beginning. That way a job that was started
// anywhere can go on here.
async function reading({ agent, command, root, trust }, job) {
  const { files, digest } = await projectRules(root);
  if (digest && digest !== trust) return { ask: digest, files: files.map((f) => ({ path: f.path, text: clipMiddle(f.text, 4000) })) };
  const conn = await greet(agent, command, root);
  try { return await job(conn); } finally { conn.stop(); }
}
const sameFolder = (a, b) => (WINDOWS ? drivePath(String(a)).toLowerCase() === b.toLowerCase() : a === b);
const sessions = (args) => reading(args, async (conn) => {
  if (!conn.can.sessionCapabilities?.list || !conn.can.loadSession) throw new AccountError(`${conn.name} cannot show its earlier sessions to other apps.`);
  const found = [];
  for (let cursor, i = 0; i < 5; i++) {
    const got = await conn.request('session/list', { cwd: args.root, ...(cursor && { cursor }) }, 60_000);
    found.push(...(got.sessions || []));
    cursor = got.nextCursor;
    if (!cursor) break;
  }
  return { sessions: found.filter((x) => sameFolder(x.cwd, args.root)).map((x) => ({ id: x.sessionId, title: cleanOutput(x.title || '').replace(/\s+/g, ' ').slice(0, 140), when: Date.parse(x.updatedAt) || 0 })).sort((a, b) => b.when - a.when).slice(0, 100) };
});
const replay = (args) => reading(args, async (conn) => {
  const updates = [];
  let size = 0;
  conn.onUpdate = (u) => { const one = trim(u); size += JSON.stringify(one).length; if (size < 40_000_000) updates.push(one); };
  await conn.request('session/load', { sessionId: String(args.id), cwd: args.root, mcpServers: [] }, 180_000);
  await new Promise((resolve) => { setTimeout(resolve, 300); }); // the last lines may still be on their way
  return { updates, cut: size >= 40_000_000 };
});

// Only looks at what it offers. It starts in an empty folder, so it cannot pick anything up from a project.
async function models({ agent, command }) {
  const empty = path.join(HOME(), 'empty');
  await fs.mkdir(/* turbopackIgnore: true */ empty, { recursive: true, mode: 0o700 });
  const { conn, got } = await connect(agent, command, await fs.realpath(empty));
  const s = { options: got.configOptions || [], models: got.models };
  conn.stop();
  return { name: conn.name, images: conn.images, models: choices(s) };
}

const trim = (update) => JSON.parse(JSON.stringify(update, (k, v) => (k === '_meta' ? undefined : typeof v === 'string' && v.length > 120_000 ? clipMiddle(v, 120_000) : v)));

// Streams lines of JSON: {update}, {ask}, and one {end} or {error}. Closing the request cancels the turn. So does `leave`,
// and then whoever reads here still learns how the last steps ended.
function prompt({ key, agent, blocks }, { signal }) {
  const s = A.sessions.get(nameOf(key, agent));
  if (!s || s.conn.gone) throw new AccountError(s?.conn.gone || 'That agent is not running any more.', 'gone');
  if (s.turn) throw new AccountError(`${s.conn.name} is still busy with the message before.`, 'busy');
  if (!Array.isArray(blocks) || !blocks.length) throw new AccountError('There is nothing to send.');
  let cancel = () => {};
  const body = new ReadableStream({
    start(out) {
      const encoder = new TextEncoder();
      const asks = new Map();
      let asked = 0; // a number is never used twice, or an OK could reach another step than the one it was given for
      let open = true;
      const send = (data) => { if (open) { try { out.enqueue(encoder.encode(`${JSON.stringify(data)}\n`)); } catch { open = false; } } };
      let over;
      const turn = s.turn = {
        over: new Promise((resolve) => { over = resolve; }),
        send: (line) => send({ update: trim(line.update) }),
        ask(id, { toolCall, options }) { const n = String(++asked); asks.set(n, id); if (stopping) { turn.answer(n, null); return n; } send({ ask: { id: n, call: trim(toolCall || {}), options: (options || []).map((o) => ({ id: o.optionId, name: o.name, kind: o.kind })) } }); return n; },
        answer(n, option) { const id = asks.get(n); asks.delete(n); if (id !== undefined) s.conn.reply(id, { outcome: option ? { outcome: 'selected', optionId: option } : { outcome: 'cancelled' } }); },
      };
      let stopping = false;
      cancel = () => {
        if (stopping || s.turn !== turn) return;
        stopping = true;
        s.conn.notify('session/cancel', { sessionId: s.acp });
        for (const n of [...asks.keys()]) turn.answer(n, null);
        setTimeout(() => { if (s.turn === turn) drop(s, `${s.conn.name} did not stop when asked, so it was closed.`); }, 8000).unref();
      };
      turn.cancel = cancel;
      signal.addEventListener('abort', cancel, { once: true });
      s.conn.request('session/prompt', { sessionId: s.acp, prompt: blocks }).then(
        (res) => send({ end: res.stopReason || 'end_turn' }),
        (e) => send({ error: { message: e.message, code: e.code } }),
      ).finally(() => {
        s.turn = null;
        over();
        s.used = Date.now();
        signal.removeEventListener('abort', cancel);
        if (open) { open = false; try { out.close(); } catch { /* already closed */ } }
      });
      if (signal.aborted) cancel();
    },
    cancel() { cancel(); },
  });
  return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store, no-transform', 'X-Content-Type-Options': 'nosniff' } });
}

function answer({ key, agent, id, option }) {
  const s = A.sessions.get(nameOf(key, agent));
  s?.turn?.answer(String(id), typeof option === 'string' ? option : null);
  return { ok: Boolean(s?.turn) };
}
function leave({ key, agent }) {
  A.sessions.get(nameOf(key, agent))?.turn?.cancel();
  return { ok: true };
}
// Earlier steps of a session, for an agent to look things up in. Only your account can read the file, and it goes when
// the session is closed.
const logFile = (key) => path.join(HOME(), 'log', `${key}.md`);
async function log({ key, text }) {
  if (typeof text !== 'string' || text.length > 30_000_000) throw new AccountError('That log is not valid.');
  await fs.mkdir(/* turbopackIgnore: true */ path.dirname(logFile(key)), { recursive: true, mode: 0o700 });
  await fs.writeFile(/* turbopackIgnore: true */ logFile(key), text, { mode: 0o600 });
  return { path: WINDOWS ? logFile(key).replaceAll('\\', '/') : logFile(key) };
}

async function close({ key, agent }) {
  if (!agent) await fs.rm(/* turbopackIgnore: true */ logFile(key), { force: true });

  for (const s of [...A.sessions.values()]) if (agent ? s.name === nameOf(key, agent) : s.name.startsWith(`${key}|`)) drop(s);
  return { ok: true };
}

const WHAT = { list, models, sessions, replay, open, prompt, answer, leave, log, close };

// ---------- the one operation the page can call ----------

export async function agents({ what, ...args }, { signal, guarded, folder }) {
  if (!Object.hasOwn(WHAT, what)) throw new AccountError('Unknown request.');
  // Without the browser pass, any program on this computer could spend your plan through this port.
  if (what !== 'list' && !guarded && process.env.PLANARIA_TESTING !== '1') throw new AccountError('To use the agents on this computer, start the app with the planaria command. That way only this browser can use them.');
  if (['open', 'prompt', 'answer', 'leave', 'log', 'close'].includes(what) && !/^[a-z0-9]{6,40}$/.test(String(args.key))) throw new AccountError('That session is not valid.');
  if (['open', 'sessions', 'replay'].includes(what)) args.root = await folder(args.root);
  return WHAT[what](args, { signal });
}
