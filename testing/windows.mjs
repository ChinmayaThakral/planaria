// What only a real Windows can show, without a browser:   node testing/windows.mjs
// The browser tests (npm test) run on Windows too. These look closer: at the shell, at ending programs with everything
// they started, and at names and folders that mean something else than they say.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (check, ms = 8000) => { for (const end = Date.now() + ms; ;) { if (await check()) return true; if (Date.now() > end) return false; await wait(50); } };

// Part of a test below: a server that starts a command, tells its numbers, and is then ended without a warning.
if (process.argv[2] === 'serve') {
  const { launch } = await import('../lib/server/processes.js');
  const child = launch(process.argv[3], 'node -e "console.log(process.pid); setInterval(() => {}, 1000)"');
  child.stdout.on('data', (d) => process.stdout.write(`${child.pid} ${d}`));
  await new Promise(() => {});
}
if (process.platform !== 'win32') { console.log('This is not Windows, so there is nothing to do.'); process.exit(0); }

process.env.PLANARIA_TESTING = '1';
const { childEnv, endRest, launch, outcome, stopTree } = await import('../lib/server/processes.js');
const { argvOf, drives, gitBash, gitFile } = await import('../lib/server/windows.js');
const { handle } = await import('../lib/server/local.js');

const base = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'planaria-windows-')));
const project = path.join(base, 'Project');
mkdirSync(path.join(project, '.git', 'hooks'), { recursive: true });
mkdirSync(path.join(project, 'src'));
writeFileSync(path.join(project, 'src', 'a.js'), 'one\r\ntwo\r\n');
writeFileSync(path.join(project, '.env'), 'KEY=do-not-send\n');
writeFileSync(path.join(base, 'outside.txt'), 'outside');
const page = project.replaceAll('\\', '/');

const headers = new Headers({ host: 'localhost:8767', 'x-planaria': '1', 'content-type': 'application/json' });
const local = async (op, args) => { const res = await handle({ method: 'POST', headers, signal: new AbortController().signal, body: [Buffer.from(JSON.stringify({ op, ...args }))] }); return res.headers.get('content-type').includes('ndjson') ? res : res.json(); };
const command = async (text, more = {}) => { const got = (await (await local('run', { root: page, command: text, ...more })).text()).trim().split('\n').map((l) => JSON.parse(l)); return { text: got.map((x) => x.out || '').join('').replace(/\r\n/g, '\n').trim(), ...got.at(-1).exit }; };
const finished = (child) => new Promise((resolve) => { let text = ''; child.stdout.on('data', (d) => { text += d; }); child.on('close', (code, signal) => resolve({ text, code, signal })); });

