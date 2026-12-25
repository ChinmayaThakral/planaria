// The hands of Planaria: files, commands and web access on this computer.
// Everything here can change the machine, so handle() lets nothing run before guard() has passed.
import fs from 'node:fs/promises';
import { constants as FS } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { StringDecoder } from 'node:string_decoder';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { SKIP_DIRS, globMatcher, inGitDir, isSecretPath } from '../glob.js';
import { cleanOutput } from '../text.js';
import { agents } from './agents.js';
import { AccountError, chatgpt } from './chatgpt.js';
import { openrouter } from './openrouter.js';
import { copies } from './copies.js';
import { G, IN_APP, childEnv, endRest, launch, outcome, stopTree } from './processes.js';
import { MAC, PLATFORM, WINDOWS } from './system.js';
import { WebError, addressKind, fetchPage, searchWeb } from './web.js';
import { NO_SHELL, SYSTEM_FOLDERS, drivePath, drives, gitBash, gitFile, isSystemFolder, oddName, realPath, shortName, warmUp } from './windows.js';

const MB = 1024 * 1024;
const MAX_BODY = 12 * MB;
const MAX_TEXT = 2 * MB;
const MAX_ASSET = 8 * MB;
const MAX_WRITE = 5 * MB;

class Fail extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

// ---------- guard ----------

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
// A tunnel or reverse proxy adds these. Their presence means the request did not start on this computer.
const TUNNEL_HEADERS = ['forwarded', 'via', 'x-real-ip', 'cf-connecting-ip', 'cf-ray', 'true-client-ip', 'x-original-host', 'x-forwarded-server', 'tailscale-user-login'];

// Returns the reason to refuse, or null when the request comes from the app's own page.
// - Host: stops DNS rebinding (evil.com pointed at 127.0.0.1).
// - Origin and Sec-Fetch-Site: stop other websites, and other local ports.
// - The custom header and JSON content type: force a CORS preflight, which is never answered.
export function guard(headers) {
  const host = (headers.get('host') || '').toLowerCase();
  if (!LOCAL_HOST.test(host)) return 'host';
  const origin = headers.get('origin');
  if (origin !== null && origin.toLowerCase() !== `http://${host}`) return 'origin';
  const site = headers.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin') return 'site';
  if (headers.get('x-planaria') !== '1') return 'header';
  if (!/^application\/json\s*(;|$)/i.test(headers.get('content-type') || '')) return 'content-type';
  const list = (name) => (headers.get(name) || '').split(',').map((v) => v.trim()).filter(Boolean);
  if (!list('x-forwarded-host').every((h) => LOCAL_HOST.test(h))) return 'forwarded';
  if (!list('x-forwarded-for').every((ip) => addressKind(ip) === 'loopback')) return 'forwarded';
  if (TUNNEL_HEADERS.some((h) => headers.has(h))) return 'forwarded';
  return null;
}

// The guard stops websites. It cannot stop a program that can reach this port and send any header it likes: another
// account on this computer, a container, a sandboxed app. So the `planaria` command starts the server with a secret
// pass, and only a browser that this command opened gets it, in exchange for a code that works once.
const PASS = process.env.PLANARIA_PASS || '';
const codes = (globalThis.__planariaCodes ??= new Map()); // code → when it stops working
const samePass = (given) => { const [a, b] = [given, PASS].map((v) => createHash('sha256').update(String(v ?? '')).digest()); return timingSafeEqual(a, b); };
function newCode() {
  for (const [code, until] of codes) if (until < Date.now()) codes.delete(code);
  const code = randomBytes(18).toString('base64url');
  codes.set(code, Date.now() + 2 * 60_000);
  return { code };
}
const AGAIN = IN_APP ? 'Close Planaria and open it again.' : 'Run planaria in your terminal again.';
function redeem({ code }) {
  const until = typeof code === 'string' && codes.get(code);
  codes.delete(code);
  if (PASS && !(until > Date.now())) throw new Fail(`That link was already used or is too old. ${AGAIN}`, 'pass');
  return { pass: PASS };
}

const HEADERS = { 'Cache-Control': 'no-store, no-transform', 'X-Content-Type-Options': 'nosniff' };
const json = (data, status = 200) => Response.json(data, { status, headers: HEADERS });
export const refuse = () => json({ error: 'Refused.' }, 403);

// ---------- paths ----------

const FOLD = MAC || WINDOWS; // these ignore letter case in names
const key = (p) => (FOLD ? p.normalize('NFC').toLowerCase() : p);
const within = (dir, p) => key(p) === key(dir) || key(p).startsWith(key(dir.endsWith(path.sep) ? dir : dir + path.sep));
const realHome = () => fs.realpath(os.homedir());
// The page and the models get paths with / on every system, and may write them that way.
const shown = (p) => (WINDOWS ? p.replaceAll('\\', '/') : p);
const own = (p) => (WINDOWS ? drivePath(p) : p);
const isFull = (p) => (WINDOWS ? /^[A-Z]:\\/.test(p) : path.isAbsolute(p)) && !p.includes('\0');
const fullPath = async (given) => own((WINDOWS ? /^~([\\/]|$)/ : /^~(\/|$)/).test(given) ? path.join(await realHome(), given.slice(1)) : given);
// This app's own folder. A finished build runs in dist/ inside of it, next to the command that starts it. The desktop app
// is a folder too, and its program lies in it.
let appDir;
const appHome = () => (IN_APP ? path.resolve(/* turbopackIgnore: true */ process.execPath, MAC ? '../../..' : '..') : process.cwd());
const realApp = async () => (appDir ??= await fs.realpath(/* turbopackIgnore: true */ appHome()).then((at) => (path.basename(at) === 'dist' ? path.dirname(at) : at)));

