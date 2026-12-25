// Path helpers shared by the browser workspace and the local server.
import { stripInvisible } from './text.js';

// Folders that are huge, generated or private to other tools. Never listed or searched.
export const SKIP_DIRS = new Set([
  '.git', 'node_modules', '.next', 'dist', 'build', 'coverage', '.turbo', '.cache', '.parcel-cache',
  '.vercel', '.svelte-kit', '.nuxt', '.output', '.gradle', '__pycache__', '.venv', 'venv', 'Pods', 'DerivedData',
]);

// {a,b} written out, also one inside of another: a{b,c{d,e}} is ab, acd, ace.
function writeOut(p) {
  const open = p.indexOf('{');
  if (open === -1) return [p];
  const parts = [];
  let depth = 0;
  let from = open + 1;
  for (let i = open; i < p.length; i++) {
    if (p[i] === '{') depth++;
    if (p[i] === '}') depth--;
    if (depth > 1 || (depth && p[i] !== ',')) continue;
    parts.push(p.slice(from, i));
    from = i + 1;
    if (!depth) break;
  }
  const [before, ends] = [p.slice(0, open), writeOut(depth ? p.slice(open + 1) : p.slice(from))];
  if (depth) return ends.map((end) => `${before}{${end}`); // it is never closed, so it is a normal character
  const all = parts.flatMap(writeOut);
  if (all.length * ends.length > 1000) throw new Error('That pattern has too many parts.');
  return all.flatMap((one) => ends.map((end) => before + one + end));
}

// The parts of one pattern: a character, or a test for one character, or a kind of star.
const [NAME, ANY, FOLDERS, INSIDE] = ['*', '**', '**/', 'in'];
function partsOf(text) {
  const p = [...text]; // whole characters, also those that take two places in a string
  const parts = [];
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    const end = c === '[' ? p.indexOf(']', i + 2) : -1;
    if (c === '*' && p[i + 1] === '*') {
      while (p[i + 1] === '*') i++;
      if (p[i + 1] === '/') { i++; parts.push(FOLDERS, INSIDE); } else parts.push(ANY);
    } else if (c === '*') parts.push(NAME);
    else if (c === '?') parts.push((x) => x !== '/');
    else if (end !== -1) {
      let set;
      try { set = new RegExp(`^[${p.slice(i + 1, end).join('').replace(/[\\[]/g, '\\$&').replace(/^!/, '^')}]$`, 'u'); } catch { throw new Error('That pattern is not valid.'); }
      parts.push((x) => x !== '/' && set.test(x));
      i = end;
    } else parts.push(c);
  }
  return parts;
}

// Goes through the path once and keeps every place in the pattern that fits so far. A regular expression would be
// shorter, but one with many stars can run for hours, and models write these.
function fits(parts, path) {
  let now = new Set();
  const add = (set, i) => { if (set.has(i)) return; set.add(i); const part = parts[i]; if (part === NAME || part === ANY) add(set, i + 1); else if (part === FOLDERS) add(set, i + 2); };
  add(now, 0);
  for (const c of path) {
    const next = new Set();
    for (const i of now) {
      const part = parts[i];
      if (part === NAME) { if (c !== '/') add(next, i); }
      else if (part === ANY) add(next, i);
      else if (part === FOLDERS) { if (c !== '/') next.add(i + 1); } // in the name of a folder
      else if (part === INSIDE) { if (c === '/') add(next, i - 1); else next.add(i); }
      else if (typeof part === 'function' ? part(c) : part === c) add(next, i + 1);
    }
    if (!next.size) return false;
    now = next;
  }
  return now.has(parts.length);
}

