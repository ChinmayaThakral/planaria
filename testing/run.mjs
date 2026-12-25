// Runs the browser tests from start to finish:   npm test
// Needs a production build (npm run build), Python 3, and Playwright (npm install --no-save playwright).
// With PLANARIA_DIST=1 it tests the package that people install instead (npm run package), and with
// PLANARIA_BROWSER=firefox or webkit it uses the engine of Firefox or Safari. With PLANARIA_APP=<the program of the
// desktop app> it tests the server inside of that app, which runs in Electron. For its window there is desktop.mjs.
// Everything happens on port 8767 with a pretend model, so your own sessions and money are never touched.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { get } from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { theCommand } from './command.mjs';
import { twoWindows } from './two.mjs';

const here = import.meta.dirname;
const root = path.dirname(here);
const MOCK = 8768;
const shots = process.env.PLANARIA_SHOTS;

const WINDOWS = process.platform === 'win32';
const packaged = Boolean(process.env.PLANARIA_DIST);
const program = process.env.PLANARIA_APP && path.resolve(process.env.PLANARIA_APP);
const inside = program && path.join(path.dirname(program), WINDOWS ? 'resources' : '../Resources', 'app/dist/server.js');
if (program && !existsSync(inside)) { console.error(`${inside} is not there. Run "npm run package && node desktop/build.mjs --app" first.`); process.exit(2); }
if (!program && !existsSync(path.join(root, packaged ? 'dist' : '.next', 'BUILD_ID'))) { console.error(`Run "npm run ${packaged ? 'package' : 'build'}" first.`); process.exit(2); }
const engine = process.env.PLANARIA_BROWSER || 'chromium';
let launcher;
for (const base of [import.meta.url, ...(process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean).map((p) => `${p}/`)]) {
  try { launcher = createRequire(base)('playwright')[engine]; break; } catch { /* try the next place */ }
}
if (!launcher) { console.error(`Playwright is not installed. Run "npm install --no-save playwright && npx playwright install ${engine}", or run the tests by hand as the README explains.`); process.exit(2); }

