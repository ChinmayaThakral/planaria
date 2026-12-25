// Signing in with OpenRouter in one click. Its page sends an answer back to this computer, to an address that is made up
// for this one answer and closed after it. What arrives is a code that is worth nothing without the secret that the page
// of the app keeps for itself. So this server never sees your key.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { AccountError, answerPage } from './chatgpt.js';

const G = (globalThis.__planariaOpenRouter ??= { waits: null });
const OPEN_FOR = 10 * 60_000; // OpenRouter's codes are good for as long

async function signIn() {
  G.waits?.server.close();
  const mine = { code: '', path: `/${randomBytes(24).toString('base64url')}` };
  G.waits = mine;
  mine.server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const code = url.searchParams.get('code') || '';
    if (req.method !== 'GET' || url.pathname !== mine.path || G.waits !== mine) { answerPage(res, 404, 'Nothing here', ''); return; }
    const fine = /^[\x21-\x7e]{1,1000}$/.test(code); // without one, somebody has said no there
    if (fine) mine.code = code; else G.waits = null;
    answerPage(res, fine ? 200 : 400, fine ? 'Almost done' : 'Nothing was connected', fine ? 'You can close this tab and go back to Planaria.' : 'You can start it again from Planaria.');
    mine.server.close();
  });
  await new Promise((resolve, reject) => { mine.server.once('error', reject); mine.server.listen(0, '127.0.0.1', resolve); });
  setTimeout(() => { mine.server.close(); if (G.waits === mine && !mine.code) G.waits = null; }, OPEN_FOR).unref();
  mine.callback = `http://localhost:${mine.server.address().port}${mine.path}`;
  return { callback: mine.callback };
}

// The code goes once to whoever began this sign-in, not to an earlier one that is still asking. No code and nothing to
// wait for means that somebody said no, or that it took too long.
function wait(callback) {
  const { waits } = G;
  if (!waits || waits.callback !== callback) return { waiting: false };
  if (waits.code) G.waits = null;
  return waits.code ? { code: waits.code } : { waiting: true };
}

export async function openrouter({ what, callback }, { guarded }) {
  if (!guarded && process.env.PLANARIA_TESTING !== '1') throw new AccountError('To sign in here, start the app with the planaria command. That way only this browser can do it.');
  if (what === 'signin') return signIn();
  if (what === 'wait') return wait(callback);
  throw new AccountError('Unknown request.');
}