const PRIVATE_HOME = ['.planaria', '.codex', '.local/share/opencode', '.ssh', '.aws', '.gnupg', '.kube', '.docker', '.azure', '.config/gcloud', '.config/gh', '.password-store', '.local/share/keyrings', '.Trash'];
const SYSTEM = WINDOWS ? SYSTEM_FOLDERS : ['/bin', '/sbin', '/etc', '/dev', '/proc', '/sys', '/boot', '/lib', '/lib64', '/cores', '/System', '/Library', '/private/etc', '/private/var/db', '/private/var/root'];
const TOO_BROAD = ['/private/tmp', '/private/var', '/usr/local', '/usr/bin', '/usr/lib', '/usr/sbin', '/usr/libexec', '/usr/share'];

// Says why a folder may not be opened as a project, or null when it is fine.
async function whyNotRoot(real) {
  const home = await realHome();
  if (path.dirname(real) === real) return 'The whole disk cannot be opened. Pick a project folder.';
  if (within(real, home)) return 'Your home folder cannot be opened as a whole. Pick a project folder inside it.';
  if (PRIVATE_HOME.some((d) => within(path.join(home, d), real))) return 'That folder holds passwords or keys, so it cannot be opened.';
  if (PRIVATE_HOME.some((d) => within(real, path.join(home, d)))) return 'That folder contains one with passwords or keys, so it cannot be opened. Pick a folder inside it.';
  if (within(path.join(home, 'Library'), real) && !/^(Mobile Documents|CloudStorage)\/./i.test(path.relative(path.join(home, 'Library'), real))) return 'That is a system folder. Pick a project folder.';
  if (SYSTEM.some((d) => within(d, real)) || TOO_BROAD.some((d) => key(d) === key(real))) return 'That is a system folder. Pick a project folder.';
  if (WINDOWS && (isSystemFolder(real) || (within(path.join(home, 'AppData'), real) && !/^Local\\Temp\\./i.test(path.relative(path.join(home, 'AppData'), real))))) return 'That is a system folder. Pick a project folder.';
  if ((!WINDOWS && path.dirname(path.dirname(real)) === path.dirname(real)) || /^\/Volumes\/[^/]+$/i.test(real)) return 'That folder is too broad. Pick a project folder inside it.';
  if (within(await realApp(), real)) return 'That is Planaria\'s own folder. Editing it from inside could switch off its safety checks.';
  return null;
}

async function openRoot(given) {
  const root = await fullPath(String(given ?? ''));
  if (!isFull(root)) throw new Fail(WINDOWS ? 'Give the full path of a folder, for example C:/Users/you/code/my-app. A folder on a server needs a drive letter first.' : 'Give the full path of a folder, for example /Users/you/code/my-app.');
  let real;
  try { real = await realPath(root); } catch { throw new Fail('That folder does not exist.', 'missing'); }
  if (!(await fs.stat(real)).isDirectory()) throw new Fail('That is a file, not a folder.');
  const why = await whyNotRoot(real);
  if (why) throw new Fail(why, 'refused');
  return real;
}

// Resolves every link in a path, including when the last parts do not exist yet.
async function resolveReal(abs) {
  const rest = [];
  for (let p = abs; ;) {
    try { return path.join(await realPath(p), ...rest); } catch (e) {
      if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e;
      const st = await fs.lstat(p).catch(() => null);
      if (st?.isSymbolicLink()) throw new Fail('That path goes through a broken link.', 'refused');
      if (path.dirname(p) === p) throw e;
      rest.unshift(path.basename(p));
      p = path.dirname(p);
    }
  }
}

// Where a path from the model leads, before any link is followed.
function resolveIn(root, given) {
  const p = own(given || '.');
  if (WINDOWS && oddName(p)) throw new Fail(`${given} is not a name for a normal file on Windows.`, 'refused');
  return path.resolve(root, p);
}
const noShortName = (given, abs, real) => { if (WINDOWS && shortName(abs, real)) throw new Fail(`${given} is the short form of another name. Give the full one.`, 'refused'); };

// Turns a path from the model into a real one, and refuses anything that leaves the project.
async function inside(root, given, { write = false } = {}) {
  if (typeof given !== 'string' || given.includes('\0') || given.length > 4000) throw new Fail('That path is not valid.');
  const abs = resolveIn(root, given);
  if (!within(root, abs)) throw new Fail(`${given} is outside the project folder.`, 'refused');
  const real = await resolveReal(abs);
  if (!within(root, real)) throw new Fail(`${given} is a link that leaves the project folder.`, 'refused');
  noShortName(given, abs, real);
  if (write) {
    if (inGitDir(path.relative(root, abs)) || inGitDir(path.relative(root, real))) throw new Fail('Files inside .git cannot be changed this way, because git runs some of them as commands.', 'refused');
    if (within(await realApp(), real)) throw new Fail('That file belongs to Planaria itself, so it cannot be changed from here.', 'refused');
  }
  return real;
}

const relative = (root, real) => path.relative(root, real).split(path.sep).join('/');
const hashOf = (buffer) => createHash('sha256').update(buffer).digest('hex').slice(0, 32);

// ---------- files ----------

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon',
  css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', html: 'text/html', txt: 'text/plain',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm' };

