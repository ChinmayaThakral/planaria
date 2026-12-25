// The house rules, run as a command:   npm run check
// No em or en dashes, curly quotes or emoji, no filler phrases, no attribution lines and no decorated comment banners,
// in any file git knows or would add. Links between files have to lead somewhere, nothing in the docs may still wait to be
// filled in, and the version is the same everywhere. Only lib/server/system.js asks which system this is, and it says why.
// The forbidden characters are kept as numbers, so this file passes its own check.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.dirname(import.meta.dirname);
const SELF = 'scripts/check-conventions.mjs'; // holds the phrases by definition
const CHARS = { 0x2014: 'em dash', 0x2013: 'en dash', 0x2018: 'curly quote', 0x2019: 'curly quote', 0x201c: 'curly quote', 0x201d: 'curly quote' };
const EMOJI = [[0x1f300, 0x1faff], [0x2600, 0x27bf], [0x2b00, 0x2bff], [0xfe0f, 0xfe0f]];
const PHRASES = ['it is worth noting', 'seamlessly', 'robust and scalable', 'delve into', 'game changing', 'game-changing', 'unlock the power of', 'cutting edge', 'cutting-edge', 'blazingly fast', 'supercharge', 'generated with', 'co-authored-by:'];
const SYSTEM = /\bprocess\.(platform|arch)\b|\bos\.(platform|arch|type|machine)\(/;
const BANNER = /^\s*(?:#|\/\/|\/\*|\*|<!--)?\s*([=#*])\1{4,}\s*(?:\*\/|-->)?\s*$/;

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root }).toString().split('\n').filter(Boolean);
const found = [];
let read = 0;
for (const file of new Set(files)) {
  let bytes;
  try { bytes = readFileSync(path.join(root, file)); } catch { continue; } // deleted, but not committed yet
  if (bytes.includes(0)) continue; // a picture
  read++;
  bytes.toString('utf8').split('\n').forEach((line, i) => {
    for (const c of line) {
      const n = c.codePointAt(0);
      if (CHARS[n]) found.push(`${file}:${i + 1}: ${CHARS[n]}`); else if (EMOJI.some(([a, b]) => n >= a && n <= b)) found.push(`${file}:${i + 1}: emoji`);
    }
    if (file === SELF) return;
    for (const p of PHRASES) if (line.toLowerCase().includes(p)) found.push(`${file}:${i + 1}: "${p}"`);
    if (BANNER.test(line)) found.push(`${file}:${i + 1}: decorated banner`);
    if (/^(app|components|lib)\//.test(file) && file !== 'lib/server/system.js' && SYSTEM.test(line)) found.push(`${file}:${i + 1}: asks for the system in a way that the build answers, see lib/server/system.js`);
    if (!file.endsWith('.md')) return;
    if (line.includes('{{')) found.push(`${file}:${i + 1}: something still has to be filled in`);
    for (const [, a, b] of line.matchAll(/\]\(([^)\s]+)\)|(?:src|srcset|href)="([^"]+)"/g)) {
      const to = (a || b).split('#')[0];
      if (to && !/^[a-z]+:/i.test(to) && !existsSync(path.join(root, path.dirname(file), to))) found.push(`${file}:${i + 1}: ${to} does not exist`);
    }
  });
}
const text = (file) => readFileSync(path.join(root, file), 'utf8');
const { version } = JSON.parse(text('package.json'));
if (!text('lib/version.js').includes(`'${version}'`)) found.push('lib/version.js: not the version in package.json');
if (!text('CHANGELOG.md').includes(`\n## ${version}, `)) found.push(`CHANGELOG.md: has no part for ${version}`);
console.log(`${read} files read`);
if (found.length) { console.log(`${found.length} problems:\n  ${found.join('\n  ')}`); process.exit(1); }
console.log('no problems');
