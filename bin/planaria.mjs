#!/usr/bin/env node
// Opens Planaria on a folder:   planaria .
// Starts the local server first if it is not running yet. The package brings its own finished build. Where that is
// missing, or the code was changed since, the app is installed and built here the first time.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TESTING = process.env.PLANARIA_TESTING === '1'; // set by the tests only: another port, and no browser opens
const PORT = (TESTING && Number(process.env.PLANARIA_PORT)) || 8766;
const URL_ = `http://localhost:${PORT}`;
const USAGE = `planaria [folder]      open a folder (without one: just open the app)
planaria -w [folder]   the same, in a window of its own (Chrome, Edge or Brave)
planaria stop          stop the server and everything it started
planaria restart       stop it and start it again
planaria status        is it running?
planaria log           show the last lines the server wrote`;

const APP = path.dirname(path.dirname(realpathSync(fileURLToPath(import.meta.url))));
const HOME = process.env.PLANARIA_HOME || path.join(homedir(), '.planaria');
const PID = path.join(HOME, 'server.pid');
const LOG = path.join(HOME, 'server.log');
// Only a browser that this command opened may use the server. Other accounts, containers and sandboxed apps on this
// computer can reach the port too, but they cannot read this file.
const PASS = path.join(HOME, 'server.pass');
const WINDOWS = process.platform === 'win32';
const SYSTEM32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');

const fail = (text) => { console.error(`planaria: ${text}`); process.exit(1); };
const read = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
const tail = (n) => read(LOG).trimEnd().split('\n').slice(-n).join('\n');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const has = (command) => spawnSync('sh', ['-c', 'command -v "$1"', 'sh', command], { stdio: 'ignore' }).status === 0;