// Old text files are not always in UTF-8. Windows still writes some in UTF-16, and many older ones have one byte for each
// letter. They are read like any other, and written back in the way they came. Everything else is no text.
const LETTERS = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 256 }, (_, i) => i));
const BYTES = new Map([...LETTERS].map((letter, i) => [letter, i]));
export function textIn(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe && (buffer[2] || buffer[3]) && buffer.length % 2 === 0) return { text: buffer.toString('utf16le'), coding: 'UTF-16' };
  const start = buffer.subarray(0, 8000);
  if (start.includes(0)) return null;
  try { return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer) }; } catch { /* perhaps an older kind */ }
  if (start.some((b) => b < 9 || (b > 13 && b < 32 && b !== 27) || b === 127)) return null;
  return { text: new TextDecoder('windows-1252').decode(buffer), coding: 'Windows-1252' };
}
export function bytesOf(text, coding, given) {
  if (coding === 'UTF-16') return Buffer.from(text, 'utf16le');
  if (!coding) return Buffer.from(text, 'utf8');
  const odd = [...text].find((letter) => !BYTES.has(letter));
  if (odd) throw new Fail(`${given} is an old text file (${coding}) that has no room for "${odd}". Write it without that, or turn the file into UTF-8 first.`);
  return Buffer.from(Array.from(text, (letter) => BYTES.get(letter)));
}

// Opens without following a last-moment link swap, and without hanging on pipes or devices.
async function openFile(real, given) {
  const what = await fs.stat(/* turbopackIgnore: true */ real);
  if (!what.isFile() && !what.isDirectory()) throw new Fail(`${given} is not a regular file.`);
  const file = await fs.open(real, FS.O_RDONLY | FS.O_NOFOLLOW | FS.O_NONBLOCK);
  try {
    const st = await file.stat();
    if (st.isDirectory()) throw new Fail(`${given} is a folder.`);
    if (!st.isFile()) throw new Fail(`${given} is not a regular file.`);
    return { file, size: st.size };
  } catch (e) { await file.close(); throw e; }
}

async function read({ root, path: given, asset }) {
  const real = await inside(await openRoot(root), given);
  const { file, size } = await openFile(real, given);
  try {
    if (asset) {
      if (size > MAX_ASSET) throw new Fail(`${given} is too large to show.`, 'too-big');
      return { size, mime: MIME[path.extname(real).slice(1).toLowerCase()] || 'application/octet-stream', base64: (await file.readFile()).toString('base64') };
    }
    if (size > MAX_TEXT) throw new Fail(`${given} is ${(size / MB).toFixed(1)} MB, which is over the ${MAX_TEXT / MB} MB limit for reading.`, 'too-big');
    const buffer = await file.readFile();
    const got = textIn(buffer);
    return got ? { ...got, size, hash: hashOf(buffer) } : { binary: true, size };
  } finally { await file.close(); }
}

// Writes from the start and cuts off what is left of the old text. If that fails, because the disk is full for example,
// the old text is put back, or the file that was only just begun is taken away.
async function overwrite(real, now, old) {
  const file = await fs.open(/* turbopackIgnore: true */ real, FS.O_WRONLY | FS.O_CREAT | FS.O_NOFOLLOW | FS.O_NONBLOCK, 0o644);
  const put = async (buffer) => { for (let at = 0; at < buffer.length;) at += (await file.write(buffer, at, buffer.length - at, at)).bytesWritten; await file.truncate(buffer.length); };
  try { await put(now); } catch (e) {
    await (old ? put(old) : fs.unlink(/* turbopackIgnore: true */ real)).catch(() => {});
    throw e;
  } finally { await file.close(); }
}

async function write({ root, path: given, content, ifHash }) {
  if (typeof content !== 'string') throw new Fail('There is nothing to write.');
  if (Buffer.byteLength(content) > MAX_WRITE) throw new Fail(`Files over ${MAX_WRITE / MB} MB are not written this way.`, 'too-big');
  const base = await openRoot(root);
  const real = await inside(base, given, { write: true });
  if (real === base) throw new Fail('Give a file name.');
  const st = await fs.lstat(real).catch(() => null);
  if (st && !st.isFile()) throw new Fail(`${given} is not a regular file.`);
  // The caller says which version it saw. If the file changed since then, nothing is overwritten.
  const old = st ? await fs.readFile(/* turbopackIgnore: true */ real) : null;
  const current = old && hashOf(old);
  if (ifHash !== undefined && ifHash !== current) throw new Fail(`${given} changed on disk in the meantime. Read it again before changing it.`, 'conflict');
  await fs.mkdir(path.dirname(real), { recursive: true });
  const now = bytesOf(content, old && textIn(old)?.coding, given);
  await overwrite(real, now, old);
  return { created: !st, hash: hashOf(now) };
}

async function remove({ root, path: given }) {
  const base = await openRoot(root);
  const abs = resolveIn(base, String(given || ''));
  // The folder is resolved but the last name is not, so deleting a link removes the link and not its target.
  const parent = await inside(base, relative(base, path.dirname(abs)) || '.', { write: true });
  const target = path.join(/* turbopackIgnore: true */ parent, path.basename(abs));
  if (!within(base, target) || target === base) throw new Fail(`${given} is outside the project folder.`, 'refused');
  if (inGitDir(relative(base, target))) throw new Fail('Files inside .git cannot be changed this way.', 'refused');
  const st = await fs.lstat(target).catch(() => null);
  if (!st) throw new Fail(`${given} does not exist.`, 'missing');
  if (st.isDirectory()) throw new Fail(`${given} is a folder. Only single files can be deleted this way.`);
  if (!st.isSymbolicLink()) noShortName(given, abs, await realPath(target));
  await fs.unlink(target);
  return { deleted: true };
}

