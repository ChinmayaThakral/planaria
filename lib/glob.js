// Path helpers shared by the browser workspace and the local server.
import { stripInvisible } from './text.js';

// Folders that are huge, generated or private to other tools. Never listed or searched.
export const SKIP_DIRS = new Set([
  '.git', 'node_modules', '.next', 'dist', 'build', 'coverage', '.turbo', '.cache', '.parcel-cache',
  '.vercel', '.svelte-kit', '.nuxt', '.output', '.gradle', '__pycache__', '.venv', 'venv', 'Pods', 'DerivedData',
]);

const escape = (c) => c.replace(/[.+^${}()|[\]\\*?]/g, '\\$&');

// Supports * ** ? [abc] {a,b}. A pattern without a slash matches the file name at any depth.
export function globToRegExp(pattern) {
  let p = String(pattern).trim().replace(/^\.?\//, '');
  if (p.length > 300) throw new Error('That pattern is too long.');
  if (!p.includes('/')) p = '**/' + p;
  let out = '';
  let braces = 0;
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*') {
      if (p[i + 1] === '*') {
        while (p[i + 1] === '*') i++;
        if (p[i + 1] === '/') { i++; out += '(?:[^/]+/)*'; } else out += '.*';
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '[') {
      const end = p.indexOf(']', i + 2);
      if (end === -1) out += '\\[';
      else {
        const body = p.slice(i + 1, end).replace(/\\/g, '\\\\').replace(/^!/, '^');
        out += `[${body}]`;
        i = end;
      }
    } else if (c === '{' && p.indexOf('}', i) !== -1) { out += '(?:'; braces++; }
    else if (c === '}' && braces) { out += ')'; braces--; }
    else if (c === ',' && braces) out += '|';
    else out += escape(c);
  }
  return new RegExp(`^${out}${')'.repeat(braces)}$`, 'i');
}

// The rules of a .gitignore file, for folders that are not a git repository yet.
export function ignoreRules(text) {
  const rules = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, 500).flatMap((line) => {
    const keep = line.startsWith('!');
    let p = keep ? line.slice(1) : line;
    const dirOnly = p.endsWith('/');
    p = p.replace(/\/+$/, '');
    const anchored = p.startsWith('/') || p.includes('/');
    try { return [{ keep, dirOnly, re: globToRegExp(anchored ? `./${p.replace(/^\//, '')}`.replace(/^\.\/([^/]+)$/, '$1') : `**/${p}`), top: p.startsWith('/') && !p.slice(1).includes('/') }]; } catch { return []; }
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
export const isElsewhere = (p, folder) => /^(\/|\.\.(\/|$))/.test(p) || (onDrive(folder) && /^[a-z]:/i.test(p));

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
