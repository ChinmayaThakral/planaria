// Makes `dist/`: the finished app with the few parts of Next.js it uses, so that nobody who installs the package has to
// install or build anything. Run it before `npm pack` and `npm publish`: this repository switches off install scripts, so
// npm does not run it by itself.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const from = path.join(root, '.next-package');
const dist = path.join(root, 'dist');
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : [path.join(dir, d.name)]));

rmSync(from, { recursive: true, force: true });
rmSync(dist, { recursive: true, force: true });
const built = spawnSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], { cwd: root, stdio: 'inherit', env: { ...process.env, PLANARIA_PACKAGE: '1', NEXT_TELEMETRY_DISABLED: '1' } });
if (built.status) process.exit(built.status || 1);

cpSync(path.join(from, 'standalone'), dist, { recursive: true });
cpSync(path.join(from, 'static'), path.join(dist, '.next-package/static'), { recursive: true });
cpSync(path.join(root, 'public'), path.join(dist, 'public'), { recursive: true });
cpSync(path.join(from, 'BUILD_ID'), path.join(dist, 'BUILD_ID'));

// Only what the app needs goes out. The build follows file names in the code, and has packed the whole project that way
// before, with its git history.
const needed = ['.next-package', 'BUILD_ID', 'lib', 'node_modules', 'package.json', 'public', 'server.js'];
const odd = readdirSync(dist).filter((name) => !needed.includes(name));
if (odd.length) { console.error(`The build packed things that do not belong: ${odd.join(', ')}. Look for file names in lib/server that it could not follow.`); process.exit(1); }

// The build notes the folder it ran in, which would tell everybody the name of your account. On Windows it writes that
// folder in three ways.
const names = [...new Set([JSON.stringify(root).slice(1, -1), root, root.replaceAll('\\', '/')])];
for (const file of files(dist)) {
  if (!/\.(js|json|mjs|cjs|map|rsc|html|body|meta)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  const clean = names.reduce((t, name) => t.replaceAll(name, '.'), text);
  if (clean !== text) writeFileSync(file, clean);
}
const left = files(dist).filter((file) => { const bytes = readFileSync(file); return names.some((name) => bytes.includes(name)); });
if (left.length) { console.error(`These files still name ${root}:\n${left.join('\n')}`); process.exit(1); }
if (!existsSync(path.join(dist, 'server.js'))) { console.error('The build made no server.js.'); process.exit(1); }
rmSync(from, { recursive: true, force: true });
console.log(`dist/ is ready: ${files(dist).length} files, ${(files(dist).reduce((n, f) => n + statSync(f).size, 0) / 1e6).toFixed(1)} MB`);