// When files last changed, to notice edits made outside the app. Paths that do not belong here are simply left out.
async function times({ root, paths }) {
  const base = await openRoot(root);
  if (!Array.isArray(paths) || paths.length > 2000) throw new Fail('Give a list of up to 2000 paths.');
  const out = [];
  for (let i = 0; i < paths.length; i += 64) {
    out.push(...await Promise.all(paths.slice(i, i + 64).map(async (p) => { try { const st = await fs.stat(/* turbopackIgnore: true */ await inside(base, p)); return st.isFile() ? [p, st.mtimeMs] : null; } catch { return null; } })));
  }
  return { times: out.filter(Boolean) };
}

const sorter = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }); // one for all, a new one for each pair is slow
const byName = (a, b) => sorter.compare(a.name, b.name);

async function list({ root, path: given = '.', recursive = false, limit = 1000 }) {
  const base = await openRoot(root);
  const start = await inside(base, given);
  const max = Math.min(Number(limit) || 1000, 5000);
  const entries = [];
  const queue = [[start]];
  while (queue.length && entries.length < max) {
    const [dir, own] = queue.shift();
    // One closed folder, such as the data of a database, must not hide all the others.
    const found = (await fs.readdir(dir, { withFileTypes: true }).catch((e) => { if (!own) throw e; own.closed = true; return []; })).filter((e) => e.name !== '.DS_Store').sort((a, b) => b.isDirectory() - a.isDirectory() || byName(a, b));
    for (const e of found) {
      if (entries.length >= max) break;
      const at = path.join(dir, e.name);
      const isDir = e.isDirectory();
      const skipped = isDir && SKIP_DIRS.has(e.name);
      const entry = { path: relative(base, at), type: isDir ? 'dir' : e.isSymbolicLink() ? 'link' : 'file' };
      if (skipped) entry.skipped = true;
      if (e.isFile()) entry.size = (await fs.stat(at).catch(() => null))?.size ?? 0;
      entries.push(entry);
      if (recursive && isDir && !skipped) queue.push([at, entry]);
    }
  }
  return { entries, truncated: entries.length >= max };
}

const matcher = (pattern) => { try { return globMatcher(pattern); } catch (e) { throw new Fail(e.message); } };
const MOST_FILES = process.env.PLANARIA_TESTING === '1' ? 400 : 200_000;
async function* walk(base, start, end) { // `end.early` is set when there are more files than this, `end.closed` names folders without access
  const queue = [start];
  let seen = 0;
  while (queue.length) {
    const dir = queue.shift();
    const found = await fs.readdir(dir, { withFileTypes: true }).catch((e) => { if (/^E(ACCES|PERM)$/.test(e.code)) (end.closed ??= []).push(`${relative(base, dir)}/`); return []; });
    for (const e of found.sort(byName)) {
      const at = path.join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) queue.push(at); } else if (e.isFile()) { // links are never followed
        if (++seen > MOST_FILES) { end.early = true; return; }
        yield [relative(base, at), at];
      }
    }
  }
}

async function glob({ root, pattern, path: given = '.', limit = 300 }) {
  const base = await openRoot(root);
  const start = await inside(base, given);
  const re = matcher(pattern);
  const end = {};
  const max = Math.min(Number(limit) || 300, 2000);
  const files = [];
  for await (const [rel] of walk(base, start, end)) {
    if (!re.test(rel)) continue;
    if (files.length >= max) return { files, truncated: true };
    files.push(rel);
  }
  return { files, truncated: false, unseen: end.early && TOO_MANY, closed: end.closed };
}
const TOO_MANY = `there are more than ${MOST_FILES.toLocaleString('en-US')} files.`;

// Matching runs in its own thread, so a pattern that never finishes can be cut off.
const GREP = `
const { workerData: w, parentPort } = require('node:worker_threads');
const { readFileSync, statSync } = require('node:fs');
const re = new RegExp(w.source, w.flags);
const hits = []; let more = false; let seen = 0;
outer: for (const [rel, at] of w.files) {
  if (Date.now() > w.until) break;
  seen++;
  let buf; try { if (statSync(at).size > w.maxSize) continue; buf = readFileSync(at); } catch { continue; }
  const wide = buf[0] === 0xff && buf[1] === 0xfe;
  if (!wide && buf.subarray(0, 8000).includes(0)) continue;
  const lines = buf.toString(wide ? 'utf16le' : 'utf8').split(/\\r?\\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].slice(0, 2000);
    if (!re.test(line)) continue;
    if (hits.length >= w.limit) { more = true; break outer; }
    hits.push([rel, i + 1, line.slice(0, 300)]);
  }
}
parentPort.postMessage({ hits, more, seen });`;

