// Opens the finished desktop app and uses it:   node desktop/build.mjs --app && node testing/desktop.mjs [the program]
// Needs Playwright, like the other tests. The app gets an empty home folder and a port of its own, so your
// sessions are never touched, and no window is shown unless you set CI=1. One check downloads from npm.
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const root = path.dirname(import.meta.dirname);
const WINDOWS = process.platform === 'win32';
const program = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'release', `${process.platform}-${process.arch}`, WINDOWS ? 'Planaria.exe' : 'Planaria.app/Contents/MacOS/Planaria');
if (!existsSync(program)) { console.error(`${program} is not there. Run "npm run package && node desktop/build.mjs --app" first.`); process.exit(2); }
let electron;
for (const from of [import.meta.url, ...(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean).map((p) => `${p}/`)]) { try { electron = createRequire(from)('playwright')._electron; break; } catch { /* try the next place */ } }
if (!electron) { console.error('Playwright is not installed. Run "npm install --no-save playwright".'); process.exit(2); }

// Playwright looks into every script context of the app, and one that is gone by then would end this program.
process.on('unhandledRejection', (e) => { if (!/Cannot find context/.test(e?.message)) throw e; });

const PORT = 8779;
const base = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'planaria-desktop-')));
const slashes = (p) => p.replaceAll('\\', '/');
const folder = (name) => { const dir = path.join(base, name); mkdirSync(dir, { recursive: true }); return dir; };
const NAME = 'first pr\u00fcfung \u8ba1\u5212'; // people have such names, and Windows has its own ideas about them
const [home, data, one, two, bin] = ['home', 'data', NAME, 'second', 'bin'].map(folder);
writeFileSync(path.join(one, 'notes.txt'), 'hello from the disk\n');
// Stands in for Claude Code, so that its connector is fetched and started. It cannot do more than say its version.
if (WINDOWS) writeFileSync(path.join(bin, 'claude.cmd'), '@echo 9.9.9\r\n'); else { writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\necho 9.9.9\n'); chmodSync(path.join(bin, 'claude'), 0o755); }
const system = WINDOWS ? [`${process.env.SystemRoot}\\System32`, process.env.SystemRoot, 'C:\\Program Files\\Git\\cmd'] : ['/usr/bin', '/bin', '/usr/sbin', '/sbin'];
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(PATH|NODE_|npm_|ELECTRON|PLANARIA|CLAUDE)/i.test(k))), PATH: [bin, ...system].join(path.delimiter), HOME: home, ZDOTDIR: home, PLANARIA_HOME: path.join(home, '.planaria'), PLANARIA_PORT: String(PORT), PLANARIA_HIDDEN: process.env.CI ? '' : '1' };
const args = (...more) => [`--user-data-dir=${data}`, ...more];

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (check, what, ms = 15_000) => { for (const end = Date.now() + ms; ;) { const got = await check(); if (got) return got; if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`); await wait(60); } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const open = () => new Promise((resolve) => { const line = connect({ port: PORT, host: '127.0.0.1' }).on('connect', () => { line.destroy(); resolve(true); }).on('error', () => resolve(false)); });
const same = (got, want, what) => { if (got !== want) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };
const has = (text, part, what) => { if (!String(text).includes(part)) throw new Error(`${what}: ${JSON.stringify(part)} not in ${JSON.stringify(String(text).slice(0, 700))}`); };

let failed = 0;
const test = async (name, job) => {
  const began = Date.now();
  let why = '';
  try { await job(); } catch (e) { why = e.message; failed++; }
  console.log(`${why ? 'FAIL' : 'pass'}  ${name} (${Date.now() - began} ms)${why ? `  ->  ${why}` : ''}`);
};

let app; let page; let main = 0; const left = []; const errors = [];
const see = (id) => page.getByTestId(id);
async function start(...more) {
  app = await electron.launch({ executablePath: program, args: args(...more), env, cwd: home, timeout: 30_000 });
  main = await app.evaluate(() => process.pid); // not app.process(), which is a shell around it on Windows
  page = await app.firstWindow();
  page.setDefaultTimeout(10_000);
  page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${PORT}/`) && !/^(blob|data):/.test(r.url())) left.push(r.url()); });
  page.on('pageerror', (e) => errors.push(e.message));
  // Nothing may really open while this runs, and nobody is there to answer.
  await app.evaluate(({ shell, dialog }) => {
    globalThis.outside = []; globalThis.asked = []; globalThis.answer = 1;
    shell.openExternal = async (url) => { globalThis.outside.push(url); };
    dialog.showOpenDialog = async () => ({ filePaths: [globalThis.pick].filter(Boolean) });
    dialog.showMessageBox = async (_, about) => { globalThis.asked.push(about.message); return { response: 0 }; };
    dialog.showMessageBoxSync = (_, about) => { globalThis.asked.push(about.message); return globalThis.answer; };
  });
  await see('app').waitFor({ timeout: 40_000 });
}
const local = (op, given = {}) => page.evaluate(async ([o, a]) => { const res = await fetch('/api/local', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Planaria': '1', 'X-Planaria-Pass': JSON.parse(localStorage.getItem('planaria:pass')) }, body: JSON.stringify({ op: o, ...a }) }); return res.text(); }, [op, given]);
const command = async (text, where = one) => { const got = (await local('run', { root: where, command: text })).trim().split('\n').map((l) => JSON.parse(l)); return got.map((x) => x.out || '').join('').trim() || JSON.stringify(got); };
const server = () => app.evaluate(() => process._getActiveHandles().find((h) => h.spawnfile && h.connected)?.pid);
const pill = (name) => until(async () => (await see('pill-folder').innerText()).includes(name), `the folder ${name}`);

await test('the app opens with access to files, and with the folder it was given', async () => {
  await start(one);
  await pill(NAME);
  same(await see('locked').count(), 0, 'locked');
  same(await see('dialog').count(), 0, 'questions');
  same(page.url(), `http://localhost:${PORT}/`, 'address');
  same(JSON.parse(await local('read', { root: one, path: 'notes.txt' })).text, 'hello from the disk\n', 'a file');
});
await test('commands run, and know nothing of Electron', async () => {
  same(await command('echo "in $(basename "$PWD")"; env | cut -d= -f1 | grep -ciE "electron|planaria"'), `in ${NAME}\n0`, 'output');
});
await test('npm and a connector work without Node.js', async () => {
  const got = await local('agent', { what: 'models', agent: 'claude' });
  if (process.env.PLANARIA_TALK) console.log(`      ${got.slice(0, 600)}`);
  has(await command(`cat "${slashes(home)}/.planaria/agents/"claude-*/node_modules/@agentclientprotocol/claude-agent-acp/package.json | head -3`), 'claude-agent-acp', 'the connector on disk');
  if (/could not be downloaded|was not found|not installed|Unknown/i.test(got)) throw new Error(got.slice(0, 600));
});
await test('a folder is picked in the window of the system', async () => {
  await app.evaluate((_, pick) => { globalThis.pick = pick; }, two);
  await see('pill-folder').click();
  await see('open-folder').click();
  await pill('second');
});
await test('the menu reaches the page', async () => {
  await app.evaluate(({ Menu }) => { const all = (menu) => menu.items.flatMap((i) => [i, ...(i.submenu ? all(i.submenu) : [])]); all(Menu.getApplicationMenu()).find((i) => i.label.startsWith('Settings')).click(); });
  await see('agents').waitFor();
  has(await see('kept').innerText(), 'This app keeps', 'texts speak of the app');
  await page.keyboard.press('Escape');
});
await test('links open in the browser, and the window stays where it is', async () => {
  await page.evaluate(() => { window.open('https://example.com/one'); });
  // Playwright now waits for a page that never comes, until the app opens a folder in the next test.
  await page.evaluate(() => { window.location.href = 'https://example.com/two'; });
  await page.evaluate(() => { window.open('file:///etc/hosts'); });
  await wait(500);
  same(JSON.stringify(await app.evaluate(() => globalThis.outside)), '["https://example.com/one","https://example.com/two"]', 'opened outside');
  same(page.url(), `http://localhost:${PORT}/`, 'address');
  same(app.windows().length, 1, 'windows');
});
await test('opening the app again with a folder uses the window that is there', async () => {
  const again = spawn(program, args(one), { env, stdio: 'ignore' });
  await new Promise((resolve) => { again.on('exit', resolve); });
  await pill(NAME);
  same(app.windows().length, 1, 'windows');
});
await test('a server that stops is started again, and the page goes on', async () => {
  const pid = await server();
  process.kill(pid, 'SIGKILL');
  await until(async () => (await app.evaluate(() => globalThis.asked)).some((t) => /has stopped/.test(t)), 'the question');
  await until(async () => { const now = await server(); return now && now !== pid && await open(); }, 'another server');
  same(await until(() => command('echo still here').catch(() => ''), 'an answer'), 'still here', 'output');
});
const close = () => app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => {});
await test('while a reply is written, closing asks first', async () => {
  await page.evaluate(() => { globalThis.busy = (e) => e.preventDefault(); addEventListener('beforeunload', globalThis.busy); });
  await see('composer-input').click();
  await close();
  await until(async () => (await app.evaluate(() => globalThis.asked)).some((t) => /still being written/.test(t)), 'the question');
  same(await command('echo open'), 'open', 'the app goes on');
});
await test('what is left running ends with the app, and the next start goes on where you were', async () => {
  const beat = path.join(one, 'beat.txt'); // written again and again, as long as it runs
  has(await local('start', { root: one, command: "bash -c 'while sleep 0.2; do date > beat.txt; done' & wait" }), '"running":true', 'a background program');
  await until(() => existsSync(beat), 'the background program');
  const pids = [await server(), main];
  await app.evaluate(() => { globalThis.answer = 0; });
  await close();
  await until(() => !pids.some(alive), 'the app and its server to end');
  same(await open(), false, 'the port');
  await until(async () => { rmSync(beat, { force: true }); await wait(800); return !existsSync(beat); }, 'the background program to end');
  await start();
  await pill(NAME);
  same(await see('locked').count(), 0, 'locked');
});
await test('it closes without a question when Windows shuts down', async () => {
  await page.evaluate(() => { addEventListener('beforeunload', (e) => e.preventDefault()); }); // as while a reply is written
  await see('composer-input').click();
  const pids = [await server(), main];
  await app.evaluate(({ BrowserWindow }) => { globalThis.answer = 1; BrowserWindow.getAllWindows()[0].emit('session-end', {}); }).catch(() => {}); // it may be gone before it answers
  await until(() => !pids.some(alive), 'the app and its server to end');
  await start();
});
await test('it closes without a question when an installer asks for that', async () => {
  await page.evaluate(() => { addEventListener('beforeunload', (e) => e.preventDefault()); });
  await see('composer-input').click();
  const pids = [await server(), main];
  const ask = () => new Promise((resolve) => { spawn(program, args('--quit'), { env, stdio: 'ignore' }).on('exit', resolve); });
  same(await ask(), 0, 'its answer');
  await until(() => !pids.some(alive), 'the app and its server to end');
  same(await ask(), 0, 'its answer when none is open');
  same(await open(), false, 'the port');
  await start();
});
await test('the server ends too when the app is killed', async () => {
  const pid = await server();
  process.kill(main, 'SIGKILL');
  await until(() => !alive(pid), 'the server to end');
  await until(async () => !await open(), 'the port to be free');
});
await test('another program on the port is never opened as the app', async () => {
  let [called, asked] = [0, 0];
  const other = createServer((_, res) => { asked++; res.end('<title>not Planaria</title>'); }).on('connection', () => { called++; });
  await new Promise((resolve, reject) => { other.on('error', reject).listen(PORT, '127.0.0.1', resolve); });
  const mine = folder('other data');
  const child = spawn(program, [`--user-data-dir=${mine}`], { env: { ...env, PLANARIA_HIDDEN: '1' }, stdio: ['ignore', 'ignore', 'pipe'] }); // Playwright cannot hold a window that stays empty
  let said = '';
  child.stderr.on('data', (d) => { said += d; });
  try { await until(() => !alive(child.pid), 'the app to end'); } finally { child.kill('SIGKILL'); await new Promise((resolve) => { other.close(resolve); other.closeAllConnections(); }); }
  has(said, `Another program on this computer uses port ${PORT}`, 'the message');
  same(Boolean(called) && asked, 0, 'questions to that program');
  same(existsSync(path.join(mine, 'server.log')), false, 'a server was started');
});
await test('nothing left this computer, and the page had no errors', () => { same(left.join('\n'), '', 'requests'); same(errors.join('\n'), '', 'errors'); });

if (failed) { try { console.log(`--- the server said last ---\n${readFileSync(path.join(data, 'server.log'), 'utf8').slice(-1500)}`); } catch { /* it said nothing */ } }
if (main && alive(main)) process.kill(main, 'SIGKILL');
await wait(300);
try { rmSync(base, { recursive: true, force: true, maxRetries: 10 }); } catch (e) { console.log(`${base} could not be deleted: ${e.code}`); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