let failed = 0;
const test = async (name, job) => {
  const began = Date.now();
  let why = '';
  try { why = await job(); } catch (e) { why = e.stack; }
  if (why) failed++;
  console.log(`${why ? 'FAIL' : 'pass'}  ${name} (${Date.now() - began} ms)${why ? `  ->  ${why}` : ''}`);
};
const same = (got, want) => (got === want ? '' : `expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);

await test('the helper that ends programs is there, and soon', async () => {
  const began = Date.now();
  const child = launch(project, [process.execPath, '-e', 'setInterval(() => {}, 1000)'], { input: 'ignore' });
  const there = await until(() => globalThis.__planariaJobs.held.has(child.pid), 30_000);
  const took = Date.now() - began;
  stopTree(child.pid);
  return !there ? 'it never held the program' : took > 12_000 ? `it needed ${took} ms` : await until(() => !alive(child.pid)) ? '' : 'the program is still running';
});
await test('bash and git are found by their full path', () => (existsSync(gitBash()?.file || '') && existsSync(gitFile()) && path.isAbsolute(gitFile()) ? '' : JSON.stringify([gitBash(), gitFile()])));
await test('a command arrives as it was written, with every kind of quote', async () => {
  const got = await command(`echo "a \\"b\\" 'c' $((1+2)) ä€漢" ; printf '%s\\n' 'x "y" \\z %PATH%' ; cat <<'END'\n$HOME stays, & | < > ^ ! too\nEND\n# a comment at the end`);
  return same(got.text, 'a "b" \'c\' 3 ä€漢\nx "y" \\z %PATH%\n$HOME stays, & | < > ^ ! too') || same(got.code, 0) || same(got.leftover, false);
});
await test('it runs in the project folder, and its own settings stay out of it', async () => { const got = await command('node -p "process.cwd()"; env | cut -d= -f1 | grep -ci planaria'); return same(got.text, `${project}\n0`); });
await test('the exit code comes back, and nothing waits for input', async () => { const got = await command('cat; read x; exit 7'); return same(got.code, 7); });
await test('a program in the project does not stand in for a real one', async () => {
  for (const name of ['git.exe', 'node.exe']) copyFileSync(path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), path.join(project, name));
  const files = await local('git', { root: page, what: 'files' });
  const got = await command('node -p "6 * 7"');
  for (const name of ['git.exe', 'node.exe']) rmSync(path.join(project, name));
  return same(files.files, null) || same(got.text, '42');
});
await test('what a command leaves running is noticed and ended', async () => {
  const got = await command('node -e "console.log(process.pid); setInterval(() => {}, 1000)" & sleep 1; echo done');
  const pid = Number(/^\d+/.exec(got.text)?.[0]);
  return !pid ? `no number in ${JSON.stringify(got)}` : same(got.leftover, true) || (await until(() => !alive(pid)) ? '' : `${pid} is still running`);
});
await test('a program that detached itself is ended too', async () => {
  writeFileSync(path.join(project, 'detach.mjs'), 'import { spawn } from "node:child_process"; const c = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: "ignore" }); console.log(c.pid); c.unref();');
  const got = await command('node detach.mjs');
  const pid = Number(got.text);
  return !pid ? JSON.stringify(got) : same(got.leftover, true) || (await until(() => !alive(pid)) ? '' : `${pid} is still running`);
});
await test('the time limit ends the whole tree', async () => {
  const got = await command('node -e "require(\'child_process\').spawn(process.execPath, [\'-e\', \'setInterval(() => {}, 1000)\'], { stdio: \'inherit\' }).on(\'spawn\', function () { console.log(this.pid); })"', { timeout: 2 });
  const pid = Number(/\d+/.exec(got.text)?.[0]);
  return same(got.timedOut, true) || same(got.signal, 'SIGTERM') || (pid && await until(() => !alive(pid)) ? '' : `${pid} is still running`);
});
await test('programs started without a shell end with everything they started', async () => {
  const child = launch(project, [process.execPath, '-e', 'const c = require("child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }); console.log(c.pid); setInterval(() => {}, 1000)'], { input: 'pipe' });
  const pid = await new Promise((resolve) => { child.stdout.once('data', (d) => resolve(Number(String(d)))); });
  await wait(1500);
  const ended = new Promise((resolve) => { child.on('exit', (code, signal) => resolve(outcome(child.pid, code, signal))); });
  stopTree(child.pid);
  return same((await ended).signal, 'SIGTERM') || (await until(() => !alive(pid)) ? '' : `${pid} is still running`);
});
await test('when the server is ended without a warning, nothing stays behind', async () => {
  const server = spawn(process.execPath, [self, 'serve', project], { stdio: ['ignore', 'pipe', 'inherit'] });
  const pids = await new Promise((resolve) => { server.stdout.once('data', (d) => resolve(String(d).trim().split(' ').map(Number))); });
  await wait(500);
  server.kill('SIGKILL');
  return await until(() => pids.every((pid) => !alive(pid))) ? '' : `${pids.filter(alive)} still running`;
});
await test('quick commands stay quick', async () => { const began = Date.now(); for (let i = 0; i < 5; i++) await command('true'); const each = (Date.now() - began) / 5; console.log(`      one takes ${Math.round(each)} ms`); return each < 2500 ? '' : `${each} ms`; });