async function grep({ root, query, regex = false, ignoreCase = false, include, path: given = '.', limit = 200, secrets = false }) {
  const base = await openRoot(root);
  if (typeof query !== 'string' || !query || query.length > 1000) throw new Fail('Give some text to search for.');
  const source = regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flags = ignoreCase ? 'i' : '';
  try { new RegExp(source, flags); } catch (e) { throw new Fail(`That pattern is not valid: ${e.message}`); }
  const wanted = include ? matcher(include) : null;
  const end = {};
  const files = [];
  const kept = [];
  for await (const [rel, at] of walk(base, await inside(base, given), end)) {
    if (wanted && !wanted.test(rel)) continue;
    if (!secrets && isSecretPath(rel)) kept.push(rel); else files.push([rel, at]);
  }
  const worker = new Worker(GREP, { eval: true, env: {}, resourceLimits: { maxOldGenerationSizeMb: 256 },
    workerData: { files, source, flags, limit: Math.min(Number(limit) || 200, 1000), maxSize: MAX_TEXT, until: Date.now() + 10_000 } });
  const timer = setTimeout(() => worker.terminate(), 13_000); // only a pattern that hangs in one line gets here
  try {
    const { seen, ...found } = await new Promise((resolve, reject) => {
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', () => reject(new Fail('That search took too long and was stopped. Try a simpler pattern.')));
    });
    const left = found.more ? 0 : files.length - seen;
    return { ...found, searched: seen, unseen: left ? `it took too long, and ${left.toLocaleString('en-US')} files are left.` : end.early && TOO_MANY, closed: end.closed, skippedSecrets: kept.slice(0, 20) };
  } finally { clearTimeout(timer); worker.terminate(); }
}

// ---------- choosing a folder ----------

async function browse({ path: given }) {
  const home = await realHome();
  const wanted = typeof given === 'string' && given.trim() ? given.trim() : home;
  if (WINDOWS && /^[\\/]$/.test(wanted)) return { path: '/', parent: null, home: shown(home), folders: await drives(), why: 'These are the drives. Pick a folder on one of them.' };
  const at = await fullPath(wanted);
  if (!isFull(at)) throw new Fail(WINDOWS ? 'Give a full path, starting with a drive such as C:/ or with ~.' : 'Give a full path, starting with / or ~.');
  let real;
  try { real = await realPath(at); } catch { throw new Fail('That folder does not exist.', 'missing'); }
  const found = await fs.readdir(real, { withFileTypes: true }).catch((e) => { if (e.code === 'ENOTDIR') throw new Fail('That is a file, not a folder.'); throw e; });
  const folders = found.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !(WINDOWS && isSystemFolder(path.join(real, e.name)))).sort(byName).map((e) => e.name);
  const top = path.dirname(real) === real;
  return { path: shown(real), parent: top ? (WINDOWS ? '/' : null) : shown(path.dirname(real)), home: shown(home), folders: folders.slice(0, 1000), why: await whyNotRoot(real) };
}

async function mkdir({ path: parent, name }) {
  if (typeof name !== 'string' || !name.trim() || name.length > 100 || /[/\\\0]/.test(name) || /^\.{1,2}$/.test(name.trim()) || (WINDOWS && oddName(name.trim()))) throw new Fail('That is not a usable folder name.');
  if (typeof parent !== 'string' || !isFull(own(parent))) throw new Fail('Pick where the folder goes first.');
  const target = path.join(await realPath(own(parent)), name.trim());
  const why = await whyNotRoot(target);
  if (why) throw new Fail(why, 'refused');
  await fs.mkdir(target).catch((e) => { throw e.code === 'EEXIST' ? new Fail('A folder with that name is already there.') : e; });
  return { path: shown(target) };
}

const OS_NAMES = { darwin: 'macOS', linux: 'Linux', win32: 'Windows (commands run in Git Bash, so write them for bash, with / in paths)' };

async function check({ root }) {
  const system = { platform: OS_NAMES[PLATFORM] || PLATFORM };
  if (root === undefined) return system;
  const real = await openRoot(root);
  warmUp();
  let notes = null;
  for (const name of ['CLAUDE.md', 'AGENTS.md']) {
    // Goes through the same checks as any read, so a linked CLAUDE.md cannot pull in a private file.
    const got = await read({ root: real, path: name }).catch(() => null);
    if (got?.text?.trim()) { notes = { name, text: got.text.slice(0, 40_000) }; break; }
  }
  const git = await fs.lstat(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ real, '.git')).then(() => true, () => false);
  return { ...system, root: shown(real), name: path.basename(real), git, notes };
}

// ---------- commands ----------

const MAX_BACKGROUND = 20;
const KEEP_OUTPUT = 200_000;

function vetCommand(command) {
  if (typeof command !== 'string' || !command.trim()) throw new Fail('There is no command to run.');
  if (command.length > 20_000 || command.includes('\0')) throw new Fail('That command is not valid.');
  if (WINDOWS && !gitBash()) throw new Fail(NO_SHELL, 'shell');
}