// Supports * ** ? [abc] {a,b}, in capitals or not. A pattern without a slash matches the file name at any depth.
const folded = (text) => text.normalize('NFC').toLowerCase(); // a Mac may write é as e and an accent
export function globMatcher(pattern) {
  let p = folded(String(pattern)).trim().replace(/^\.?\//, '');
  if (p.length > 300) throw new Error('That pattern is too long.');
  if (!p.includes('/')) p = `**/${p}`;
  const ways = writeOut(p).map((one) => {
    const parts = partsOf(one);
    const plain = parts.slice(parts.findLastIndex((x) => typeof x === 'function' || x.length > 1 || x === '*') + 1).join('');
    return { parts, plain };
  });
  return { test: (path) => { const low = folded(path); return ways.some((w) => low.endsWith(w.plain) && fits(w.parts, low)); } };
}

// The rules of a .gitignore file, for folders that are not a git repository yet.
export function ignoreRules(text) {
  const rules = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, 500).flatMap((line) => {
    const keep = line.startsWith('!');
    let p = keep ? line.slice(1) : line;
    const dirOnly = p.endsWith('/');
    p = p.replace(/\/+$/, '');
    const anchored = p.startsWith('/') || p.includes('/');
    try { return [{ keep, dirOnly, re: globMatcher(anchored ? `./${p.replace(/^\//, '')}`.replace(/^\.\/([^/]+)$/, '$1') : `**/${p}`), top: p.startsWith('/') && !p.slice(1).includes('/') }]; } catch { return []; }
  });
  return (path) => {
    const parts = path.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const part = parts.slice(0, i).join('/');
      let out = false;
      for (const r of rules) if ((!r.dirOnly || i < parts.length) && (!r.top || i === 1) && r.re.test(part)) out = !r.keep;
      if (out) return true; // everything below an ignored folder is ignored
    }
    return false;
  };
}

// A path as this app writes it: without the project folder in front when it is inside, and with / between the names.
// On Windows the folder is C:/work here, and a model may also write C:\work or /c/work, in capitals or not.
const onDrive = (folder) => /^[a-z]:(\/|$)/i.test(folder || '');
export function fromFolder(given, folder) {
  let p = String(given ?? '');
  if (!folder) return p;
  const drive = onDrive(folder);
  if (drive) p = p.replace(/[\\/]+/g, '/').replace(/^\/([a-z])(?=\/|$)/i, '$1:');
  const same = (s) => (drive ? s.toLowerCase() : s);
  const top = folder.endsWith('/') ? folder : `${folder}/`;
  return same(`${p}/`) === same(top) ? '' : same(p).startsWith(same(top)) ? p.slice(top.length) : p;
}
export const isElsewhere = (p, folder) => /^(\/|~(\/|$)|\.\.(\/|$))/.test(p) || (onDrive(folder) && /^[a-z]:/i.test(p));
// The same, also by a way such as src/../../x.
export const leadsOut = (p, folder) => { let depth = 0; return isElsewhere(p, folder) || p.split(/[\\/]/).some((part) => (depth += part === '..' ? -1 : part && part !== '.' ? 1 : 0) < 0); };

const plain = (p) => stripInvisible(String(p)).normalize('NFC').toLowerCase().replace(/\\/g, '/');

// Git runs hooks and config from here, so a file edit in .git is a command in disguise.
export const inGitDir = (p) => plain(p).split('/').some((part) => part === '.git');

// Files that usually hold passwords or keys. Reading one sends it to the model provider.
const SECRET = /(^|\/)(\.env(\.[^/]+)?|\.npmrc|\.netrc|\.pypirc|\.pgpass|\.git-credentials|\.htpasswd|id_(rsa|dsa|ecdsa|ed25519)[^/]*|[^/]+\.(pem|key|p12|pfx|jks|keystore|kdbx|ovpn)|credentials(\.[a-z]+)?|secrets?\.(json|ya?ml|toml|txt)|service[-_]?account[^/]*\.json|terraform\.tfstate(\.backup)?)$/;
const EXAMPLE = /\.(example|sample|template|defaults|dist)$/;
export const isSecretPath = (p) => SECRET.test(plain(p)) && !EXAMPLE.test(plain(p));

// Files other tools run or obey on their own. Changing one can run code later without a prompt.
const AUTORUN = /(^|\/)(\.(vscode|idea|husky|claude|cursor|codex|devcontainer|circleci|gitlab)\/|\.github\/(workflows|actions)\/|(\.envrc|\.npmrc|\.yarnrc(\.yml)?|\.pnpmfile\.cjs|\.mcp\.json|\.gitmodules|\.gitattributes|\.lefthook\.ya?ml|lefthook\.ya?ml|\.pre-commit-config\.ya?ml|claude\.md|agents\.md)$)/;
export const isAutorunPath = (p) => AUTORUN.test(plain(p));