await test('paths may be written in any way, and come back with /', async () => {
  const info = await local('check', { root: project });
  const texts = await Promise.all(['src/a.js', 'src\\a.js', `${project}\\src\\A.JS`, `${page.toLowerCase()}/src/a.js`, `/${project[0].toLowerCase()}${page.slice(2)}/src/a.js`].map(async (p) => (await local('read', { root: page, path: p })).text));
  return same(info.root, page) || same(new Set(texts).size, 1) || same(texts[0], 'one\r\ntwo\r\n');
});
await test('names that mean another file are refused', async () => {
  for (const p of ['.env::$DATA', 'src/a.js:hidden', 'C:.env', '.env.', '.env ', '.git./hooks/pre-commit', '.git /hooks/pre-commit', 'GIT~1/hooks/pre-commit', 'ENV~1', 'NUL', 'src/con.txt', 'com1', 'a?b', '..\\outside.txt', 'src\\..\\..\\outside.txt', 'C:\\Windows\\win.ini', '/c/Windows/win.ini', '\\\\localhost\\c$\\Windows\\win.ini', '//localhost/c$/Windows/win.ini', '\\\\?\\C:\\Windows\\win.ini', '\\\\.\\PhysicalDrive0']) {
    for (const op of ['read', 'write', 'delete']) { const got = await local(op, { root: page, path: p, content: 'x' }); if (!got.error || (got.code !== 'refused' && !/not a name|short form|outside/.test(got.error) && !(got.code === 'missing' && /~1/.test(p)))) return `${op} ${p}: ${JSON.stringify(got)}`; }
  }
  return same(readFileSync(path.join(project, '.env'), 'utf8'), 'KEY=do-not-send\n') || same(existsSync(path.join(project, '.git', 'hooks', 'pre-commit')), false);
});
await test('system folders and whole drives cannot be opened', async () => {
  const home = os.homedir();
  for (const p of ['C:\\', 'C:/', '/', 'C:\\Windows', 'c:/windows/system32', 'C:\\Program Files', 'C:\\Users', home, `${home}\\AppData`, `${home}\\AppData\\Local`, `${home}\\AppData\\Local\\Temp`, `${home}\\.ssh`, '\\\\localhost\\c$\\Users', 'NUL', 'C:', 'relative']) { const got = await local('check', { root: p }); if (!got.error) return `${p} was opened`; }
  return '';
});
await test('the folder chooser starts at the drives', async () => {
  const top = await local('browse', { path: '/' });
  const c = await local('browse', { path: '/C:' });
  const up = await local('browse', { path: base });
  const made = await local('mkdir', { path: page, name: 'new one' });
  const bad = await Promise.all(['NUL', 'a:b', 'x.', 'con.txt'].map((name) => local('mkdir', { path: page, name })));
  return same((await drives()).includes('C:'), true) || same(top.folders.includes('C:'), true) || same(c.path, 'C:/') || same(c.parent, '/') || same(c.folders.some((f) => /recycle|volume information/i.test(f)), false) || same(up.parent, path.dirname(base).replaceAll('\\', '/')) || same(made.path, `${page}/new one`) || same(bad.every((b) => b.error), true);
});
await test('a folder on a connected drive works like any other', async () => {
  const free = [...'XYWVU'].find((l) => !existsSync(`${l}:\\`));
  const share = `\\\\localhost\\${base[0]}$${base.slice(2)}`;
  if (spawnSync('net', ['use', `${free}:`, share], { stdio: 'ignore' }).status) { console.log('      this computer does not share its disk, so it was not tried'); return ''; }
  try {
    const info = await local('check', { root: `${free}:/Project` });
    const read = await local('read', { root: info.root, path: 'src/a.js' });
    const ran = await finished(launch(`${free}:\\Project`, 'cat src/a.js'));
    return same(info.root, `${free}:/Project`) || same(read.text, 'one\r\ntwo\r\n') || same(ran.text, 'one\r\ntwo\r\n');
  } finally { spawnSync('net', ['use', `${free}:`, '/delete', '/y'], { stdio: 'ignore' }); }
});
await test('what npm installs is started without cmd.exe', () => {
  const tool = path.join(base, 'tool');
  mkdirSync(tool);
  writeFileSync(path.join(tool, 'package.json'), '{ "name": "a-tool", "version": "1.0.0", "bin": "cli.js" }');
  writeFileSync(path.join(tool, 'cli.js'), '#!/usr/bin/env node\nconsole.log(JSON.stringify(process.argv.slice(2)));\n');
  const npm = argvOf(childEnv().PATH.split(';').map((d) => path.join(d, 'npm.cmd')).find((f) => existsSync(f)));
  execFileSync(npm[0], [...npm.slice(1), 'install', '--prefix', base, '--no-audit', '--no-fund', '--offline', tool], { stdio: 'pipe' });
  const [program, ...args] = argvOf(path.join(base, 'node_modules', '.bin', 'a-tool.cmd'));
  return same(execFileSync(program, [...args, 'a "b" & %PATH%', 'c']).toString().trim(), '["a \\"b\\" & %PATH%","c"]');
});

await endRest(0);
try { rmSync(base, { recursive: true, force: true, maxRetries: 5 }); } catch (e) { console.log(`(${base} could not be deleted: ${e.code})`); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