const children = [];
const start = (cmd, args, env = {}) => { const c = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'], detached: !WINDOWS }); children.push(c); return c; };
const serve = (env, port = 8767) => start(program || process.execPath, program ? [inside] : packaged ? ['dist/server.js'] : ['scripts/next.mjs', 'start', '-H', '127.0.0.1', '-p', String(port)], { HOSTNAME: '127.0.0.1', PORT: String(port), NODE_ENV: 'production', ...(program && { ELECTRON_RUN_AS_NODE: '1' }), ...env });
const end = (c) => { try { if (WINDOWS) spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); else process.kill(-c.pid, 'SIGTERM'); } catch { /* already gone */ } };
const stop = () => children.forEach(end);
const history = mkdtempSync(path.join(os.tmpdir(), 'planaria-history-')); // stands in for your home folder, where Claude Code keeps its sessions
process.on('exit', () => { stop(); try { rmSync(history, { recursive: true, force: true, maxRetries: 10 }); } catch (e) { console.log(`${history} could not be deleted: ${e.code}`); } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
// Not with fetch, which can end the whole program while a server stops (see bin/planaria.mjs).
const answers = (url) => new Promise((resolve) => { get(url, (res) => { res.destroy(); resolve(true); }).on('error', () => resolve(false)); });
const up = async (url) => { for (let i = 0; i < 100; i++) { if (await answers(url)) return; await new Promise((r) => { setTimeout(r, 200); }); } throw new Error(`${url} did not start`); };

start(WINDOWS ? 'python' : 'python3', ['-I', path.join(here, 'mock_server.py'), String(MOCK)], { PLANARIA_HISTORY: history, TMPDIR: history, TEMP: history, TMP: history });
const TESTING = { PLANARIA_TESTING: '1', PLANARIA_HISTORY: history, PLANARIA_HOME: path.join(history, 'home'), PLANARIA_CHATGPT_AUTH: `http://127.0.0.1:${MOCK}/chatgpt`, PLANARIA_CHATGPT_API: `http://127.0.0.1:${MOCK}/plan`, PLANARIA_SEARCH_URL: `http://127.0.0.1:${MOCK}/search`, OLLAMA_HOST: `127.0.0.1:${MOCK}`, NEXT_TELEMETRY_DISABLED: '1' };
const app = serve(TESTING);
await up(`http://127.0.0.1:${MOCK}/log`);
await up('http://127.0.0.1:8767/');

const browser = await launcher.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const problems = [];
const DROPPED = /Failed to load resource|ERR_|Cross-Origin Request Blocked.*did not succeed|restricted network port/; // a connection that a test cut off, in the words of each browser
const watch = (p) => p.on('request', (r) => { if (!/^(http:\/\/(localhost|127\.0\.0\.1):|blob:|data:)/.test(r.url())) problems.push(`This left the computer: ${r.url()}`); });
watch(page);
page.on('pageerror', (e) => problems.push(e.message));
let planned = 0; // errors that a test causes, to see that the page stays whole
page.on('console', (m) => { const t = m.text(); if (/^(pass|FAIL) |tests passed$/.test(t)) console.log(t); else if (t === 'the next error is on purpose') planned++; else if (m.type() === 'error' && !DROPPED.test(t)) { if (planned) planned--; else problems.push(t); } });
const runner = readFileSync(path.join(here, 'runner.js'), 'utf8');
const only = process.argv[2] ? `window.__planariaOnly = new RegExp(${JSON.stringify(process.argv[2])}, 'i');` : '';
// Before anything of the app runs: it asks for its models as soon as the page opens, and that must reach the pretend
// service. The frames in the page are left alone.
await page.addInitScript({ content: `if (window === window.top) {\n${only}\n${runner}\n}` });
// A busy computer takes its time with the first page. Once in many runs a browser never finishes it, so there is a second try.
await page.goto('http://localhost:8767/', { timeout: 45_000 }).catch((e) => { console.log(`the first page did not load, once more: ${e.message.split('\n')[0]}`); return page.goto('http://localhost:8767/', { timeout: 60_000 }); });
const limit = Date.now() + 15 * 60_000;
let result;
for (;;) {
  await new Promise((r) => { setTimeout(r, 300); });
  result = await page.evaluate(() => window.__planariaTests && { done: window.__planariaTests.done, results: window.__planariaTests.results, current: window.__planariaTests.current }).catch(() => null);
  if (result?.done || Date.now() > limit) break;
}
if (shots) await page.screenshot({ path: shots });
const failed = (result?.results || []).filter((r) => !r.pass);
const check = (name, ok) => { console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`); if (!ok) failed.push(name); };
if (!process.argv[2] || /two windows/i.test(process.argv[2])) {
  // The desktop app and the command each have a server and a port, and share only the copies on disk.
  const port = await new Promise((resolve) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  serve(TESTING, port);
  await up(`http://127.0.0.1:${port}/`);
  await page.close();
  await twoWindows(browser, check, watch, port, path.join(history, 'home', 'sessions'));
}
if (!process.argv[2] || /pass/i.test(process.argv[2])) await withPass();
if (packaged && !program && (!process.argv[2] || /command:/i.test(process.argv[2]))) await theCommand(check);
await browser.close();
if (!result?.done) console.log(`The tests did not finish. Last one: ${result?.current}`);
if (problems.length) console.log(`Page errors:\n${problems.join('\n')}`);
process.exit(result?.done && !failed.length && !problems.length ? 0 : 1);

// The same server once more, started with a secret pass the way the planaria command does it.
async function withPass() {
  const pass = randomBytes(24).toString('base64url');
  end(app);
  for (let i = 0; i < 300 && await answers('http://127.0.0.1:8767/'); i++) await new Promise((r) => { setTimeout(r, 100); });
  serve({ PLANARIA_PASS: pass, NEXT_TELEMETRY_DISABLED: '1' });
  await up('http://127.0.0.1:8767/');
  const post = (body, headers = {}) => fetch('http://localhost:8767/api/local', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Planaria': '1', ...headers }, body: JSON.stringify(body) });
  check('with a pass set, other programs on this computer are refused', (await post({ op: 'procs' })).status === 403 && (await post({ op: 'procs' }, { 'X-Planaria-Pass': 'wrong' })).status === 403 && (await post({ op: 'code' })).status === 403);
  const { code } = await (await post({ op: 'code' }, { 'X-Planaria-Pass': pass })).json();
  const visit = async (address) => { const p = await (await browser.newContext()).newPage(); watch(p); await p.goto(address); await p.getByTestId('app').waitFor(); await p.waitForTimeout(800); const locked = await p.getByTestId('locked').count(); return { locked: locked > 0, url: p.url() }; };
  check('a browser that was opened by hand is told how to get in', (await visit('http://localhost:8767/')).locked);
  const first = await visit(`http://localhost:8767/#code=${code}`);
  check('the one-time code lets a browser in and leaves the address bar', !first.locked && !first.url.includes(code));
  check('the code works only once', (await visit(`http://localhost:8767/#code=${code}`)).locked);
}
