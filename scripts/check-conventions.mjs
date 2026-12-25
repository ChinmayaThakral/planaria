// The house rules, run as a command:   npm run check
// No em or en dashes, curly quotes or emoji, no filler phrases, no attribution lines and no decorated comment banners,
// in any file git knows or would add. Links to a file, to a part of a page, or to the wiki have to lead somewhere, nothing in
// the docs may still wait to be filled in, and the version is the same everywhere. Only lib/server/system.js asks which system this is, and it says why.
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

const SITE = 'https://github.com/ChinmayaThakral/planaria/';
const OURS = [`${SITE}blob/main/`, `${SITE}tree/main/`, 'https://raw.githubusercontent.com/ChinmayaThakral/planaria/main/'];
const IN_CODE = /(?:https:\/\/github\.com\/ChinmayaThakral\/planaria|\$\{SITE\})\/((?:blob\/main|tree\/main|wiki)\b[^\s"'`)>]*)/g;

// The names that GitHub gives to the headings of a page.
const text = (file) => readFileSync(path.join(root, file), 'utf8');
const parts = new Map();
function partsOf(file) {
  if (!parts.has(file)) {
    const page = text(file).replace(/^```[\s\S]*?^```/gm, '');
    const headings = [...page.matchAll(/^#{1,6}\s+(.+)$/gm)].map(([, h]) => h.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-'));
    parts.set(file, new Set([...headings, ...[...page.matchAll(/\b(?:name|id)="([^"]+)"/g)].map((m) => m[1])]));
  }
  return parts.get(file);
}
// Where a link leads, as a file here. The pages of the wiki come from wiki/, and those of the project page from docs/.
function leadsTo(file, link) {
  const [to, part] = link.replace(/^\{\{ '\/?([^']*)' \| relative_url \}\}$/, (_, page) => `${path.relative(path.dirname(file), 'docs')}/${page}`).split('#'); // as Jekyll writes it
  const ours = OURS.find((o) => to.startsWith(o));
  if (ours) return [to.slice(ours.length), part];
  if (to === `${SITE}wiki` || to.startsWith(`${SITE}wiki/`)) return [`wiki/${to.slice(SITE.length + 5) || 'Home'}.md`, part];
  if (to === SITE.slice(0, -1)) return ['README.md', part];
  if (/^[a-z]+:/i.test(to)) return [];
  return [to ? path.join(path.dirname(file), file.endsWith('.html') ? to.replace(/\.html$/, '.md') : to) : file, part];
}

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
    if (file.endsWith('.md') && line.includes('{{')) found.push(`${file}:${i + 1}: something still has to be filled in`);
    const links = /\.(md|html)$/.test(file) ? [...line.matchAll(/\]\(([^)\s]+)\)|(?:src|srcset|href)="([^"]+)"/g)].map(([, a, b]) => a || b) : [...line.matchAll(IN_CODE)].map(([, rest]) => SITE + rest);
    for (const link of links) {
      const [to, part] = leadsTo(file, link);
      if (to && !existsSync(path.join(root, to))) found.push(`${file}:${i + 1}: ${link} does not exist`);
      else if (part && /\.(md|html)$/.test(to) && !partsOf(to).has(part)) found.push(`${file}:${i + 1}: ${to} has no part called ${part}`);
    }
  });
}
const { version } = JSON.parse(text('package.json'));
if (!text('lib/version.js').includes(`'${version}'`)) found.push('lib/version.js: not the version in package.json');
if (!text('docs/index.html').includes(`"softwareVersion":"${version}"`)) found.push('docs/index.html: softwareVersion is not the version in package.json');
if (!text('CHANGELOG.md').includes(`\n## ${version}, `)) found.push(`CHANGELOG.md: has no part for ${version}`);
console.log(`${read} files read`);
if (found.length) { console.log(`${found.length} problems:\n  ${found.join('\n  ')}`); process.exit(1); }
console.log('no problems');
