// The planaria command, as people have it after an installation: start, stop, and an update while the old version runs.
// Part of the browser tests on the package. No browser opens, and nothing of your own installation is touched.
import { execFile, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import os from 'node:os';
import path from 'node:path';

const root = path.dirname(import.meta.dirname);
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

export async function theCommand(check) {
  const place = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'planaria-command-')));
  const [copy, home, project] = ['copy', 'home', 'my project'].map((name) => path.join(place, name));
  mkdirSync(project);
  for (const part of ['package.json', 'bin', 'dist']) cpSync(path.join(root, part), path.join(copy, part), { recursive: true });
  const port = await new Promise((resolve) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
  const env = { ...process.env, PLANARIA_TESTING: '1', PLANARIA_PORT: String(port), PLANARIA_HOME: home, PLANARIA_PASS: '' };
  const planaria = (...args) => new Promise((resolve) => { execFile(process.execPath, [path.join(copy, 'bin/planaria.mjs'), ...args], { env, timeout: 90_000 }, (error, out, err) => resolve({ code: error ? error.code ?? 'late' : 0, text: `${out}${err}`.trim() })); });
  const pid = () => Number(existsSync(path.join(home, 'server.pid')) && readFileSync(path.join(home, 'server.pid'), 'utf8').split('\n')[0]);
  const alive = (id) => { try { process.kill(id, 0); return true; } catch { return false; } };
  const answers = () => new Promise((resolve) => { get(`http://127.0.0.1:${port}/`, (res) => { res.destroy(); resolve(true); }).on('error', () => resolve(false)); });
  const local = (body) => fetch(`http://localhost:${port}/api/local`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Planaria': '1', 'X-Planaria-Pass': readFileSync(path.join(home, 'server.pass'), 'utf8') }, body: JSON.stringify(body) }).then((r) => r.json());
  const update = (n) => writeFileSync(path.join(copy, 'dist/BUILD_ID'), `version ${n}`); // what an installation over the old one changes
  const said = (name, got, ...checks) => check(checks.every(Boolean) ? name : `${name}  ->  ${JSON.stringify(got).slice(0, 700)}`, checks.every(Boolean));
  try {
    const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    let got = [await planaria('--version'), await planaria('status'), await planaria('stop')];
    said('command: it tells its version, and that nothing runs yet', got, got[0].text === version, got[1].text === 'Not running.', got[2].text === 'It was not running.');
    got = [await planaria('nothing-there'), await planaria('--wrong')];
    said('command: what it does not know is refused', got, got[0].code === 1 && /is not a folder/.test(got[0].text), got[1].code === 2 && /planaria \[folder\]/.test(got[1].text));

    const other = createServer((_, res) => res.end('another program')); await new Promise((r) => { other.listen(port, '127.0.0.1', r); });
    got = await planaria(project);
    said('command: a page of another program on this port is never opened', got, got.code === 1 && /already used by something/.test(got.text), !got.text.includes('Open http'));
    await new Promise((r) => { other.close(r); other.closeAllConnections(); });

    got = await planaria(project);
    const first = pid();
    const link = /^Open (http\S+)$/m.exec(got.text)?.[1];
    const parts = new URLSearchParams(link?.split('#')[1]);
    said('command: it opens a folder, with a code that works once', got, got.code === 0, link?.startsWith(`http://localhost:${port}/#`), parts.get('folder') === project.replaceAll('\\', '/'), parts.get('code')?.length > 10, (await planaria('status')).text === `Running at http://localhost:${port}`);
    got = await planaria(project);
    said('command: the server that runs is used again', got, got.code === 0, pid() === first, !/version/.test(got.text));

    update(2);
    got = await planaria(project);
    const second = pid();
    said('command: after an update the new version takes over by itself', got, /has taken its place/.test(got.text), /^Open http/m.test(got.text), second !== first && alive(second) && !alive(first));

    const { id } = await local({ op: 'start', root: project, command: 'echo begun; sleep 300', wait: 500 });
    update(3);
    got = [await planaria(project), await local({ op: 'output', id })];
    said('command: but not while something is at work in the old one', got, /planaria restart/.test(got[0].text), pid() === second, got[1].running);
    got = await planaria('restart');
    const third = pid();
    said('command: a restart ends that and brings the new version', got, got.text === `Running at http://localhost:${port}`, third !== second && !alive(second), !(await local({ op: 'procs' })).procs.length);

    // A page that is open, and holds a connection, must not keep the old server alive.
    const page = spawn(process.execPath, ['-e', `const h = require('http'); const a = new h.Agent({ keepAlive: true }); const go = () => h.get({ host: '127.0.0.1', port: ${port}, path: '/', agent: a }, (r) => r.resume().on('end', () => setTimeout(go, 200))).on('error', () => process.exit()); go();`], { stdio: 'ignore' });
    await sleep(500);
    const began = Date.now();
    got = await planaria('stop');
    const took = Date.now() - began;
    const free = !await answers();
    page.kill();
    said('command: after a stop it is gone, and can start again at once', [got, took, free], got.text === 'Stopped.', free && !alive(third), took < 9000, (await planaria(project)).code === 0 && alive(pid()));
    got = [await planaria('stop'), await planaria('status'), await planaria('log')];
    said('command: and in the end nothing runs any more', got, got[0].text === 'Stopped.', got[1].text === 'Not running.', got[2].code === 0);
  } catch (e) { check(`command: ${e.stack}`, false); } finally {
    if (pid()) await planaria('stop');
    try { rmSync(place, { recursive: true, force: true, maxRetries: 10 }); } catch (e) { console.log(`${place} could not be deleted: ${e.code}`); }
  }
}

// On its own:   node testing/command.mjs
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  let wrong = 0;
  await theCommand((name, ok) => { console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`); if (!ok) wrong++; });
  process.exit(wrong ? 1 : 0);
}
