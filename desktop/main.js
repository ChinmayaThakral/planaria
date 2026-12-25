// The desktop app: a window around the same page and the same local server as the `planaria` command. Electron brings the
// browser and Node.js, and npm lies beside it, so nothing has to be installed before. desktop/build.mjs puts it together.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { BrowserWindow, Menu, app, clipboard, dialog, ipcMain, nativeTheme, screen, session, shell } from 'electron';

const HERE = import.meta.dirname;
const MAC = process.platform === 'darwin';
const SITE = 'https://github.com/ChinmayaThakral/planaria';
// What a page keeps belongs to its address, so the port is the same every time. The `planaria` command has 8766.
const PORT = Number(process.env.PLANARIA_PORT) || 8769;
const ORIGIN = `http://localhost:${PORT}`;
const PASS = randomBytes(32).toString('base64url'); // another one at every start, known to this app and its server only
const DATA = app.getPath('userData');
const HIDDEN = process.env.PLANARIA_HIDDEN === '1'; // for the tests, so that no window jumps up while somebody works
const LOG = path.join(DATA, 'server.log');
const REMEMBERED = path.join(DATA, 'window.json');

const ours = (url) => { try { return new URL(url).origin === ORIGIN; } catch { return false; } };
const isFolder = (p) => Boolean(p && statSync(p, { throwIfNoEntry: false })?.isDirectory());
const remembered = (() => { try { return JSON.parse(readFileSync(REMEMBERED, 'utf8')) || {}; } catch { return {}; } })();
const remember = (more) => { Object.assign(remembered, more); try { writeFileSync(REMEMBERED, JSON.stringify(remembered)); } catch { /* it opens in the usual size next time */ } };

let win = null;
let server = null;
let ending = false;
let wanted = ''; // a folder to open as soon as the page is there

// ---------- the local server ----------

// An app that is not started from a terminal knows nothing of the PATH that the shell sets up, where claude, git or node
// may be. So the shell is asked, the way VS Code does it.
const SHELLS = /\/(zsh|bash|sh|dash|ksh|fish)$/;
function shellEnv() {
  if (!MAC) return Promise.resolve(process.env);
  const usual = { ...process.env, PATH: [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin')].join(':') };
  return new Promise((resolve) => {
    const mark = randomBytes(9).toString('hex');
    const mine = os.userInfo().shell || '';
    const ask = `'${process.execPath.replaceAll("'", "'\\''")}' -p '"${mark}" + JSON.stringify(process.env) + "${mark}"'`;
    const child = spawn(SHELLS.test(mine) ? mine : '/bin/zsh', ['-ilc', ask], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'ignore'], detached: true });
    const late = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* it just ended */ } resolve(usual); }, 8000);
    let said = '';
    child.stdout.on('data', (d) => { said += d; });
    child.on('error', () => { clearTimeout(late); resolve(usual); });
    child.on('close', () => { clearTimeout(late); try { resolve({ ...process.env, ...JSON.parse(said.split(mark)[1]) }); } catch { resolve(usual); } });
  });
}

const taken = (host) => new Promise((resolve) => {
  const line = connect({ port: PORT, host });
  const say = (answer) => { line.destroy(); resolve(answer); };
  line.setTimeout(1000, () => say(false)).on('connect', () => say(true)).on('error', () => say(false));
});
// The page gets a code that works once, as from the command.
const newCode = () => new Promise((resolve, reject) => {
  const ask = request({ host: '127.0.0.1', port: PORT, path: '/api/local', method: 'POST', timeout: 5000, headers: { 'Content-Type': 'application/json', 'X-Planaria': '1', 'X-Planaria-Pass': PASS } }, (res) => {
    let text = '';
    res.on('data', (d) => { text += d; }).on('error', reject).on('end', () => { try { resolve(JSON.parse(text).code); } catch (e) { reject(e); } });
  });
  ask.on('timeout', () => ask.destroy(new Error('no answer'))).on('error', reject).end('{"op":"code"}');
});
const lastWords = () => { try { return readFileSync(LOG, 'utf8').trim().split('\n').slice(-12).join('\n'); } catch { return ''; } };

