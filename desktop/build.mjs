// Puts the desktop app together from the finished package in dist/:   npm run package && node desktop/build.mjs [arm64|x64]
// On a Mac it makes a disk image, on Windows an installer, both in release/. Each system builds its own app, for both
// kinds of chips. Whatever is downloaded has a fixed version and a fixed hash. With --app it stops at the app itself.
// Apple and Microsoft charge for a signature every year, so there is none. The README says what to click the first time.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Electron gives security fixes for its three newest major versions, about half a year for each. A new one needs its hashes
// from SHASUMS256.txt on its release page.
const ELECTRON = '45.8.2';
const ELECTRON_HASH = {
  'darwin-arm64': '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
  'darwin-x64': '5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f',
  'win32-arm64': '5d12016a128e277d8f765daccd6102ceae349f526b6f77879fb7b75fe8a55e94',
  'win32-x64': '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3',
};
const NPM = { url: 'https://registry.npmjs.org/npm/-/npm-11.21.3.tgz', hash: 'ee5fc68e724c4bdba38db9d96d9c661d4e736e4be7001ae44d2fbbaa52159514' };
const RCEDIT = { url: 'https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe', hash: '3e7801db1a5edbec91b49a24a094aad776cb4515488ea5a4ca2289c400eade2a' };
const ID = 'io.github.chinmayathakral.planaria';
const NAMES = { 'darwin-arm64': 'Planaria-mac-apple-silicon', 'darwin-x64': 'Planaria-mac-intel', 'win32-arm64': 'Planaria-windows-arm64', 'win32-x64': 'Planaria-windows-x64' };

const root = path.dirname(import.meta.dirname);
const arch = process.argv.slice(2).find((a) => !a.startsWith('-')) || process.arch;
const target = `${process.platform}-${arch}`;
if (!NAMES[target]) { console.error(`There is no app for ${target}. It can be built on a Mac or on Windows, for arm64 or x64.`); process.exit(1); }
if (!existsSync(path.join(root, 'dist/server.js'))) { console.error('Run "npm run package" first.'); process.exit(1); }
const { version, license, homepage } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const MAC = process.platform === 'darwin';
const release = path.join(root, 'release');
const out = path.join(release, target);
const run = (file, ...args) => execFileSync(file, args, { stdio: ['ignore', 'pipe', 'inherit'] }).toString();
const tar = MAC ? 'tar' : path.join(process.env.SystemRoot, 'System32', 'tar.exe'); // the one in Git for Windows cannot read C:\