// Streams lines of JSON: {out} while it runs, then one {exit}. Closing the request kills the whole tree.
async function run({ root, command, timeout }, { signal }) {
  const cwd = await openRoot(root);
  vetCommand(command);
  const seconds = Math.min(Math.max(Number(timeout) || 120, 1), 600);
  const LIVE = 400_000; // characters sent as they come; after that only the end is kept
  let child;
  const body = new ReadableStream({
    start(out) {
      const encoder = new TextEncoder();
      const started = Date.now();
      let sent = 0;
      let dropped = 0;
      let tail = '';
      let open = true;
      let timedOut = false;
      const send = (data) => { if (open) { try { out.enqueue(encoder.encode(`${JSON.stringify(data)}\n`)); } catch { open = false; } } };
      const push = (text) => {
        if (!text) return;
        if (sent < LIVE) { sent += text.length; send({ out: text }); return; }
        tail += text;
        if (tail.length > 60_000) { dropped += tail.length - 30_000; tail = tail.slice(-30_000); }
      };
      child = launch(cwd, command);
      const timer = setTimeout(() => { timedOut = true; stopTree(child.pid); }, seconds * 1000);
      const stop = () => { if (child.exitCode === null && child.signalCode === null) stopTree(child.pid); };
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();
      const decoders = [child.stdout, child.stderr].map((pipe) => {
        const decoder = new StringDecoder('utf8');
        pipe.on('data', (d) => push(decoder.write(d)));
        return decoder;
      });
      let finished = false;
      const finish = async (code, sig, error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        // Anything the command left running would be invisible, so it ends here.
        const leftover = Boolean(child.pid) && await endRest(child.pid);
        G.running.delete(child.pid);
        for (const d of decoders) push(d.end());
        if (dropped) send({ out: `\n[… ${dropped.toLocaleString('en-US')} characters left out …]\n` });
        if (tail) send({ out: tail });
        send({ exit: { ...outcome(child.pid, code, sig), timedOut, seconds, ms: Date.now() - started, leftover, error } });
        if (open) { open = false; try { out.close(); } catch { /* already closed */ } }
      };
      child.on('error', (e) => finish(null, null, e.message));
      child.on('close', (code, sig) => finish(code, sig));
      child.on('exit', (code, sig) => setTimeout(() => finish(code, sig), 400)); // a leftover process can hold the pipe open
    },
    cancel() { if (child?.pid && child.exitCode === null && child.signalCode === null) stopTree(child.pid); },
  });
  return new Response(body, { headers: { ...HEADERS, 'Content-Type': 'application/x-ndjson' } });
}

const describe = (p) => ({ id: p.id, command: p.command, root: shown(p.root), running: p.ended === null, code: p.code, signal: p.signal, started: p.started, ended: p.ended });
const findProcess = (id) => { const p = G.background.get(String(id)); if (!p) throw new Fail(`There is no background process ${id}.`, 'missing'); return p; };

async function start({ root, command, wait = 1500 }) {
  const cwd = await openRoot(root);
  vetCommand(command);
  if ([...G.background.values()].filter((p) => p.ended === null).length >= MAX_BACKGROUND) throw new Fail(`${MAX_BACKGROUND} background processes are already running. Stop one first.`);
  const child = launch(cwd, command);
  const p = { id: `p${randomBytes(2).toString('hex')}`, pid: child.pid, command, root: cwd, started: Date.now(), ended: null, code: null, signal: null, text: '', total: 0 };
  G.background.set(p.id, p);
  const push = (text) => { p.total += text.length; p.text = (p.text + text).slice(-KEEP_OUTPUT); };
  for (const pipe of [child.stdout, child.stderr]) { const d = new StringDecoder('utf8'); pipe.on('data', (b) => push(d.write(b))); }
  const ended = new Promise((resolve) => {
    const end = (code, signal, error) => {
      if (p.ended !== null) return;
      Object.assign(p, { ended: Date.now(), ...outcome(child.pid, code, signal) });
      if (error) push(error);
      G.running.delete(child.pid);
      const done = [...G.background.values()].filter((q) => q.ended !== null);
      for (const old of done.slice(0, Math.max(0, done.length - 20))) G.background.delete(old.id);
      resolve();
    };
    child.on('error', (e) => end(null, null, e.message));
    child.on('exit', (code, signal) => setTimeout(() => end(code, signal), 100));
  });
  // A short wait catches commands that fail at once, and the first lines of a dev server.
  await Promise.race([ended, new Promise((r) => { setTimeout(r, Math.min(Number(wait) || 0, 10_000)); })]);
  return { ...describe(p), text: cleanOutput(p.text), next: p.total };
}

function output({ id, since = 0 }) {
  const p = findProcess(id);
  const from = Math.max(Number(since) || 0, p.total - p.text.length);
  return { ...describe(p), text: cleanOutput(p.text.slice(p.text.length - (p.total - from))), next: p.total, missed: Math.max(0, from - (Number(since) || 0)) };
}

async function stop({ id }) {
  const p = findProcess(id);
  if (p.ended !== null) { G.background.delete(p.id); return { ...describe(p), cleared: true }; }
  stopTree(p.pid);
  for (let i = 0; i < 40 && p.ended === null; i++) await new Promise((r) => { setTimeout(r, 100); });
  return describe(p);
}

const procs = () => ({ busy: G.running.size, procs: [...G.background.values()].map((p) => ({ ...describe(p), tail: cleanOutput(p.text.slice(-3000)).trimEnd().split('\n').slice(-6).join('\n') })) });

// ---------- git, for background context ----------