async function startServer() {
  // Something else on this port would look like the app, so it is never opened.
  if ((await Promise.all(['127.0.0.1', '::1'].map(taken))).includes(true)) throw new Error(`Another program on this computer uses port ${PORT}, and Planaria needs it. Close that program, then open Planaria again.`);
  const env = await shellEnv();
  const log = openSync(LOG, 'w', 0o600);
  const child = spawn(process.execPath, [path.join(HERE, 'server.js')], {
    cwd: path.join(HERE, 'dist'), windowsHide: true, stdio: ['ignore', log, log, 'ipc'],
    env: { ...env, LANG: env.LANG || 'en_US.UTF-8', ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(PORT), NEXT_TELEMETRY_DISABLED: '1', PLANARIA_PASS: PASS, PLANARIA_NPM: path.join(HERE, 'npm', 'bin', 'npm-cli.js') },
  });
  closeSync(log);
  server = child;
  let ready = false;
  child.on('error', () => {}).on('exit', () => { if (server === child) server = null; if (ready && !ending) stopped(); });
  for (const end = Date.now() + 30_000; Date.now() < end && server === child;) {
    const code = await newCode().catch(() => '');
    if (code) { ready = true; return code; }
    await new Promise((r) => { setTimeout(r, 60); });
  }
  child.kill();
  throw new Error(`The local server did not start.\n\n${lastWords()}`);
}

// It hears that the line is cut, ends what it has started, and goes. The same happens when this app crashes.
const endServer = () => new Promise((resolve) => {
  if (!server) { resolve(); return; }
  const child = server;
  const late = setTimeout(() => child.kill('SIGKILL'), 4000);
  child.on('exit', () => { clearTimeout(late); resolve(); });
  if (child.connected) child.disconnect(); else child.kill();
});

// The page keeps its pass, so with a new server it goes on where it was.
async function stopped() {
  const { response } = await dialog.showMessageBox(win, { type: 'error', message: 'The local server of Planaria has stopped.', detail: `Without it there are no files and no commands.\n\n${lastWords()}`, buttons: ['Start it again', 'Quit'], defaultId: 0, cancelId: 1 });
  if (response === 1) { app.quit(); return; }
  await startServer().catch(giveUp);
}
async function giveUp(e) {
  if (HIDDEN) console.error(e.message); else await dialog.showMessageBox(win, { type: 'error', message: 'Planaria cannot start.', detail: e.message, buttons: ['Quit'] });
  app.quit();
}

// ---------- the window ----------

const address = (parts) => `${ORIGIN}/#${new URLSearchParams(parts)}`;
function openFolder(folder) {
  if (!isFolder(folder)) return;
  if (win?.isMinimized()) win.restore();
  win?.focus();
  if (win && ours(win.webContents.getURL())) win.loadURL(address({ folder })); else wanted = folder;
}
async function pickFolder() {
  const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Open', message: 'Pick a project folder' });
  return filePaths[0] || '';
}

function createWindow() {
  const { x, y, width = 1280, height = 860, maximized } = remembered;
  const area = screen.getDisplayMatching({ x: x ?? 0, y: y ?? 0, width, height }).workArea;
  const seen = x >= area.x - 40 && y >= area.y && x < area.x + area.width - 100 && y < area.y + area.height - 100; // that screen may be gone
  win = new BrowserWindow({
    show: !HIDDEN,
    ...(seen && { x, y }), width: Math.min(width, area.width), height: Math.min(height, area.height), minWidth: 420, minHeight: 420, title: 'Planaria', autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#181818' : '#FAF9F5', // as in app/globals.css
    webPreferences: { preload: path.join(HERE, 'preload.cjs'), spellcheck: MAC }, // elsewhere the word lists would come from Google
  });
  if (maximized) win.maximize();
  const { webContents: contents } = win;
  win.on('close', () => { remember({ ...win.getNormalBounds(), maximized: win.isMaximized() }); });
  win.on('closed', () => { win = null; });
  win.on('session-end', quitNow); // Windows shuts down
  win.on('focus', () => { if (!MAC) win.flashFrame(false); });
  contents.on('will-prevent-unload', (e) => {
    const go = ending || dialog.showMessageBoxSync(win, { type: 'question', message: 'A reply is still being written. Stop it?', detail: 'What is there so far is kept.', buttons: ['Stop it', 'Keep working'], defaultId: 1, cancelId: 1 }) === 0;
    if (go) e.preventDefault();
  });
  contents.on('render-process-gone', (_, { reason }) => { if (reason !== 'clean-exit' && !ending) contents.reload(); });
  contents.on('context-menu', (_, p) => {
    const can = p.editFlags;
    const items = [
      ...p.dictionarySuggestions.map((word) => ({ label: word, click: () => contents.replaceMisspelling(word) })),
      p.dictionarySuggestions.length && { type: 'separator' },
      /^https?:/.test(p.linkURL) && { label: 'Copy Link', click: () => clipboard.writeText(p.linkURL) },
      p.isEditable && { role: 'cut', enabled: can.canCut },
      (p.isEditable || p.selectionText.trim()) && { role: 'copy', enabled: can.canCopy },
      p.isEditable && { role: 'paste', enabled: can.canPaste },
      p.isEditable && { role: 'selectAll' },
    ].filter(Boolean);
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
}

// Links open in the browser. The window itself never leaves the app, and it may only do what the page needs.
const outside = (url) => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url).catch(() => {}); };
app.on('web-contents-created', (_, contents) => {
  contents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  contents.on('will-navigate', (e) => { if (!ours(e.url)) { e.preventDefault(); outside(e.url); } });
  contents.on('will-attach-webview', (e) => e.preventDefault());
});
const ALLOWED = ['notifications', 'clipboard-sanitized-write', 'persistent-storage'];
function setPermissions() {
  session.defaultSession.setPermissionRequestHandler((_, what, answer, about) => answer(ALLOWED.includes(what) && about.isMainFrame && ours(about.requestingUrl)));
  session.defaultSession.setPermissionCheckHandler((_, what, origin, about) => ALLOWED.includes(what) && about.isMainFrame && ours(origin));
}

