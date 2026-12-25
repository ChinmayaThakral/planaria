// Makes `web/`: the light version as plain files, for any host that can serve a folder.
//   npm run web                      to be served at https://<host>/planaria/app/
//   npm run web -- /somewhere/else   at another path, or `npm run web -- /` at the top of an address
// It has no server on your computer behind it, so folders, commands, plans and copies on disk are left out. What that
// server would say in headers is written into the pages.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FRAMES, page } from '../lib/policy.js';

const root = path.dirname(import.meta.dirname);
const base = `/${(process.argv[2] ?? '/planaria/app').replace(/^\/|\/$/g, '')}`.replace(/^\/$/, '');
const work = path.join(root, '.web'); // a copy without the server's parts, because the build takes everything in app/
const out = path.join(root, 'web');
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const stop = (why) => { console.error(why); process.exit(1); };

for (const dir of [work, out]) rmSync(dir, { recursive: true, force: true });
mkdirSync(work);
const server = ['app/api', 'lib/server'].map((dir) => path.join(root, dir));
for (const name of ['app', 'components', 'lib', 'public', 'next.config.mjs', 'package.json']) cpSync(path.join(root, name), path.join(work, name), { recursive: true, filter: (from) => !server.includes(from) });
const built = spawnSync(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'build'], { cwd: work, stdio: 'inherit', env: { ...process.env, PLANARIA_WEB: base, NEXT_TELEMETRY_DISABLED: '1' } });
if (built.status) process.exit(built.status || 1);
renameSync(path.join(work, 'out'), out);
rmSync(work, { recursive: true, force: true });

// The page names the fingerprint of each script it brings, and the browser runs no other. The rules come before anything
// they are about.
const rules = (html, policy) => html.replace(/<meta charset="utf-8"\s*\/?>/i, (first) => `${first}<meta http-equiv="Content-Security-Policy" content="${policy}">`);
const start = path.join(out, 'index.html');
const html = readFileSync(start, 'utf8');
const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
if (/<style|\sstyle="/.test(html)) stop('The page has a style in it that its own rules would block.');
writeFileSync(start, rules(html, page({ script: [...new Set(inline)].join(' ') })));
for (const [name, { policy }] of Object.entries(FRAMES)) { const file = path.join(out, 'sandbox', name); writeFileSync(file, rules(readFileSync(file, 'utf8'), policy)); }
for (const file of [start, ...Object.keys(FRAMES).map((name) => path.join(out, 'sandbox', name))]) if (!readFileSync(file, 'utf8').includes('http-equiv="Content-Security-Policy"')) stop(`${file} got no rules.`);

// There is one page. What the build adds for others, and for addresses that do not exist, is not needed.
for (const name of readdirSync(out)) if (/^(404|_not-found)|\.txt$/.test(name)) rmSync(path.join(out, name), { recursive: true });
writeFileSync(path.join(out, '.nojekyll'), ''); // GitHub would leave out _next otherwise

const left = files(out).filter((file) => { const bytes = readFileSync(file); return [root, '/api/local'].some((text) => bytes.includes(text)); });
if (left.some((file) => readFileSync(file).includes(root))) stop(`These files name ${root}:\n${left.join('\n')}`);
if (!existsSync(start)) stop('The build made no index.html.');
console.log(`web/ is ready for ${base || '/'}: ${files(out).length} files, ${(files(out).reduce((n, f) => n + statSync(f).size, 0) / 1e6).toFixed(1)} MB`);