// Fixed, read-only commands. The options switch off everything in a repository's own settings that could
// start another program, because those settings may have come from someone else.
function gitOut(cwd, args, max = 600_000) {
  const program = WINDOWS ? gitFile() : 'git';
  if (!program) return Promise.resolve({ code: 1, text: '' });
  return new Promise((resolve) => {
    const child = spawn(program, ['--no-pager', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotePath=false', '-c', 'log.showSignature=false', ...args],
      { cwd, env: { ...childEnv(), GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'ignore'], timeout: 15_000, windowsHide: true });
    const chunks = [];
    let size = 0;
    child.stdout.on('data', (d) => { size += d.length; if (size <= max) chunks.push(d); });
    child.on('error', () => resolve({ code: 1, text: '' }));
    child.on('close', (code) => resolve({ code, text: Buffer.concat(chunks).toString('utf8') }));
  });
}

async function git({ root, what }) {
  const cwd = await openRoot(root);
  if (what === 'files') {
    const { code, text } = await gitOut(cwd, ['ls-files', '-co', '--exclude-standard', '-z'], 8 * MB);
    return { files: code === 0 ? [...new Set(text.split('\0').filter(Boolean))].slice(0, 30_000) : null };
  }
  const plain = ['--no-ext-diff', '--no-textconv', '--no-color'];
  const log = await gitOut(cwd, ['log', '-n', '20', '--date=short', '--pretty=format:%n%h %ad %s', '--stat=100', ...plain]);
  if (log.code !== 0) return { log: '', diff: '', note: 'There is no git history here yet.' };
  // A repository can define programs that run on every diff. Then the diff is skipped.
  // Settings it includes from another file count as well. Your own settings, outside the repository, are trusted.
  const own = await gitOut(cwd, ['config', '--includes', '--show-scope', '--name-only', '--get-regexp', '^(filter|diff)\\..*\\.(clean|smudge|process|command|textconv)$']);
  if (own.code > 1 || own.text.split('\n').some((k) => /^(local|worktree)\s/.test(k) && !/\sfilter\.lfs\./i.test(k))) return { log: log.text.trim(), diff: '', note: 'Uncommitted changes were left out, because this repository sets up its own programs for reading files.' };
  const diff = await gitOut(cwd, ['diff', ...plain, 'HEAD']);
  const safe = diff.text.split(/^(?=diff --git )/m).filter((part) => !isSecretPath(/^diff --git a\/(.*?) b\//.exec(part)?.[1] || ''));
  return { log: log.text.trim(), diff: safe.join('').trim() };
}

// ---------- Claude Code sessions for the open folder ----------

// Claude Code keeps each conversation as lines of JSON, in a folder named after the project's path.
// Only sessions of the folder that is open are listed, and nothing is read until the person picks one.
async function claudeDirs(root, given) {
  const home = process.env.PLANARIA_HISTORY || await realHome(); // the tests use a folder of their own
  const names = (await fs.readdir(home)).filter((n) => /^\.claude(-[\w.]+)*$/.test(n)).map((n) => path.join(home, n));
  const keys = [...new Set([root, given].map((p) => p.replace(/[^a-zA-Z0-9]/g, '-')))];
  return [!process.env.PLANARIA_HISTORY && process.env.CLAUDE_CONFIG_DIR, ...names, path.join(home, '.config', 'claude')].filter(Boolean).flatMap((d) => keys.map((k) => path.join(d, 'projects', k)));
}
const plainText = (content) => (typeof content === 'string' ? content : Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => c.text).join('\n') : '')
  .replace(/<(system-reminder|local-command-caveat|command-message|command-args|ide_opened_file|ide_selection)>[\s\S]*?<\/\1>/g, '').replace(/<\/?(command-name|local-command-stdout|local-command-stderr|bash-input|bash-stdout|bash-stderr)>/g, '').trim();

async function history({ root, id }) {
  const real = await openRoot(root);
  const dirs = [];
  for (const d of await claudeDirs(real, root)) if (await fs.lstat(d).then((s) => s.isDirectory(), () => false)) dirs.push(d);
  if (id === undefined) {
    const sessions = [];
    for (const dir of dirs) {
      for (const name of await fs.readdir(dir)) {
        if (!/^[\w-]{8,64}\.jsonl$/.test(name) || name.startsWith('agent-')) continue;
        const { file, size } = await openFile(path.join(dir, name), name).catch(() => ({}));
        if (!file) continue;
        try {
          const buffer = Buffer.alloc(Math.min(size, 400_000));
          await file.read(buffer, 0, buffer.length, 0);
          let title = '';
          for (const line of buffer.toString('utf8').split('\n')) {
            let e; try { e = JSON.parse(line); } catch { continue; }
            if (e.type === 'summary' && e.summary) title ||= String(e.summary);
            if (e.type === 'user' && !e.isMeta && !e.isSidechain && !e.isCompactSummary) { const t = plainText(e.message?.content); if (t && !t.startsWith('/')) { title ||= t; break; } }
          }
          if (title) sessions.push({ id: name.slice(0, -6), title: title.replace(/\s+/g, ' ').slice(0, 140), when: (await file.stat()).mtimeMs, size });
        } finally { await file.close(); }
      }
    }
    return { sessions: sessions.sort((a, b) => b.when - a.when).slice(0, 100) };
  }
  if (!/^[\w-]{8,64}$/.test(String(id))) throw new Fail('That session does not exist.');
  for (const dir of dirs) {
    const { file, size } = await openFile(path.join(dir, `${id}.jsonl`), 'That session').catch(() => ({}));
    if (!file) continue;
    try {
      if (size > 80 * MB) throw new Fail('That session is too large to bring in.');
      return { turns: readTranscript(await file.readFile('utf8')) };
    } finally { await file.close(); }
  }
  throw new Fail('That session does not exist.', 'missing');
}

function readTranscript(raw) {
  const all = new Map();
  let last = null;
  for (const line of raw.split('\n')) {
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (!e?.uuid) continue;
    all.set(e.uuid, e);
    if ((e.type === 'user' || e.type === 'assistant') && !e.isSidechain) last = e.uuid;
  }
  // Going back from the last message leaves out branches that were rewound. It continues through an earlier
  // compaction, so the original messages come along and not the summary that replaced them.
  const chain = [];
  const seen = new Set();
  for (let at = last; at && all.has(at) && !seen.has(at);) { seen.add(at); const e = all.get(at); chain.push(e); at = e.parentUuid || e.logicalParentUuid; }
  const turns = [];
  for (const e of chain.reverse()) {
    if (e.isMeta || e.isSidechain || e.isCompactSummary) continue;
    const { content } = e.message || {};
    if (e.type === 'user') {
      for (const c of Array.isArray(content) ? content : []) if (c?.type === 'tool_result') turns.push({ role: 'tool', id: c.tool_use_id, text: plainText(c.content), failed: Boolean(c.is_error) });
      const text = plainText(content);
      if (text) turns.push({ role: 'user', text });
    }
    if (e.type === 'assistant' && Array.isArray(content)) {
      const text = content.filter((c) => c?.type === 'text').map((c) => c.text).join('\n').trim();
      const calls = content.filter((c) => c?.type === 'tool_use').map((c) => ({ id: c.id, name: c.name, input: c.input || {} }));
      const before = turns.at(-1);
      // One reply is stored as several lines that share a message id.
      if (before?.role === 'assistant' && before.message === e.message.id) { before.text = [before.text, text].filter(Boolean).join('\n\n'); before.calls.push(...calls); } else if (text || calls.length) turns.push({ role: 'assistant', message: e.message.id, model: e.message.model, text, calls });
    }
  }
  return turns;
}

// ---------- this computer ----------

// Asks a model server one harmless question. Its answer has to look right, because many programs use such ports.
const answers = (address, page, right) => new Promise((resolve) => {
  const no = () => resolve(false);
  const req = http.get(`http://${address}${page}`, { timeout: 1000 }, (res) => {
    let text = '';
    res.setEncoding('utf8').on('data', (d) => { text += d; if (text.length > MB) req.destroy(); }).on('error', no).on('close', no);
    res.on('end', () => { try { resolve(right(JSON.parse(text))); } catch { no(); } });
  });
  req.on('timeout', () => req.destroy()).on('error', no);
});
// `look` is for the first start: which model servers run here already, so that one click connects them.
async function computer({ look }) {
  const memory = os.totalmem();
  if (!look) return { memory };
  const [, host, port] = /^(?:http:\/\/)?([\w.-]*)(?::(\d{1,5}))?\/?$/.exec(process.env.OLLAMA_HOST || '') || []; // where Ollama listens, when that is not the usual place
  const servers = [{ kind: 'ollama', address: `${host && host !== '0.0.0.0' ? host : '127.0.0.1'}:${port || 11434}` }, { kind: 'lmstudio', address: '127.0.0.1:1234' }];
  const there = await Promise.all([answers(servers[0].address, '/api/version', (d) => typeof d.version === 'string'), answers(servers[1].address, '/v1/models', (d) => Array.isArray(d.data))]);
  return { memory, servers: servers.filter((_, i) => there[i]) };
}

// ---------- the one entry point ----------

const OPS = { browse, computer, copies, mkdir, check, list, times, read, write, delete: remove, grep, glob, run, start, output, stop, procs, fetch: fetchPage, search: searchWeb, git, history, chatgpt, openrouter, agent: (args, more) => agents(args, { ...more, folder: openRoot }) };

const SYSTEM_ERRORS = {
  ENOENT: 'That file or folder does not exist.', EISDIR: 'That is a folder, not a file.', ENOTDIR: 'Part of that path is a file, not a folder.', EEXIST: 'Part of that path is a file, not a folder.',
  ELOOP: 'That path is a link that cannot be followed.', ENAMETOOLONG: 'That name is too long.', ENOSPC: 'The disk is full.', EROFS: 'That disk is read-only.',
  EACCES: 'This computer refused access to that file or folder.', EBUSY: 'Another program has that file open. Close it there, then try again.',
  EPERM: WINDOWS ? 'Windows refused access. Another program may have that file open.' : `This computer refused access. On a Mac, allow ${IN_APP ? 'Planaria' : 'your terminal'} under System Settings, Privacy & Security, Files and Folders.`,
};

async function readBody(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) throw new Fail('That request is too large.', 'too-big');
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body || []) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Fail('That request is too large.', 'too-big');
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Fail('That request is not valid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Fail('That request is not valid.');
  return body;
}

export async function handle(request) {
  if (request.method !== 'POST' || guard(request.headers)) return refuse();
  try {
    const allowed = !PASS || samePass(request.headers.get('x-planaria-pass'));
    if (!allowed && Number(request.headers.get('content-length') || Infinity) > 1000) return json({ error: 'Refused.', code: 'pass' }, 403);
    const { op, ...args } = await readBody(request);
    if (op === 'pair') return json(redeem(args));
    if (!allowed) return json({ error: IN_APP ? 'This page has no pass. Close Planaria and open it again.' : 'This browser has no pass yet. Run planaria in your terminal, and it opens the app with one.', code: 'pass' }, 403);
    if (op === 'code') return json(newCode());
    if (typeof op !== 'string' || !Object.hasOwn(OPS, op)) throw new Fail('Unknown operation.');
    const port = Number(/:(\d+)$/.exec(request.headers.get('host'))?.[1] || 80);
    const result = await OPS[op](args, { signal: request.signal, ownPort: port, guarded: Boolean(PASS) });
    return result instanceof Response ? result : json(result);
  } catch (error) {
    if (error instanceof Fail || error instanceof WebError || error instanceof AccountError) return json({ error: error.message, code: error.code }, 400);
    if (SYSTEM_ERRORS[error.code]) return json({ error: SYSTEM_ERRORS[error.code], code: error.code }, 400);
    return json({ error: `Something went wrong (${error.code || error.name}).` }, 500); // never a stack trace or a path
  }
}
