// Programs this app starts: with a clean environment, and never left behind.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { WINDOWS } from './system.js';
import * as windows from './windows.js';

// Survives hot reloads of this module in development.
export const G = (globalThis.__planaria ??= { running: new Set(), background: new Map(), hooked: false });

// In the desktop app (desktop/main.js) this server runs in Electron, which works like Node.js when it is told so. Only the
// script that is started that way may know: a project can hold Electron programs, and they would not open a window then.
export const IN_APP = Boolean(process.versions.electron);
const AS_NODE = 'ELECTRON_RUN_AS_NODE';
export const asNode = ([file, ...args]) => (IN_APP && file === process.execPath
  ? { argv: [file, '--import', `data:text/javascript,delete process.env.${AS_NODE}`, ...args], env: { [AS_NODE]: '1' } }
  : { argv: [file, ...args], env: {} });

// What the app's own server needs, a project's commands must not inherit.
const OWN_ENV = /^(ELECTRON_RUN_AS_NODE$|NEXT_|__NEXT|npm_|NODE_ENV$|NODE_OPTIONS$|NODE_PATH$|NODE_CHANNEL|PORT$|HOST$|HOSTNAME$|INIT_CWD$|TURBO|WATCHPACK|TRACE_|PLANARIA_|OLDPWD$|PWD$|SHLVL$|COLOR$|FORCE_COLOR$|_$)/i;
export function childEnv() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !OWN_ENV.test(k) && k.toUpperCase() !== 'PATH')); // on Windows it is called Path
  env.PATH = (process.env.PATH || '/usr/bin:/bin').split(path.delimiter).filter((d) => d && !/node_modules[\\/]\.bin[\\/]?$|node-gyp-bin[\\/]?$/.test(d)).join(path.delimiter);
  // On Windows a program is looked for in the current folder first, and Python writes in an old character set.
  if (WINDOWS) Object.assign(env, { NoDefaultCurrentDirectoryInExePath: '1', PYTHONIOENCODING: env.PYTHONIOENCODING || 'utf-8' });
  return { ...env, TERM: 'dumb', NO_COLOR: '1', PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', BROWSER: 'none' };
}

function descendants(pid) {
  const { stdout } = spawnSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8', timeout: 3000 });
  const children = new Map();
  for (const row of (stdout || '').split('\n')) {
    const [child, parent] = row.trim().split(/\s+/).map(Number);
    if (child) children.set(parent, [...(children.get(parent) || []), child]);
  }
  const all = [];
  for (const queue = [pid]; queue.length;) for (const c of children.get(queue.pop()) || []) { all.push(c); queue.push(c); }
  return all;
}

const signalOne = (pid, signal) => { try { process.kill(pid, signal); return true; } catch { return false; } };
const groupAlive = (pid) => signalOne(-pid, 0);

// Children that started their own group are found through ps, the rest through the group.
function killTree(pid, signal) {
  const extra = descendants(pid);
  signalOne(-pid, signal);
  for (const p of extra) signalOne(p, signal);
  return extra;
}
export function stopTree(pid) {
  if (WINDOWS) { windows.stopTree(pid); return; }
  const extra = killTree(pid, 'SIGTERM');
  setTimeout(() => { signalOne(-pid, 'SIGKILL'); for (const p of extra) signalOne(p, 'SIGKILL'); }, 1500).unref();
}

// Ends what a finished command has left running, and says whether there was anything.
export async function endRest(pid) {
  if (WINDOWS) return windows.endRest(pid);
  const left = groupAlive(pid);
  if (left) stopTree(pid);
  return left;
}
export const outcome = (pid, code, signal) => (WINDOWS ? windows.outcome(pid, code, signal) : { code, signal });

if (!G.hooked) {
  G.hooked = true;
  const killAll = () => { if (WINDOWS) windows.endAllNow(G.running); else for (const pid of G.running) killTree(pid, 'SIGKILL'); };
  process.on('exit', killAll);
  process.on('SIGHUP', () => { killAll(); process.exit(129); }); // the terminal window was closed
}

// If the server dies without a chance to clean up, this small watcher ends the command for it.
const WATCH = 'while kill -0 "$1" 2>/dev/null; do kill -0 "-$2" 2>/dev/null || exit 0; sleep 2; done; kill -TERM "-$2" 2>/dev/null; sleep 2; kill -KILL "-$2" 2>/dev/null';

// Runs a program in a process group of its own. A string is a command for bash, a list is started directly.
export function launch(cwd, given, { env: more = {}, input = 'ignore' } = {}) {
  const { argv: command, env: own } = typeof given === 'string' ? { argv: given } : asNode(given);
  const env = { ...more, ...own };
  if (WINDOWS) {
    const child = windows.launch(cwd, command, { env: { ...childEnv(), ...env }, input });
    if (child.pid) G.running.add(child.pid);
    return child;
  }
  const [file, args] = typeof command === 'string' ? ['/bin/bash', ['-lc', command]] : [command[0], command.slice(1)];
  const child = spawn(file, args, { cwd, env: { ...childEnv(), ...env }, detached: true, stdio: [input, 'pipe', 'pipe'] });
  if (child.pid) {
    G.running.add(child.pid);
    spawn('/bin/bash', ['-c', WATCH, 'planaria-watch', String(process.pid), String(child.pid)], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  }
  return child;
}
