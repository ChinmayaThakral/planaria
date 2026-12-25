// The same conversation in two windows: two tabs of one browser, or the desktop app and a browser, which share only the
// copies on disk. Nothing that was said in either of them may get lost. Part of testing/run.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const APP = 'http://localhost:8767/';
const MOCK = 'http://127.0.0.1:8768';
const KEY = 'fake-key-for-tests-1234';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

export async function twoWindows(browser, check, watch, port, disk) {
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  context.setDefaultTimeout(15_000);
  await context.addInitScript(({ mock, key }) => {
    if (window !== window.top) return;
    const real = window.fetch;
    window.fetch = (input, init) => real(String(input?.url || input).replace('https://openrouter.ai/api/v1', `${mock}/v1`), init); // nothing may leave this computer
    if (localStorage.getItem('planaria:providers')) return;
    localStorage.setItem('planaria:providers', JSON.stringify([{ id: 'mhome1', kind: 'openai', name: 'Home PC', baseUrl: `${mock}/v1`, key, window: null }]));
    localStorage.setItem('planaria:settings', JSON.stringify({ lastModel: { provider: 'mhome1', id: 'mock/coder' } }));
  }, { mock: MOCK, key: KEY });
  const errors = [];
  await fetch(`${APP}api/local`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Planaria': '1' }, body: JSON.stringify({ op: 'copies', what: 'wipe' }) }); // what the tests before have left on disk

  const open = async (address = APP) => {
    const page = await context.newPage();
    watch(page);
    page.on('pageerror', (e) => errors.push(e.stack.split('\n').slice(0, 4).join(' ')));
    await page.goto(address);
    await page.getByTestId('app').waitFor();
    const at = (id) => page.getByTestId(id);
    const box = at('composer-input');
    const until = async (look, what, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await look(); if (v) return v; await sleep(50); } throw new Error(`Timed out waiting for ${what}`); };
    const said = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="user-message"], [data-testid="assistant-message"]')].map((x) => x.textContent).join('\n'));
    const idle = () => until(() => page.evaluate(() => document.querySelector('[data-testid="send"]')?.getAttribute('aria-label') === 'Send' && !document.querySelector('[data-testid="elsewhere"]')), 'the end of the work');
    const say = async (words) => { await box.fill(words); await at('send').click(); };
    const titles = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="session-row"]')].map((x) => x.textContent.trim()).filter((x) => x !== 'New session'));
    // Everything that this place keeps, as text, and whether a message is missing somewhere.
    const kept = () => page.evaluate(async () => {
      const db = await new Promise((done, no) => { const o = indexedDB.open('planaria', 1); o.onsuccess = () => done(o.result); o.onerror = () => no(o.error); });
      const all = (name) => new Promise((done) => { const q = db.transaction(name).objectStore(name).getAll(); q.onsuccess = () => done(q.result); });
      const items = new Map((await all('items')).map((x) => [x.id, x]));
      const list = (await all('sessions')).filter((s) => !s.gone).map((s) => s.order.map((id) => items.get(id)?.text ?? (items.has(id) ? '' : 'MISSING')).join('\n'));
      db.close();
      return list.filter(Boolean);
    });
    const menu = async (what) => { await page.evaluate(() => document.querySelector('[data-testid="session-row"].current [data-testid="row-menu"]').click()); await at(what).click(); };
    return { page, at, box, until, said, idle, say, titles, kept, menu, ask: async (words) => { await say(words); await sleep(60); await idle(); }, comeBack: () => page.evaluate(() => window.dispatchEvent(new Event('focus'))) };
  };
  const count = (text, word) => text.split(word).length - 1;
  let windows = {};
  const test = async (name, run) => {
    let why = '';
    try { if (!await run()) why = 'not as expected'; } catch (e) { why = e.message.split('\n')[0]; }
    for (const [who, w] of why ? Object.entries(windows).filter(([, x]) => x) : []) why += await Promise.all([w.titles(), w.said().then((x) => x.replace(/(word\d+ ?)+/g, '…').slice(-420)), w.box.inputValue(), w.at('toast').allTextContents(), w.page.evaluate(() => [...document.querySelectorAll('.composer button, [data-testid="elsewhere"]')].map((x) => x.getAttribute('aria-label') || x.textContent))]).then((x) => `\n      ${who}: ${JSON.stringify(x).slice(0, 700)}`, () => '');
    check(why ? `${name}  ->  ${why}` : name, !why);
  };

  let app = null;
  let a = await open();
  await a.ask('remember APPLE');
  await sleep(600);
  let b = await open();
  await b.until(async () => (await b.said()).includes('APPLE'), 'the conversation in the second tab');
  windows = { get a() { return a; }, get b() { return b; }, get app() { return app; } };

  await test('two windows: while one works, the other one looks on and keeps your message', async () => {
    await a.say('slow');
    await b.at('elsewhere').waitFor();
    const before = (await b.said()).length;
    await b.until(async () => (await b.said()).length > before + 40, 'the reply growing there too');
    await b.say('hello from the second tab');
    return await b.box.inputValue() === 'hello from the second tab' && !(await b.said()).includes('from the second tab');
  });
  await test('two windows: a new name given in one stays while the other one works', async () => {
    await b.menu('row-rename');
    await b.at('rename-input').fill('Fruit');
    await b.page.keyboard.press('Enter');
    await a.until(async () => (await a.titles()).some((x) => x.includes('Fruit')), 'the name in the window that works');
    await a.at('stop').click();
    await a.idle();
    await b.idle();
    await sleep(700);
    return (await a.titles()).some((x) => x.includes('Fruit')) && (await b.titles()).some((x) => x.includes('Fruit'));
  });
  await test('two windows: then the other one goes on in the same conversation', async () => {
    const same = await a.said() === await b.said();
    await b.at('send').click();
    await b.until(async () => (await b.said()).includes('You said: hello from the second tab'), 'the reply');
    await b.idle();
    await a.until(async () => (await a.said()).includes('You said: hello from the second tab'), 'it in the first one');
    const all = (await a.kept()).join('\n');
    return same && ['APPLE', 'word1', 'You said: hello from the second tab'].every((x) => all.includes(x)) && !all.includes('MISSING') && (await a.titles()).length === 1;
  });
  await test('two windows: what you type stays, whatever the other one does and also when all of them close', async () => {
    await b.box.fill('a thought for later');
    await a.ask('hello');
    await sleep(600);
    const stayed = await b.box.inputValue();
    await b.box.pressSequentially(' and more');
    await a.page.close();
    await b.page.close();
    a = await open();
    const back = await a.until(() => a.box.inputValue(), 'the typed text');
    await a.ask('hello');
    await sleep(600);
    b = await open();
    await b.until(async () => (await b.said()).includes('APPLE'), 'the conversation');
    return stayed === 'a thought for later' && back === 'a thought for later and more' && await b.box.inputValue() === '';
  });
  await test('two windows: a window that closes in the middle of its work gives the conversation back', async () => {
    await a.say('slow');
    await b.at('elsewhere').waitFor();
    const words = async () => (await b.said()).match(/word\d+/g)?.length || 0;
    const before = await words();
    await b.until(async () => await words() > before + 8, 'a part of the reply');
    const seen = await words();
    await a.page.close();
    await b.idle();
    await b.at('stopped-label').last().waitFor();
    await b.ask('recall');
    const all = await b.said();
    a = await open();
    await a.until(async () => (await a.said()).includes('APPLE'), 'the conversation');
    return (all.match(/word\d+/g)?.length || 0) >= seen && /APPLE[^]*APPLE/.test(all); // nothing that was there already is lost
  });
  await test('two windows: a question is answered where the work is done', async () => {
    await a.say('write file');
    await a.at('allow-once').waitFor();
    await b.at('approval').waitFor();
    const closed = await b.at('allow-once').count() === 0;
    await a.at('allow-once').click();
    await a.idle();
    await b.idle();
    return closed;
  });
  await test('two windows: an old one does not bring back old keys', async () => {
    const keys = () => a.page.evaluate(() => localStorage.getItem('planaria:providers'));
    await b.at('open-settings').first().click();
    await b.at('key-input-openrouter').fill('fake-key-from-the-second-tab');
    await b.at('key-save-openrouter').click();
    await b.until(async () => (await keys()).includes('from-the-second-tab'), 'the key');
    await b.page.keyboard.press('Escape');
    await a.ask('hello');
    await sleep(600);
    return (await keys()).includes('from-the-second-tab') && (await keys()).includes(KEY);
  });

  // Another place: the desktop app next to a browser. Only the copies on disk are shared.
  app = await open(`http://localhost:${port}/`); // the second server, so the browser keeps nothing in common
  await test('two places: a conversation goes on in the other one, with every word', async () => {
    await app.until(async () => (await app.said()).includes('APPLE') && await app.said() === await a.said(), 'the conversation');
    await app.ask('hello from the app');
    await sleep(1500);
    await a.comeBack();
    await a.until(async () => (await a.said()).includes('You said: hello from the app'), 'what was said in the app');
    return (await a.titles()).length === 1 && (await app.titles()).length === 1;
  });
  await test('two places: one that missed something shows it first, and keeps your message', async () => {
    await a.ask('hello from the browser');
    await sleep(1600);
    await app.say('one more');
    await app.until(async () => (await app.said()).includes('You said: hello from the browser'), 'what it missed');
    const waits = await app.box.inputValue() === 'one more' && !(await app.said()).includes('You said: one more');
    await app.ask('one more');
    return waits && (await app.said()).includes('You said: one more') && (await app.titles()).length === 1;
  });
  await test('two places: a copy that lacks a message takes nothing away, and is whole again after that', async () => {
    await sleep(1600);
    await a.comeBack();
    await a.until(async () => (await a.said()).includes('You said: one more'), 'the same start');
    const file = (name) => path.join(disk, name);
    const id = await a.page.evaluate(() => document.querySelector('[data-testid="session-row"].current').dataset.id);
    const [lines, head] = [readFileSync(file(`${id}.jsonl`), 'utf8').trim().split('\n'), JSON.parse(readFileSync(file(`${id}.json`), 'utf8'))];
    const lost = head.order[1];
    writeFileSync(file(`${id}.jsonl`), `${lines.filter((line) => JSON.parse(line).id !== lost).join('\n')}\n`);
    writeFileSync(file(`${id}.json`), JSON.stringify({ ...head, title: 'Fruit salad', seen: { ...head.seen, elsewhere: 1 }, saved: head.saved + 1 })); // it went on in a third place
    const before = await a.said();
    await a.comeBack();
    await a.until(async () => (await a.titles()).join() === 'Fruit salad', 'the newer version');
    await a.until(() => readFileSync(file(`${id}.jsonl`), 'utf8').includes(`"id":"${lost}"`), 'the message in the copy');
    const kept = (await a.kept()).join('\n');
    await a.menu('row-rename');
    await a.at('rename-input').fill('Fruit');
    await a.page.keyboard.press('Enter');
    return await a.said() === before && !kept.includes('MISSING') && kept.includes('APPLE');
  });
  await test('two places: when both work at once, both versions stay', async () => {
    await sleep(1600);
    await a.comeBack();
    await a.until(async () => (await a.said()).includes('You said: one more'), 'the same start');
    await a.box.fill('slow');
    await app.box.fill('think');
    await Promise.all([a.at('send').click(), app.at('send').click()]);
    await app.idle();
    await sleep(2600);
    await a.at('stop').click();
    await a.idle();
    await sleep(600);
    await Promise.all([a, b].map((w) => w.page.reload())); // both tabs start at the same moment, as after a restart of the browser
    const both = async (w) => { await w.comeBack(); const all = (await w.kept()).join('\n--\n'); return (await w.titles()).length === 2 && count(all, 'You said: hello from the app') === 2 && !all.includes('MISSING') && all; };
    const here = await a.until(async () => { await sleep(2100); return both(a); }, 'both versions in the browser', 45_000);
    const there = await app.until(async () => { await sleep(2100); return both(app); }, 'both versions in the app', 45_000);
    await b.until(async () => (await b.titles()).length === 2 && (await a.titles()).length === 2, 'the same two in both tabs');
    return [here, there].every((all) => /(^|\n)slow\n/.test(all) && /(^|\n)think\n/.test(all) && all.split('\n--\n').every((one) => one.includes('APPLE')));
  });
  await test('two windows: deleting it in one ends the work in the other', async () => {
    const name = (await a.titles())[0];
    for (const w of [a, b]) { await w.at('session-row').filter({ hasText: name }).first().locator('button').first().click(); await w.until(async () => (await w.said()).includes('APPLE'), 'the conversation'); }
    await a.say('slow');
    await b.at('elsewhere').waitFor();
    // The news of it comes late, as on a busy computer. Until then the first one goes on and saves what it has.
    await b.page.evaluate(() => { const all = BroadcastChannel.prototype; const send = all.postMessage; all.postMessage = function later(m) { if (m?.gone) setTimeout(() => send.call(this, m), 2500); else send.call(this, m); }; });
    // And this one is just reading it when it is deleted.
    await b.page.evaluate(() => { const all = LockManager.prototype; const { query } = all; all.query = async function slow() { const got = await query.call(this); await new Promise((r) => { setTimeout(r, 1500); }); return got; }; });
    await sleep(1500);
    await b.menu('row-delete');
    await b.at('confirm-yes').click();
    await a.until(async () => (await a.titles()).length === 1 && await a.at('stop').count() === 0, 'the end of the work');
    await sleep(3000);
    await a.comeBack();
    await sleep(2600);
    const left = async (w) => (await w.titles()).length === 1 && (await w.kept()).length === 1;
    return await left(a) && await left(b);
  });
  check(errors.length ? `two windows: no errors in the pages  ->  ${errors.join('; ')}` : 'two windows: no errors in the pages', !errors.length);
  await context.close();
}
