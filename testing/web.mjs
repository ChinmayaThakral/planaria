// The web version, from the outside:   npm run web && node testing/web.mjs
// It is served the way GitHub Pages does it, as plain files below a path, without any header of our own. A pretend model
// and a pretend OpenRouter answer, and nothing leaves this computer. PLANARIA_BROWSER=firefox or webkit takes another
// engine. Needs Python 3 and Playwright, like testing/run.mjs.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pack, unpack } from '../lib/carry.js';

const root = path.dirname(import.meta.dirname);
const engine = process.env.PLANARIA_BROWSER || 'chromium';
const KEY = 'fake-key-for-tests-1234';
if (!existsSync(path.join(root, 'web/index.html'))) { console.error('Run "npm run web" first.'); process.exit(2); }
const launcher = createRequire(import.meta.url)('playwright')[engine];
const listening = (server) => new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve(server.address().port)); });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
const host = createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  let file = pathname.startsWith('/planaria/app/') ? path.join(root, 'web', path.normalize(pathname.slice('/planaria/app/'.length))) : '';
  if (file && existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (pathname === '/frame.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<iframe src="/planaria/app/" style="width:900px;height:600px"></iframe>'); return; }
  if (!file || !existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).slice(1)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
const APP = `http://localhost:${await listening(host)}/planaria/app/`;
const free = createServer();
const port = await listening(free);
await new Promise((r) => { free.close(r); });
const temp = mkdtempSync(path.join(os.tmpdir(), 'planaria-web-'));
const model = spawn(process.platform === 'win32' ? 'python' : 'python3', ['-I', path.join(import.meta.dirname, 'mock_server.py'), String(port)], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PLANARIA_HISTORY: temp, TMPDIR: temp, TEMP: temp, TMP: temp } });
const MOCK = `http://127.0.0.1:${port}`;
for (let i = 0; i < 100 && !await fetch(`${MOCK}/log`).then(() => true, () => false); i++) await sleep(100);
process.on('exit', () => { model.kill(); rmSync(temp, { recursive: true, force: true, maxRetries: 5 }); });
const requests = async () => (await (await fetch(`${MOCK}/log`)).json()).filter((e) => e.body?.messages);

const browser = await launcher.launch();
const problems = [];
let expected = null; // what the browser says while a test does something wrong on purpose
let failed = 0;
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, ...(engine !== 'firefox' && { isMobile: true }) };
// One device: it has a store of its own, and OpenRouter answers it with the pretend model. `sent` holds what it asked for.
async function device({ ready = true, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 }, acceptDownloads: true, ...options });
  context.setDefaultTimeout(12_000);
  await context.addInitScript(({ mock, key, given, finger }) => {
    if (window !== window.top) return;
    const real = window.fetch;
    window.fetch = (input, init) => real(String(input?.url || input).replace('https://openrouter.ai/api/v1', `${mock}/v1`), init);
    window.stores = []; // the connections to the store, which a browser may cut
    const { open } = IDBFactory.prototype;
    IDBFactory.prototype.open = function connect(...a) { const r = open.apply(this, a); r.addEventListener('success', () => window.stores.push(r.result)); return r; };
    window.shared = []; // stands in for the menu that a phone opens to share something
    if (finger) Object.assign(navigator, { canShare: ({ files }) => /\.txt$/.test(files[0].name), share: async ({ files }) => { window.shared.push([files[0].name, await files[0].text()]); } });
    if (!given || localStorage.getItem('planaria:providers')) return;
    localStorage.setItem('planaria:providers', JSON.stringify([{ id: 'openrouter', key }]));
    localStorage.setItem('planaria:settings', JSON.stringify({ lastModel: { provider: 'openrouter', id: 'mock/coder' } }));
  }, { mock: MOCK, key: KEY, given: ready, finger: Boolean(options.hasTouch) });
  const sent = [];
  context.on('request', (r) => { sent.push(r.url()); if (/\/api\/local/.test(r.url())) problems.push('It asked for a server on this computer'); });
  await context.route((url) => /^https?:$/.test(url.protocol) && !['localhost', '127.0.0.1'].includes(url.hostname), (route) => { problems.push(`This would have left the computer: ${route.request().url()}`); route.abort(); });
  return windowIn(context, sent);
}
async function windowIn(context, sent) {
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !expected?.test(m.text())) problems.push(m.text().slice(0, 300)); });
  await page.goto(APP);
  await page.getByTestId('app').waitFor();
  const at = (id) => page.getByTestId(id);
  const until = async (look, what, ms = 12_000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await look(); if (v) return v; await sleep(40); } throw new Error(`Timed out waiting for ${what}`); };
  const said = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="user-message"], [data-testid="assistant-message"]')].map((x) => x.textContent).join('\n'));
  const idle = () => until(() => page.evaluate(() => document.querySelector('[data-testid="send"]')?.getAttribute('aria-label') === 'Send'), 'the end of the work');
  const ask = async (words) => { await at('composer-input').fill(words); await at('send').click(); await sleep(60); await idle(); return said(); };
  const menu = async (what) => { if (!await at('sidebar').count()) await at('show-sidebar').click(); await page.locator('[data-testid="session-row"].current [data-testid="row-menu"]').click(); await at(what).click(); };
  const save = async () => { const [got] = await Promise.all([page.waitForEvent('download'), menu('row-save')]); return readFileSync(await got.path(), 'utf8'); };
  const open = async (text, name = 'x.planaria') => { await at('open-file-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) }); };
  const titles = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="session-row"]')].map((x) => x.textContent.trim()).filter((x) => x !== 'New session'));
  const toasts = async () => (await at('toast').allTextContents()).join(' / ');
  const tab = async (id) => { if (!await at('pane').count()) await at('toggle-pane').click(); await at(`tab-${id}`).click(); };
  // The words of every conversation in the store, read past the app.
  const kept = () => page.evaluate(() => new Promise((done) => {
    const r = indexedDB.open('planaria', 1);
    r.onsuccess = () => {
      const tx = r.result.transaction(['sessions', 'items']);
      const [heads, items] = ['sessions', 'items'].map((x) => tx.objectStore(x).getAll());
      const keys = tx.objectStore('items').getAllKeys();
      tx.oncomplete = () => { r.result.close(); const by = new Map(items.result.map((it, i) => [keys.result[i].join(), it])); done(heads.result.filter((s) => s.order?.length).map((s) => s.order.map((id) => by.get(`${s.id},${id}`)?.text ?? 'MISSING').join(' '))); };
    };
  }));
  return { page, at, until, said, idle, ask, menu, save, open, titles, toasts, tab, kept, sent, context };
}
const stored = (w, word) => w.until(async () => (await w.kept()).join().includes(word), `${word} in the store`);
let who = null; // whose toasts tell more when a test fails
const test = async (name, run) => {
  let why = '';
  try { const got = await run(); if (got !== true) why = `got ${JSON.stringify(got)?.slice(0, 600)}`; } catch (e) { why = e.message.split('\n')[0]; }
  if (why && who) why += ` (the app says: ${await who.toasts().catch(() => '')})`;
  if (why) failed++;
  console.log(why ? `FAIL  ${name}  ->  ${why}` : `pass  ${name}`);
};
const file = (text) => Object.assign(new Blob([text]), { name: 'saved' });