// What the page may ask for, see desktop/preload.cjs. The frames in it run code that a model wrote, and may ask nothing.
const isPage = (e) => Boolean(win) && e.senderFrame === win.webContents.mainFrame && ours(e.senderFrame.url);
ipcMain.handle('pick-folder', (e) => (isPage(e) ? pickFolder() : ''));
ipcMain.on('theme', (e, theme) => { if (isPage(e) && ['light', 'dark', 'system'].includes(theme) && theme !== nativeTheme.themeSource) { nativeTheme.themeSource = theme; remember({ theme }); } });
ipcMain.on('nudge', (e) => { if (isPage(e)) { if (MAC) app.dock.bounce('informational'); else win.flashFrame(true); } });

function setMenu() {
  const tell = (what) => () => win?.webContents.send('menu', what);
  const settings = { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: tell('settings') };
  const line = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(MAC ? [{ role: 'appMenu', submenu: [{ role: 'about' }, line, settings, line, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, line, { role: 'quit' }] }] : []),
    { label: 'File', submenu: [
      { label: 'New Session', accelerator: 'CmdOrCtrl+Shift+O', click: tell('new') },
      { label: 'Open Folder…', accelerator: 'CmdOrCtrl+O', click: () => pickFolder().then(openFolder) },
      line, ...(MAC ? [{ role: 'close' }] : [settings, line, { role: 'quit' }]),
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, line, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, line, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [
      { label: 'Planaria Help', click: () => outside(`${SITE}/wiki`) },
      { label: 'When Something Does Not Work', click: () => outside(`${SITE}/wiki/Troubleshooting`) },
      { label: 'Look for a Newer Version', click: () => outside(`${SITE}/releases/latest`) },
      { label: 'Report a Problem', click: () => outside(`${SITE}/issues`) },
      ...(MAC ? [] : [line, { role: 'about' }]),
    ] },
  ]));
}

// ---------- the life of the app ----------

// Without a question. What a model has written so far is kept.
function quitNow() { ending = true; app.quit(); }
const QUIT = '--quit'; // how the installer of another version asks, because it needs these files, see setup.iss
const folderIn = (args, from) => { const given = args.slice(1).filter((a) => !a.startsWith('-')).map((a) => path.resolve(from, a)); return given.find(isFolder) || ''; };
app.on('open-file', (e, file) => { e.preventDefault(); openFolder(file); }); // dropped on the icon in the Dock
app.on('second-instance', (_, args, from) => {
  if (args.includes(QUIT)) { quitNow(); return; }
  if (win?.isMinimized()) win.restore();
  win?.focus();
  openFolder(folderIn(args, from));
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', (e) => {
  if (!server) return;
  e.preventDefault();
  ending = true;
  endServer().then(() => app.quit());
});

if (!app.requestSingleInstanceLock() || process.argv.includes(QUIT)) app.quit();
else {
  mkdirSync(DATA, { recursive: true, mode: 0o700 });
  if (HIDDEN && MAC) app.setActivationPolicy('accessory'); // not in the Dock either
  if (!MAC) app.setAppUserModelId('io.github.chinmayathakral.planaria'); // as in setup.iss, or Windows shows no notifications
  if (['light', 'dark'].includes(remembered.theme)) nativeTheme.themeSource = remembered.theme;
  app.setAboutPanelOptions({ applicationName: 'Planaria', applicationVersion: app.getVersion(), version: '', copyright: `MIT licence. Made with Electron ${process.versions.electron}.`, website: SITE });
  app.whenReady().then(open).catch(giveUp); // not awaited here, because Electron is only ready once this file has run
}

async function open() {
  setPermissions();
  setMenu();
  createWindow();
  const code = await startServer();
  const folder = wanted || folderIn(process.argv, process.cwd());
  await win?.loadURL(address({ code, ...(folder && { folder }) }));
}