const commandOf = (pid) => (WINDOWS
  ? execFileSync(path.join(SYSTEM32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`], { windowsHide: true })
  : execFileSync('ps', ['-o', 'command=', '-p', String(pid)])).toString();
// The number of our server. Only a process that really is one counts, not whatever got the same number later.
function ours() {
  const pid = Number(read(PID).split('\n')[0]);
  if (!Number.isInteger(pid) || pid < 2) return 0;
  try { process.kill(pid, 0); return /next-server|next\/dist|server\.js/.test(commandOf(pid)) ? pid : 0; } catch { return 0; }
}
// Not with fetch: on a Mac, some versions of Node end the whole program when a server hangs up right after the
// connection, for example while it stops (github.com/nodejs/undici/issues/5544).
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const answers = (url = URL_) => new Promise((resolve) => {
  get(`${url}/`, { timeout: 2000 }, (res) => { res.destroy(); resolve(true); }).on('timeout', function late() { this.destroy(); }).on('error', () => resolve(false));
});

const newest = (file) => {
  const s = statSync(file, { throwIfNoEntry: false });
  if (!s) return 0;
  return s.isDirectory() ? Math.max(0, ...readdirSync(file).map((name) => newest(path.join(file, name)))) : s.mtimeMs;
};
const inApp = (...parts) => path.join(APP, ...parts);
const code = Math.max(...['app', 'components', 'lib', 'public', 'next.config.mjs', 'proxy.js'].map((x) => newest(inApp(x))));
const ready = existsSync(inApp('dist/server.js')) && code <= newest(inApp('dist/BUILD_ID'));
const version = () => `${APP} ${read(inApp(ready ? 'dist/BUILD_ID' : '.next/BUILD_ID')).trim()}`;

function build() {
  const [program, ...first] = WINDOWS ? [process.execPath, path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')] : ['npm'];
  const npm = (...args) => spawnSync(program, [...first, ...args], { cwd: APP, encoding: 'utf8', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
  if (!code) fail('this copy has neither a finished build nor its source.');
  if (!existsSync(inApp('node_modules/next'))) {
    console.log('Installing the three packages it needs…');
    const got = npm('ci', '--no-audit', '--no-fund', '--include=dev');
    if (got.status) fail(`the packages could not be installed.\n${(got.stderr || got.error?.message || '').slice(-3000)}`);
  }
  if (code <= newest(inApp('.next/BUILD_ID'))) return;
  console.log('Building…');
  const got = npm('run', 'build');
  if (got.status) fail(`the build failed.\n${`${got.stdout}${got.stderr}`.slice(-3000)}`);
}

async function start() {
  if (!ready) build();
  if (!read(PASS)) writeFileSync(PASS, randomBytes(32).toString('base64url'), { mode: 0o600 });
  chmodSync(PASS, 0o600);
  rmSync(LOG, { force: true });
  const log = openSync(LOG, 'a', 0o600);
  const args = ready ? ['server.js'] : ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(PORT)];
  const child = spawn(process.execPath, args, {
    cwd: ready ? inApp('dist') : APP, detached: true, stdio: ['ignore', log, log], windowsHide: true,
    env: { ...process.env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(PORT), NEXT_TELEMETRY_DISABLED: '1', PLANARIA_PASS: read(PASS) },
  });
  closeSync(log);
  child.unref();
  writeFileSync(PID, `${child.pid}\n${version()}\n`, { mode: 0o600 });
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null || child.signalCode) fail(`the server did not start.\n${tail(20)}`);
    if (await answers()) return;
    await sleep(100);
  }
  fail('the server did not answer. See: planaria log');
}

// It is over when the server is really gone, because the next one needs its port.
async function stop(pid) {
  process.kill(pid);
  rmSync(PID, { force: true });
  for (let i = 0; i < 100 && alive(pid); i++) await sleep(50);
  if (alive(pid)) process.kill(pid, 'SIGKILL');
}
const ask = (op) => fetch(`${URL_}/api/local`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Planaria': '1', 'X-Planaria-Pass': read(PASS) }, body: JSON.stringify({ op }) }).then((r) => r.json()).catch(() => ({}));
// After an update the old server is still there, without the files it came with, so its pages would be broken. When no
// command and no agent is at work in it, this one takes its place.
async function takeOver(pid) {
  const { busy } = await ask('procs');
  if (busy !== 0) { console.log('Another version is still running and may be at work. To switch to this one: planaria restart'); return; }
  await stop(pid);
  await start();
  console.log('Another version was still running. This one has taken its place.');
}

// The browser gets a code that works once, not the pass itself, because other programs can see the address.
async function address(folder) {
  const { code } = await ask('code');
  // The app asks before it opens the folder, because a link on a website could look the same.
  const parts = [code && `code=${code}`, folder && `folder=${encodeURIComponent(WINDOWS ? folder.replaceAll('\\', '/') : folder)}`].filter(Boolean);
  return `${URL_}/${parts.length ? `#${parts.join('&')}` : ''}`;
}

function open(url, window) {
  if (TESTING) { console.log(`Open ${url}`); return true; }
  const run = (command, ...args) => spawnSync(command, args, { stdio: 'ignore' }).status === 0;
  if (process.platform === 'darwin') {
    if (window) {
      for (const browser of ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium']) if (run('open', '-Ra', browser)) return run('open', '-na', browser, '--args', `--app=${url}`);
      console.log('No Chrome, Edge or Brave found, so it opens in your usual browser.');
    }
    if (run('open', url)) return true;
  } else if (WINDOWS) {
    if (window) {
      const { ProgramFiles, 'ProgramFiles(x86)': older, LOCALAPPDATA } = process.env;
      const files = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'].flatMap((name) => [ProgramFiles, older, LOCALAPPDATA].filter(Boolean).map((dir) => path.join(dir, name)));
      const browser = files.find((file) => existsSync(file));
      if (browser) { spawn(browser, [`--app=${url}`], { detached: true, stdio: 'ignore' }).on('error', () => console.log(`Open ${url}`)).unref(); return true; }
      console.log('No Chrome, Edge or Brave found, so it opens in your usual browser.');
    }
    if (run(path.join(SYSTEM32, 'rundll32.exe'), 'url.dll,FileProtocolHandler', url)) return true;
  } else for (const command of ['wslview', 'xdg-open']) if (has(command) && run(command, url)) return true;
  console.log(`Open ${url}`);
  return false;
}

// Something else on this port would look like the app to your browser, so it is never opened.
async function free() {
  if (await answers() || await answers(`http://127.0.0.1:${PORT}`)) fail(`port ${PORT} is already used by something this command did not start. Close that first.`);
}

const args = process.argv.slice(2);
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 20 || (major === 20 && minor < 9)) fail(`this needs Node.js 20.9 or newer, and you have ${process.version}`);
mkdirSync(HOME, { recursive: true, mode: 0o700 });
const window = ['-w', '--window'].includes(args[0]) && Boolean(args.shift());
const pid = ours();

if (['-h', '--help', 'help'].includes(args[0])) console.log(USAGE);
else if (['-v', '--version'].includes(args[0])) console.log(JSON.parse(read(inApp('package.json'))).version);
else if (args[0] === 'stop') {
  if (pid) await stop(pid);
  console.log(pid ? 'Stopped.' : 'It was not running.');
} else if (args[0] === 'restart') {
  if (pid) await stop(pid);
  await free();
  await start();
  console.log(`Running at ${URL_}`);
} else if (args[0] === 'status') console.log(pid && await answers() ? `Running at ${URL_}` : 'Not running.');
else if (args[0] === 'log') console.log(tail(40) || 'Nothing logged yet.');
else if (args[0]?.startsWith('-')) { console.error(USAGE); process.exit(2); } else {
  const folder = args[0] && statSync(args[0], { throwIfNoEntry: false })?.isDirectory() ? realpathSync(args[0]) : '';
  if (args[0] && !folder) fail(`${args[0]} is not a folder`);
  if (!pid) {
    await free();
    await start();
  } else if (read(PID).split('\n')[1] !== version()) await takeOver(pid);
  open(await address(folder), window);
}