// ---------- the start ----------

const a = await device({ ready: false });
who = a;
await test('it starts from plain files, and asks for nothing else', async () => (await a.at('no-key-notice').innerText()).includes('light version') && a.sent.every((url) => url.startsWith(APP)));
await test('in a small window, no room is wasted while the note at the start is cut off', async () => {
  const wrong = [];
  for (const [width, height] of [[1280, 600], [390, 700], [375, 553]]) {
    await a.page.setViewportSize({ width, height });
    const [hidden, under] = await a.page.evaluate(() => { const w = document.querySelector('.welcome'); return [w.scrollHeight - w.clientHeight, window.innerHeight - document.querySelector('.composer-wrap').lastElementChild.getBoundingClientRect().bottom]; });
    if (hidden > 1 && under > 12) wrong.push({ width, height, hidden, under });
  }
  await a.page.setViewportSize({ width: 1300, height: 850 });
  return wrong.length === 0 || wrong;
});
await test('pulling at the edge of the page neither reloads nor leaves it', async () => { const got = await a.page.evaluate(() => [document.documentElement, document.body].map((x) => getComputedStyle(x).overscrollBehavior).join()); return got === 'none,none' || got; });
await test('the first words are still there after a reload, before anything was sent', async () => {
  await a.at('composer-input').fill('A first request');
  await a.page.reload();
  return await a.until(async () => await a.at('composer-input').inputValue() === 'A first request', 'the words') && await a.at('session-row').count() === 1;
});
await test('somebody who says no at OpenRouter comes back to where they were', async () => {
  await a.context.route('https://openrouter.ai/auth**', (route) => { route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(new URL(route.request().url()).searchParams.get('callback_url'))})</script>` }); });
  await a.at('openrouter-signin').click();
  await a.until(async () => (await a.toasts().catch(() => '')).includes('OpenRouter was not connected.'), 'a word about it');
  return a.page.url() === APP && await a.at('no-key-notice').count() === 1 && await a.at('composer-input').inputValue() === 'A first request';
});
await test('one click connects OpenRouter, and only this page can turn the answer into a key', async () => {
  await a.context.unroute('https://openrouter.ai/auth**');
  let asked = null;
  await a.context.route('https://openrouter.ai/auth**', (route) => { asked = new URL(route.request().url()).searchParams; route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${asked.get('callback_url')}?code=a-code-from-openrouter`)})</script>` }); });
  let given = null;
  await a.context.route(`${MOCK}/v1/auth/keys`, (route) => { if (route.request().method() === 'POST') given = route.request().postDataJSON(); route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, contentType: 'application/json', body: JSON.stringify({ key: KEY }) }); });
  await a.at('openrouter-signin').click();
  await a.at('menu-model').waitFor();
  await a.until(() => a.at('model-option').count(), 'the models');
  const proof = createHash('sha256').update(given.code_verifier).digest('base64url');
  const secret = await a.page.evaluate(() => sessionStorage.getItem('planaria:secret'));
  const words = await a.at('composer-input').inputValue();
  return (words === 'A first request' && asked.get('callback_url') === APP && asked.get('code_challenge_method') === 'S256' && asked.get('code_challenge') === proof && given.code === 'a-code-from-openrouter' && given.code_verifier.length >= 43 && a.page.url() === APP && secret === null) || { asked: String(asked), given, url: a.page.url(), secret, words };
});
await test('an answer that nobody asked for changes nothing', async () => {
  let tried = 0;
  a.page.on('request', (r) => { if (r.url().includes('/auth/keys')) tried++; });
  await a.page.goto(`${APP}?code=somebody-elses`);
  await a.at('app').waitFor();
  await a.until(async () => (await a.toasts()).includes('began in another window'), 'a word about it');
  return (tried === 0 && a.page.url() === APP) || { tried, url: a.page.url() };
});

for (const [what, options] of [['a computer', {}], ['a phone', PHONE]]) {
  await test(`from the first words to the first answer, on ${what}`, async () => {
    const c = await device({ ready: false, ...options });
    who = c;
    await c.context.route('https://openrouter.ai/auth**', (route) => { route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${new URL(route.request().url()).searchParams.get('callback_url')}?code=a-code`)})</script>` }); });
    await c.context.route(`${MOCK}/v1/auth/keys`, (route) => { route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, contentType: 'application/json', body: JSON.stringify({ key: KEY }) }); });
    await c.at('composer-input').fill('remember CHERRY');
    await c.at('send').click(); // nothing is connected yet
    await c.at('menu-model').getByTestId('openrouter-signin').click();
    await c.at('model-option').filter({ hasText: 'Mock Coder' }).first().click();
    await c.at('send').click();
    await c.until(async () => (await c.said()).includes('I will remember that.'), 'the answer');
    const said = await c.said();
    await c.context.close();
    who = a;
    return said.startsWith('remember CHERRY') || said;
  });
}

// ---------- working ----------

await test('a model answers, and the next one gets every word', async () => {
  await a.at('pill-model').click();
  await a.at('model-search').fill('mock/coder');
  await a.at('model-option').first().click();
  await a.ask('remember APRICOT');
  await a.at('pill-mode').click();
  await a.at('mode-accept').click();
  await a.ask('write file');
  await a.at('pill-model').click();
  await a.at('model-search').fill('mock/thinker');
  await a.at('model-option').first().click();
  const said = await a.ask('recall');
  const [last] = (await requests()).slice(-1);
  const words = JSON.stringify(last.body.messages);
  return (said.includes('The word was APRICOT') && last.model === 'mock/thinker' && words.includes('second line') && !words.includes('fetch_url')) || said;
});
expected = /Content.Security.Policy|example\.com/i;
await test('a page that a model wrote runs cut off from the app', async () => {
  await a.ask('make page');
  await a.at('preview-frame').waitFor();
  const frame = await a.until(() => a.page.frames().find((f) => f.url().includes('sandbox/preview.html')), 'the frame');
  await a.until(() => frame.evaluate(() => document.querySelector('#t')?.textContent.startsWith('Alive')).catch(() => false), 'the page in it');
  return frame.evaluate(async () => {
    const no = async (job) => { try { await job(); return 'worked'; } catch { return 'refused'; } };
    return [self.origin === 'null', await no(() => localStorage.length), await no(() => parent.document.title), await no(() => fetch('https://example.com/'))].join();
  }).then((got) => got === 'true,refused,refused,refused' || got);
});
await sleep(200);
expected = null;
await test('a script that a model wrote runs in a box of its own', async () => { await a.at('composer-input').fill('run js'); await a.at('send').click(); await a.at('allow-once').click(); await a.idle(); return JSON.stringify((await requests()).at(-1).body.messages).includes('sum 6'); });
await test('there is no tool that would need a computer behind it', async () => { const names = (await requests()).at(-1).body.tools.map((t) => t.function.name); return (names.includes('write_file') && !names.some((n) => ['run_command', 'fetch_url', 'web_search', 'start_process'].includes(n))) || names; });
expected = /status of 400/; // the pretend DeepSeek wants its own thinking back, like the real one, and then gets it
await test('a team works at the same time there too, and a goal goes on until it is reached', async () => {
  await a.at('pill-team').click();
  for (const name of ['mock/thinker', 'mock/deep']) { await a.at('model-search').fill(name); await a.until(async () => await a.at('model-option').count() === 1, name); await a.at('model-option').click(); }
  await a.at('pill-team').click();
  const said = await a.ask('lead the team');
  const goal = await a.ask('/goal grow the file');
  return (said.includes('Put together: FOUND-ALPHA FOUND-BETA') && goal.includes('Goal reached')) || { said: said.slice(-300), goal: goal.slice(-300) };
});
expected = null;
await test('after a reload everything is there', async () => { const before = await a.said(); await a.page.reload(); await a.at('app').waitFor(); await a.until(async () => (await a.said()).includes('APRICOT'), 'the conversation'); return await a.said() === before; });

// ---------- its own rules ----------

expected = /Content.Security.Policy|example\.com/i;
await test('only its own scripts run', async () => {
  const got = await a.page.evaluate(async () => {
    const one = document.createElement('script');
    one.textContent = 'window.intruder = true;';
    document.body.append(one);
    const picture = new Image();
    const blocked = new Promise((r) => { document.addEventListener('securitypolicyviolation', (e) => { if (e.violatedDirective.startsWith('img-src')) r('blocked'); }); setTimeout(r, 3000, 'not blocked'); });
    picture.src = 'https://example.com/leak.png?words';
    return [window.intruder === undefined, await blocked].join();
  });
  return got === 'true,blocked' || got;
});
await sleep(200);
expected = null;
await test('another site cannot lay something over it', async () => {
  const page = await a.context.newPage();
  await page.goto(new URL('/frame.html', APP).href);
  const inside = page.frameLocator('iframe');
  await inside.getByText('Open Planaria in a tab of its own').waitFor();
  const got = await inside.locator('[data-testid="app"]').count();
  await page.close();
  return got === 0;
});
await test('the box for scripts does nothing when somebody opens it by itself', async () => {
  const page = await a.context.newPage();
  await page.goto(`${APP}sandbox/script.html`);
  await page.evaluate(() => { window.ran = false; window.postMessage({ planaria: 'run', id: 1, code: 'window.ran = true' }, '*'); });
  await sleep(300);
  const got = await page.evaluate(() => window.ran);
  await page.close();
  return got === false;
});

// ---------- taking a conversation along ----------

let saved = '';
const b = await device();
await test('a saved conversation goes on in another browser, word for word', async () => {
  saved = await a.save();
  who = b;
  await b.open(saved);
  await b.until(async () => (await b.said()).includes('APRICOT'), 'the conversation');
  const [there, here] = [await a.said(), await b.said()];
  const { items } = await unpack(file(saved));
  const said = await b.ask('recall');
  return (there === here && items.length > 8 && !saved.includes(KEY) && said.split('The word was APRICOT').length === 3) || { there, here, said };
});
await test('and back: the first one gets what is new, and nothing twice', async () => {
  const back = await b.save();
  who = a;
  await a.open(back);
  await a.until(async () => (await a.said()).split('The word was APRICOT').length === 3, 'what is new');
  await a.open(back); // once more, by mistake
  await a.until(async () => (await a.toasts()).includes('already'), 'a word about it');
  return (await a.titles()).length === 1 && await a.said() === await b.said();
});
await test('when both went on, both stay', async () => {
  await a.ask('hello from a');
  await b.ask('hello from b');
  await a.open(await b.save());
  await a.until(async () => (await a.toasts()).includes('goes on from where it stood in the file'), 'the end of it'); // the list has both of them a little before that
  const both = await a.titles();
  const words = [];
  for (const i of [0, 1]) { await a.at('session-row').nth(i).locator('button').first().click(); await a.until(async () => (await a.said()).includes('hello from'), 'the words'); words.push(await a.said()); }
  return (both.length === 2 && words.some((w) => w.includes('hello from a') && !w.includes('hello from b')) && words.some((w) => w.includes('hello from b') && !w.includes('hello from a')) && words.every((w) => w.includes('APRICOT'))) || { both, words };
});
await test('something else is refused with a reason', async () => { await a.open('# Notes', 'notes.md'); return a.until(async () => (await a.toasts()).includes('notes.md is not a conversation from Planaria.'), 'the reason'); });

// ---------- a conversation from a folder on your computer ----------

const FOLDER = '/Users/somebody/work/shop';
const by = { key: 'mhome::deepseek', name: 'DeepSeek', on: 'Home PC' };
const talk = [
  { id: 's1', at: 1, type: 'user', text: 'The code word is PERSIMMON. Fix the price in shop.js.' },
  { id: 's2', at: 2, type: 'assistant', text: 'I look at it first.', by, calls: [{ id: 'c1', name: 'read_file', args: '{"path":"shop.js"}' }] },
  { id: 's3', at: 3, type: 'tool', callId: 'c1', name: 'read_file', what: 'shop.js', status: 'done', output: '1\tconst price = 41; // SEEN-BEFORE', by },
  { id: 's4', at: 4, type: 'assistant', text: 'It is 42 now.', by },
];
const fromComputer = pack({ id: 'shopshop0001', title: 'The shop', named: true, created: 1, updated: 2, folder: FOLDER, files: {}, originals: { 'shop.js': 'old' }, model: { provider: 'mhome', id: 'deepseek' }, mode: 'bypass', seen: { home: 3 }, saved: 5, order: talk.map((it) => it.id) }, talk, '0.0.0').join('');
const phone = await device(PHONE);
await test('on a phone it fits, and says where the folder is', async () => {
  who = phone;
  await phone.open(fromComputer).catch(async () => { await phone.at('show-sidebar').click(); await phone.open(fromComputer); });
  await phone.until(async () => (await phone.said()).includes('PERSIMMON'), 'the conversation');
  const wide = await phone.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  await phone.tab('files');
  const note = await phone.at('away').innerText();
  await phone.at('pane-close').click();
  return (wide[0] <= wide[1] && note.includes(FOLDER) && note.includes('on your computer')) || { wide, note };
});
await test('on a phone the keyboard only comes when you tap into a field, Return makes a new line, and nothing makes the page zoom', async () => {
  const typing = () => phone.page.evaluate(() => /INPUT|TEXTAREA/.test(document.activeElement?.tagName));
  const small = () => phone.page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox], [type=radio], [type=range]), select, textarea')].filter((x) => parseFloat(getComputedStyle(x).fontSize) < 16).map((x) => x.dataset.testid || x.className));
  const box = phone.at('composer-input');
  const seen = [];
  const look = async (where) => { await sleep(150); if (await typing()) seen.push(`${where} opens the keyboard`); seen.push(...(await small()).map((x) => `${where}: ${x} is small`)); };
  await phone.page.reload();
  await box.waitFor();
  await look('the start');
  await phone.at('pill-model').click();
  await phone.at('model-search').waitFor();
  await look('the list of models');
  await phone.page.keyboard.press('Escape');
  await phone.at('show-sidebar').click();
  await look('the sidebar');
  await phone.at('open-settings').click();
  await phone.at('dialog').waitFor();
  await look('Settings');
  await phone.at('dialog-close').click();
  const row = async (what) => { if (!await phone.at('sidebar').count()) await phone.at('show-sidebar').click(); await what.click(); };
  for (const which of ['a new session', 'the same new session']) { await row(phone.at('new-session')); await look(which); }
  await row(phone.page.locator('.row-main', { hasText: 'The shop' }));
  await look('another conversation');
  await box.fill('one');
  await box.press('Enter');
  await box.pressSequentially('two');
  const text = await box.inputValue();
  await box.fill('');
  return (!seen.length && text === 'one\ntwo') || { seen, text };
});
await test('a model there knows everything, and that it cannot touch the folder now', async () => {
  const answer = await phone.ask('write file');
  const all = (await requests()).slice(-2).map((r) => r.body);
  const [system] = all[0].messages;
  const words = JSON.stringify(all[0].messages);
  const tools = all[0].tools.map((t) => t.function.name).sort().join();
  return (tools === 'ask_user,mark_chapter,update_plan,wrap_up' && JSON.stringify(system).includes(FOLDER) && /nobody can reach it/.test(JSON.stringify(system)) && ['PERSIMMON', 'SEEN-BEFORE', 'It is 42 now.'].every((w) => words.includes(w)) && /does not work here/.test(JSON.stringify(all[1].messages.at(-1)))) || { tools, answer, last: all[1].messages.at(-1) };
});
await test('from a phone it goes where you share it to, and the computer gets all of it back', async () => {
  await phone.ask('remember MANGO');
  await phone.menu('row-save');
  const [name, text] = await phone.until(() => phone.page.evaluate(() => window.shared[0]), 'the shared file');
  const { head, items } = await unpack(file(text));
  return (name === 'the-shop.planaria.txt' && head.id === 'shopshop0001' && head.folder === FOLDER && head.seen.home === 3 && Object.keys(head.seen).length === 2 && JSON.stringify(items.slice(0, 4).map((it) => [it.id, it.text, it.output])) === JSON.stringify(talk.map((it) => [it.id, it.text, it.output])) && items.some((it) => it.text === 'remember MANGO')) || { name, head, items: items.length };
});
await test('what began in a browser and moved into a folder at the computer is away here, and loses no private file', async () => {
  const c = await device();
  who = c;
  await c.at('composer-input').fill('write file');
  await c.at('send').click();
  await c.at('allow-once').click();
  await c.idle();
  const { head, items } = await unpack(file(await c.save()));
  const more = [{ id: 'desk1', at: 9, type: 'user', text: 'Now in my folder' }, { id: 'desk2', at: 10, type: 'assistant', text: 'It is in the FOLDER now.', by }];
  await c.open(pack({ ...head, folder: FOLDER, seen: { ...head.seen, home: 1 }, order: [...head.order, 'desk1', 'desk2'] }, [...items, ...more], '0.0.0').join(''));
  await c.until(async () => (await c.said()).includes('It is in the FOLDER now.'), 'what was said there');
  await c.tab('files');
  const note = await c.at('away').innerText();
  const again = (await unpack(file(await c.save()))).head;
  return (note.includes(FOLDER) && again.folder === FOLDER && again.files['notes.txt'] === 'first line\nsecond line\n' && (await c.titles()).length === 1) || { note, folder: again.folder, files: again.files };
});

await test('above the keyboard of an iPhone, which lies over the page, the box and the last answer stay in sight', async () => {
  const c = await device(PHONE);
  who = c;
  const visible = async (height, scale = 1) => {
    await c.page.evaluate((now) => new Promise((drawn) => {
      for (const [k, v] of Object.entries(now)) Object.defineProperty(window.visualViewport, k, { configurable: true, get: () => v });
      window.visualViewport.dispatchEvent(new Event('resize'));
      document.querySelector('[data-testid="transcript"]')?.dispatchEvent(new Event('scroll')); // one from before, which was still on its way
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(drawn)));
    }), { height, scale });
    return c.page.evaluate(() => { const place = (id) => { const all = document.querySelectorAll(`[data-testid="${id}"]`); const { top, bottom } = all[all.length - 1].getBoundingClientRect(); return { top, bottom }; }; return { title: place('session-title'), box: place('composer-input'), answer: document.querySelector('[data-testid="assistant-message"]') && place('assistant-message') }; });
  };
  const fresh = await visible(420);
  await visible(844);
  for (const words of ['one', 'two', 'three', 'four', 'five', 'six']) await c.ask(words);
  const open = await visible(420);
  const closed = await visible(844);
  const zoomed = await visible(420, 2); // two fingers, and no keyboard
  await c.page.evaluate(() => { const { scrollIntoView } = Element.prototype; Element.prototype.scrollIntoView = function show(...a) { window.shown = [this.dataset.testid, ...a]; return scrollIntoView.apply(this, a); }; });
  await c.at('composer-input').focus();
  const strip = await visible(110); // too little for the app, so only the box can be in sight
  strip.shown = await c.page.evaluate(() => JSON.stringify(window.shown));
  return (zoomed.box.top > 600 && strip.box.top > 600 && strip.shown === '["composer-input",{"block":"end"}]' && fresh.box.top > 40 && fresh.box.bottom < 380 && open.title.top >= 0 && open.box.bottom < 420 && open.answer.top > open.title.bottom && open.answer.bottom < open.box.top && closed.box.top > 600 && closed.answer.bottom < closed.box.top) || { fresh, open, closed, zoomed, strip };
});
await test('and so do menus and dialogs, with the field you type in', async () => {
  const c = await device(PHONE);
  who = c;
  const keyboard = async (open) => { await c.page.evaluate((high) => { Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => high }); window.visualViewport.dispatchEvent(new Event('resize')); }, open ? 420 : 844); await sleep(200); };
  const inside = (what) => c.page.evaluate((what) => { const { top, bottom } = (what === 'field' ? document.activeElement : document.querySelector(what)).getBoundingClientRect(); return top >= 0 && bottom <= 420 ? '' : `${what} is from ${Math.round(top)} to ${Math.round(bottom)}`; }, what);
  const wrong = [];
  await c.at('pill-model').click();
  await c.page.locator('[data-testid="menu-model"] input').first().focus();
  await sleep(1000); // the list has asked all servers, and is not drawn again by itself
  await keyboard(true);
  wrong.push(await inside('[data-testid="menu-model"]'), await inside('field'));
  await keyboard(false);
  await c.page.keyboard.press('Escape');
  await c.at('show-sidebar').click();
  await keyboard(true);
  wrong.push(await inside('[data-testid="sidebar"]'));
  await keyboard(false);
  await c.at('open-settings').click();
  await c.page.locator('.dialog input:visible').last().focus();
  await keyboard(true);
  wrong.push(await inside('.dialog'), await inside('field'));
  return wrong.every((x) => !x) || wrong.filter(Boolean).join(', ');
});
// Phones do this to pages in the background. How it looks from the page depends on when it happens.
for (const [when, cut] of [
  ['while nothing is going on', () => { for (const db of window.stores.splice(0)) db.close(); }],
  ['in the middle of saving', () => { const { transaction } = IDBDatabase.prototype; const dead = new Set(window.stores.splice(0)); IDBDatabase.prototype.transaction = function start(...a) { const tx = transaction.apply(this, a); if (dead.has(this)) Promise.resolve().then(() => tx.abort()); return tx; }; }],
]) await test(`when the browser cuts the connection to its store ${when}, everything is saved over a new one`, async () => {
  const c = await device();
  who = c;
  await c.ask('remember MANGO');
  await stored(c, 'MANGO');
  await c.page.evaluate(cut);
  await c.ask('remember PAPAYA');
  const kept = await c.until(async () => { const text = (await c.kept()).join(); return text.includes('PAPAYA') && text; }, 'the new words in the store');
  const said = await c.toasts();
  return (kept.includes('MANGO') && !said.includes('saved')) || { said, kept };
});
// From now on the browser has no room for anything new. It says so at the end of a save, or at once.
const full = async (w, atOnce = false) => {
  await w.page.evaluate((now) => {
    const [proto, name] = now ? [IDBObjectStore.prototype, 'put'] : [IDBTransaction.prototype, 'commit'];
    const real = proto[name];
    window.roomy = () => { proto[name] = real; };
    const error = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    proto[name] = now ? () => { throw error(); } : function end() { Object.defineProperty(this, 'error', { get: error }); this.abort(); };
  }, atOnce);
};
const roomy = (w) => w.page.evaluate(() => { window.roomy(); window.dispatchEvent(new Event('blur')); });
const shut = (w) => w.page.goto(`${APP}icon.svg`);
const has = (text, words) => ['MANGO', 'PAPAYA', 'LEMON', 'KIWI'].every((w) => text.includes(w) === words.includes(w)) && !text.includes('MISSING');
const closedFirst = async (a, b) => {
  await shut(a);
  const [note] = await b.page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('planaria:late:')).map(([, v]) => JSON.parse(v).items.map((it) => it.text).join(' ')));
  if (!note?.includes('PAPAYA') || note.includes('MANGO')) throw new Error(`the note of the closed window has: ${note}`); // only what is new, or it is too large for the small store
  await b.page.reload();
  await b.at('app').waitFor();
};
// The browser has no room for what is new in the first window, and the second one goes on from the older version.
for (const [when, then, atOnce] of [
  ['when there is room again', async (a) => {
    const save = () => a.page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await save(); // still full, so the second version cannot be kept yet either
    await sleep(500);
    await roomy(a);
  }],
  ['when you write in the first window again', async (a) => {
    await a.page.evaluate(() => window.roomy());
    await a.at('composer-input').fill('remember LEMON');
    await a.at('send').click();
    await a.until(async () => await a.at('composer-input').inputValue() === 'remember LEMON' && (await a.titles()).length === 2, 'your message in the box, and both versions');
    await a.at('send').click();
    return ['MANGO', 'PAPAYA', 'LEMON'];
  }],
  ['when the first window is closed', closedFirst],
  ['when the first window is closed, and its save broke at once', closedFirst, true],
]) await test(`words that could not be saved stay, also after another window went on: ${when}`, async () => {
  const a = await device();
  who = a;
  await a.ask('remember MANGO');
  await stored(a, 'MANGO');
  await full(a, atOnce);
  await a.ask('remember PAPAYA');
  await a.until(async () => (await a.toasts()).includes('has no room left'), 'a word about it');
  const b = await windowIn(a.context, a.sent);
  await b.until(async () => (await b.said()).includes('MANGO'), 'the conversation in the second window');
  await b.ask('remember KIWI');
  await stored(b, 'KIWI');
  const first = await then(a, b) || ['MANGO', 'PAPAYA'];
  let now = [];
  try { return await b.until(async () => { now = await b.kept(); return now.length === 2 && now.some((x) => has(x, first)) && now.some((x) => has(x, ['MANGO', 'KIWI'])); }, 'both versions'); } catch (e) { return { why: e.message, now }; }
});
for (const [when, then, atOnce] of [
  ['goes on with it, and keeps the new name', async (a) => {
    await roomy(a);
    await a.until(async () => (await a.said()).includes('KIWI') && (await a.titles()).join() === 'Fruit', 'what the other window said');
  }],
  ['takes nothing away when it is closed', async (a, b) => { await shut(a); await b.page.reload(); await b.at('app').waitFor(); }, true],
]) await test(`a window that could not save a new name, while another one went on, ${when}`, async () => {
  const a = await device();
  who = a;
  await a.ask('remember MANGO');
  await stored(a, 'MANGO');
  await full(a, atOnce);
  await a.menu('row-rename');
  await a.at('rename-input').fill('Fruit');
  await a.at('rename-input').press('Enter');
  await a.until(async () => (await a.toasts()).includes('has no room left'), 'a word about it');
  const b = await windowIn(a.context, a.sent);
  await b.until(async () => (await b.said()).includes('MANGO'), 'the conversation in the second window');
  await b.ask('remember KIWI');
  await stored(b, 'KIWI');
  await then(a, b);
  await sleep(700);
  const now = await b.kept();
  return (now.length === 1 && has(now[0], ['MANGO', 'KIWI'])) || { now };
});
await test('a file that could not be saved takes nothing away from a window that went on with it', async () => {
  const a = await device();
  await a.ask('remember MANGO');
  const saved = await a.save();
  const c = await device();
  who = c;
  await full(c, true);
  await c.open(saved);
  await c.until(async () => (await c.said()).includes('MANGO') && (await c.toasts()).includes('has no room left'), 'what is in the file, and a word about it');
  const d = await windowIn(c.context, c.sent);
  await d.open(saved);
  await d.until(async () => (await d.said()).includes('MANGO'), 'the same in the second window');
  await d.ask('remember KIWI');
  await stored(d, 'KIWI');
  await roomy(c);
  await sleep(700);
  const now = await d.kept();
  return now.some((x) => has(x, ['MANGO', 'KIWI'])) || { now };
});
await test('before a window goes on, it has the last words of one that was closed and could not save them', async () => {
  const a = await device();
  await a.ask('remember MANGO');
  await stored(a, 'MANGO');
  const b = await windowIn(a.context, a.sent);
  who = b;
  await b.until(async () => (await b.said()).includes('MANGO'), 'the conversation in the second window');
  await full(a);
  await a.ask('remember PAPAYA');
  await a.until(async () => (await a.toasts()).includes('has no room left'), 'a word about it');
  await b.idle();
  await shut(a);
  await b.at('composer-input').fill('remember KIWI');
  await b.at('send').click();
  await b.until(async () => (await b.said()).includes('PAPAYA') && await b.at('composer-input').inputValue() === 'remember KIWI', 'its last words, and your message in the box');
  await b.at('send').click();
  let now = [];
  try { return await b.until(async () => { now = await b.kept(); return now.length === 1 && has(now[0], ['MANGO', 'PAPAYA', 'KIWI']); }, 'all of it in one'); } catch (e) { return { why: e.message, now }; }
});
await test('the last words of an answer that was cut off may arrive late, and hold nobody up', async () => {
  const c = await device();
  who = c;
  await c.at('composer-input').fill('slow');
  await c.at('send').click();
  await c.until(async () => (await c.said()).includes('word12'), 'a part of the answer');
  await c.at('stop').click();
  await c.at('stopped-label').waitFor();
  await c.idle();
  await sleep(700);
  await c.page.evaluate(() => new Promise((done) => { // what the window that was closed had saved last
    const r = indexedDB.open('planaria', 1);
    r.onsuccess = () => {
      const tx = r.result.transaction(['sessions', 'items'], 'readwrite');
      const [heads, items] = ['sessions', 'items'].map((x) => tx.objectStore(x));
      heads.openCursor().onsuccess = ({ target: { result: at } }) => { if (at) { at.update({ ...at.value, saved: at.value.saved + 1, seen: { ...at.value.seen, elsewhere: 1 } }); at.continue(); } };
      items.openCursor().onsuccess = ({ target: { result: at } }) => { if (at) { if (at.value.stopped) at.update({ ...at.value, text: `${at.value.text} LATE` }); at.continue(); } };
      tx.oncomplete = () => { r.result.close(); done(); };
    };
  }));
  const said = await c.ask('remember MANGO');
  return (said.includes('LATE') && said.includes('MANGO') && !(await c.toasts())) || { said: said.slice(-300), toasts: await c.toasts() };
});
await test('a save that was kept although the answer about it got lost makes no second version', async () => {
  const c = await device();
  who = c;
  await c.ask('remember MANGO');
  await stored(c, 'MANGO');
  await c.page.evaluate(() => {
    const { commit } = IDBTransaction.prototype;
    IDBTransaction.prototype.commit = function lost() {
      IDBTransaction.prototype.commit = commit;
      window.lost = true;
      this.addEventListener('complete', () => this.cut());
      Object.defineProperties(this, { oncomplete: { set() {} }, onabort: { set(tell) { this.cut = tell; } }, error: { get: () => new DOMException('Connection to Indexed Database server lost.', 'UnknownError') } });
      commit.call(this);
    };
  });
  await c.ask('remember PAPAYA');
  await sleep(700);
  const [now, titles] = [await c.kept(), await c.titles()];
  return (await c.page.evaluate(() => window.lost) && now.length === 1 && has(now[0], ['MANGO', 'PAPAYA']) && titles.length === 1) || { now, titles };
});
await test('a save that breaks in the middle takes nothing away', async () => {
  const c = await device();
  who = c;
  await c.ask('remember MANGO');
  await stored(c, 'MANGO');
  await c.page.evaluate(() => { // once at the end, so that the next save writes all of it again, and that one breaks at the first record
    const { commit } = IDBTransaction.prototype;
    IDBTransaction.prototype.commit = function cut() {
      IDBTransaction.prototype.commit = commit;
      IDBObjectStore.prototype.put = () => { throw new DOMException('It cannot be cloned.', 'DataCloneError'); };
      Object.defineProperty(this, 'error', { get: () => new DOMException('The quota has been exceeded.', 'QuotaExceededError') });
      this.abort();
    };
  });
  await c.ask('remember PAPAYA');
  await c.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await sleep(500);
  const now = await c.kept();
  return (now.length === 1 && now[0].includes('MANGO') && !now[0].includes('MISSING')) || { now };
});
await test('when a browser lets no website store anything, the page says what to do', async () => {
  const c = await device();
  who = null;
  await c.page.addInitScript(() => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get: () => { throw new DOMException('Access is denied for this document.', 'SecurityError'); } }); });
  const before = problems.length;
  await c.page.reload();
  const text = await c.page.locator('.broken').innerText();
  problems.length = before; // the browser reports it, as it should
  return /Allow cookies and site data for this page/.test(text) || text;
});
await test('when it cannot open what it keeps, it says so instead of looking empty', async () => {
  const c = await device();
  who = c;
  await c.ask('remember MANGO');
  await c.page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('Connection to Indexed Database server lost.', 'UnknownError'); }; });
  await c.page.reload();
  return c.until(async () => (await c.toasts()).includes('could not open what it keeps. Reload to try again.'), 'a word about it');
});

// ---------- machines of your own, from an address with https ----------

// The published page has such an address, and every browser has rules for what it may open then. Here the page has a made-up
// one, and the files come from the server above. For Chrome, a port of this computer plays a machine in your network.
const SITE = 'https://planaria.test';
const NAMES = ['mac-mini', 'mac-mini.tail1234.ts.net', '100.101.102.103'];
const NETWORK = [`--host-resolver-rules=${NAMES.map((name) => `MAP ${name} 127.0.0.1:${port}`).join(', ')}`, `--ip-address-space-overrides=127.0.0.1:${port}=local`];
who = null;
async function connect(address, { answer, args } = {}) {
  const own = args && await launcher.launch({ args });
  const context = await (own || browser).newContext({ viewport: { width: 1300, height: 850 } });
  context.setDefaultTimeout(12_000);
  await context.route(`${SITE}/**`, async (route) => { await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(SITE, new URL(APP).origin) }) }); });
  await context.addInitScript(() => { window.limits = []; const { timeout } = AbortSignal; AbortSignal.timeout = (ms) => { window.limits.push(ms); return timeout.call(AbortSignal, ms); }; });
  if (answer === 'yes') await context.grantPermissions(['local-network-access'], { origin: SITE });
  const page = await context.newPage();
  const at = (id) => page.getByTestId(id);
  if (answer === 'no') {
    const chrome = await context.newCDPSession(page);
    const { targetInfo: { browserContextId } } = await chrome.send('Target.getTargetInfo');
    for (const name of ['loopback-network', 'local-network']) await chrome.send('Browser.setPermission', { permission: { name }, setting: 'denied', origin: SITE, browserContextId });
  }
  await page.goto(`${SITE}/planaria/app/`);
  await at('notice-open-settings').click();
  await at('machine-add').click();
  await at('kind-openai').click();
  await at('machine-name').fill('Mac mini');
  await at('machine-address').fill(address);
  await at('machine-key').fill(KEY);
  await at('machine-save').click();
  const result = at('machine-result').filter({ hasNotText: 'Connecting' });
  await result.waitFor();
  const got = { text: await result.innerText(), patient: await page.evaluate(() => window.limits.includes(60_000)) };
  if (/found/.test(got.text)) {
    await at('machine-done').click();
    await at('model-option').filter({ hasText: 'Mock Coder' }).first().click();
    await at('composer-input').fill('remember CHERRY');
    await at('send').click();
    await at('assistant-message').filter({ hasText: 'I will remember that.' }).waitFor();
  }
  await context.close();
  await own?.close();
  return got;
}
if (engine === 'webkit') await test('Safari opens no machine without https, and the app says that instead of blaming the machine', async () => { const { text } = await connect(MOCK); return text.startsWith(`Safari does not open ${MOCK} from a page like this`) || text; });
else await test('a machine on this computer answers, once you have said yes', async () => { const got = await connect(MOCK, { answer: 'yes' }); return (/found/.test(got.text) && !got.patient) || got; });
if (engine === 'chromium') {
  await test('a machine in your network answers to its name, and through Tailscale', async () => { const got = await Promise.all(NAMES.map((name) => connect(`${name}:11434`, { answer: 'yes', args: NETWORK }))); return got.every((x) => /found/.test(x.text)) || got; });
  await test('while the browser asks, there is time to answer, also for an address with https', async () => { const got = [await connect(MOCK), await connect(`https://${NAMES[1]}`, { args: NETWORK })]; return got.every((x) => x.patient && /and that you said yes when the browser asked/.test(x.text)) || got; });
  await test('after a no, the app says where to change it', async () => {
    const got = [await connect(MOCK, { answer: 'no' }), await connect('mac-mini:11434', { answer: 'no', args: NETWORK })];
    return (/not to let the page reach programs on this device. You can change that/.test(got[0].text) && /reach your network/.test(got[1].text) && !got[0].patient) || got;
  });
}

await browser.close();
host.close();
host.closeAllConnections();
if (problems.length) console.log(`Page errors:\n${[...new Set(problems)].join('\n')}`);
console.log(failed || problems.length ? `${failed} failed` : 'the web version works');
writeFileSync(path.join(temp, 'done'), ''); // the folder goes with the program
process.exit(failed || problems.length ? 1 : 0);