async function fetched({ url, hash }) {
  const file = path.join(release, 'downloads', path.basename(url));
  const good = () => existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === hash;
  if (good()) return file;
  mkdirSync(path.dirname(file), { recursive: true });
  console.log(`Downloading ${path.basename(url)}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  if (!good()) throw new Error(`${path.basename(url)} is not the file that was expected.`);
  return file;
}

const zip = await fetched({ url: `https://github.com/electron/electron/releases/download/v${ELECTRON}/electron-v${ELECTRON}-${target}.zip`, hash: ELECTRON_HASH[target] });
const npm = await fetched(NPM);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (MAC) run('ditto', '-x', '-k', zip, out); else run(tar, '-xf', zip, '-C', out);

const contents = path.join(out, 'Planaria.app/Contents');
if (MAC) renameSync(path.join(out, 'Electron.app'), path.dirname(contents));
const resources = MAC ? path.join(contents, 'Resources') : path.join(out, 'resources');
const app = path.join(resources, 'app');

// ---------- what is inside ----------

rmSync(path.join(resources, 'default_app.asar'));
mkdirSync(app);
for (const file of ['main.js', 'preload.cjs', 'server.js']) cpSync(path.join(root, 'desktop', file), path.join(app, file));
cpSync(path.join(root, 'dist'), path.join(app, 'dist'), { recursive: true });
run(tar, '-xzf', npm, '-C', app);
renameSync(path.join(app, 'package'), path.join(app, 'npm'));
writeFileSync(path.join(app, 'package.json'), `${JSON.stringify({ name: 'planaria', productName: 'Planaria', version, type: 'module', main: 'main.js', license, homepage }, null, 2)}\n`);
const licences = path.join(resources, 'licences');
mkdirSync(licences);
for (const file of ['LICENSE', 'ACKNOWLEDGMENTS.md']) cpSync(path.join(root, file), path.join(licences, file));
if (MAC) for (const file of ['LICENSE', 'LICENSES.chromium.html']) renameSync(path.join(out, file), path.join(licences, file === 'LICENSE' ? 'LICENSE.electron' : file));

// ---------- its name and icon ----------

const plist = (file, values, gone = []) => {
  for (const [key, value] of Object.entries(values)) run('plutil', '-replace', key, ...(typeof value === 'string' ? ['-string', value] : ['-json', JSON.stringify(value)]), file);
  for (const key of gone) run('plutil', '-remove', key, file);
};
if (MAC) {
  renameSync(path.join(contents, 'MacOS/Electron'), path.join(contents, 'MacOS/Planaria'));
  rmSync(path.join(resources, 'electron.icns'));
  cpSync(path.join(root, 'desktop/icon.icns'), path.join(resources, 'icon.icns'));
  const project = 'Planaria reads and changes files in the project folder that you open.';
  plist(path.join(contents, 'Info.plist'), {
    CFBundleName: 'Planaria', CFBundleDisplayName: 'Planaria', CFBundleExecutable: 'Planaria', CFBundleIdentifier: ID, CFBundleIconFile: 'icon.icns', CFBundleShortVersionString: version, CFBundleVersion: version,
    NSHumanReadableCopyright: 'MIT licence',
    NSLocalNetworkUsageDescription: 'Planaria talks to the model servers that you add, for example Ollama on another computer.',
    NSDesktopFolderUsageDescription: project, NSDocumentsFolderUsageDescription: project, NSDownloadsFolderUsageDescription: project, NSNetworkVolumesUsageDescription: project, NSRemovableVolumesUsageDescription: project,
    CFBundleDocumentTypes: [{ CFBundleTypeName: 'Folder', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Alternate', LSItemContentTypes: ['public.folder'] }],
  }, ['ElectronAsarIntegrity', 'NSAudioCaptureUsageDescription', 'NSBluetoothAlwaysUsageDescription', 'NSBluetoothPeripheralUsageDescription', 'NSCameraUsageDescription', 'NSMicrophoneUsageDescription']);
  const frameworks = path.join(contents, 'Frameworks');
  for (const file of readdirSync(frameworks).filter((f) => /^Electron Helper.*\.app$/.test(f))) {
    const [old, name] = [file.slice(0, -4), file.slice(0, -4).replace('Electron', 'Planaria')];
    const inside = path.join(frameworks, file, 'Contents');
    renameSync(path.join(inside, 'MacOS', old), path.join(inside, 'MacOS', name));
    plist(path.join(inside, 'Info.plist'), { CFBundleName: name, CFBundleDisplayName: name, CFBundleExecutable: name, CFBundleIdentifier: `${ID}.helper${(/\((\w+)\)/.exec(name)?.[1] || '').toLowerCase()}`, CFBundleVersion: version });
    renameSync(path.join(frameworks, file), path.join(frameworks, `${name}.app`));
  }
  // A Mac with an M chip starts nothing without a signature. This one holds no name, it only seals the files.
  run('codesign', '--force', '--deep', '--sign', '-', path.dirname(contents));
  run('codesign', '--verify', '--deep', '--strict', path.dirname(contents));
} else {
  const exe = path.join(out, 'Planaria.exe');
  renameSync(path.join(out, 'electron.exe'), exe);
  const texts = { ProductName: 'Planaria', FileDescription: 'Planaria', CompanyName: 'Planaria', LegalCopyright: 'MIT licence', InternalName: 'Planaria', OriginalFilename: 'Planaria.exe' };
  run(await fetched(RCEDIT), exe, '--set-icon', path.join(root, 'desktop/icon.ico'), '--set-file-version', version, '--set-product-version', version, ...Object.entries(texts).flatMap(([key, value]) => ['--set-version-string', key, value]));
}
console.log(`The app is in ${path.relative(root, out)}`);
if (process.argv.includes('--app')) process.exit(0);

// ---------- one file to download ----------

const file = path.join(release, `${NAMES[target]}${MAC ? '.dmg' : '.exe'}`);
rmSync(file, { force: true });
if (MAC) {
  const stage = path.join(release, `stage-${arch}`);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage);
  run('ditto', path.dirname(contents), path.join(stage, 'Planaria.app'));
  symlinkSync('/Applications', path.join(stage, 'Applications'));
  for (let i = 1; ; i++) { try { run('hdiutil', 'create', '-quiet', '-volname', 'Planaria', '-srcfolder', stage, '-format', 'ULMO', '-ov', file); break; } catch (e) { if (i === 4) throw e; } } // now and then the disk is busy
  rmSync(stage, { recursive: true });
} else {
  const inno = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].map((d) => path.join(process.env[d] || '', d === 'LOCALAPPDATA' ? 'Programs' : '', 'Inno Setup 6', 'ISCC.exe')).find((f) => existsSync(f));
  if (!inno) { console.error('Inno Setup 6 is missing. Get it from https://jrsoftware.org/isdl.php'); process.exit(1); }
  run(inno, '/Qp', `/DVersion=${version}`, `/DSource=${out}`, `/DArch=${arch === 'x64' ? 'x64compatible' : 'arm64'}`, `/DId=${ID}`, `/O${release}`, `/F${NAMES[target]}`, path.join(root, 'desktop/setup.iss'));
}
console.log(`${path.relative(root, file)}: ${(readFileSync(file).length / 1e6).toFixed(0)} MB`);
