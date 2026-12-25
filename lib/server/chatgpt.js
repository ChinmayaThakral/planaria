// Sign in with ChatGPT, OpenAI's official way for apps on your own computer to use your ChatGPT plan.
// Written from developers.openai.com/siwc/token-sharing-open-source. The tokens stay in a file that only your
// account on this computer can read. The page never sees them: it asks this server, and this server asks OpenAI.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, createPublicKey, randomBytes, randomUUID, timingSafeEqual, verify } from 'node:crypto';
import { alone } from './alone.js';
import { moveOver } from './windows.js';

const AUTH = process.env.PLANARIA_CHATGPT_AUTH || 'https://auth.openai.com'; // the tests use pretend services
const API = process.env.PLANARIA_CHATGPT_API || 'https://api.openai.com/v1';
const RESOURCE = 'https://api.openai.com/v1';
const PLAN = 'chatgpt.tokens.use.direct';
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN}`;
export const HOME = () => process.env.PLANARIA_HOME || path.join(os.homedir(), '.planaria');
const FILE = () => path.join(HOME(), 'chatgpt.json');

export class AccountError extends Error { constructor(message, code = 'account') { super(message); this.code = code; } }
const G = (globalThis.__planariaChatgpt ??= { pending: null, refreshing: null, problem: '' });
const random = (n = 32) => randomBytes(n).toString('base64url');
const equal = (a, b) => { const [x, y] = [a, b].map((v) => createHash('sha256').update(String(v ?? '')).digest()); return timingSafeEqual(x, y); };

// ---------- the file ----------

async function load() { try { return JSON.parse(await fs.readFile(/* turbopackIgnore: true */ FILE(), 'utf8')); } catch { return {}; } }
async function store(data) {
  await fs.mkdir(/* turbopackIgnore: true */ HOME(), { recursive: true, mode: 0o700 });
  const temp = `${FILE()}.${process.pid}.tmp`;
  await fs.writeFile(/* turbopackIgnore: true */ temp, JSON.stringify(data, null, 1), { mode: 0o600 });
  await moveOver(temp, FILE()); // whole or not at all
}

// ---------- talking to OpenAI ----------

async function form(url, fields) {
  let res;
  try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields), redirect: 'error', signal: AbortSignal.timeout(20_000) }); } catch { throw new AccountError('OpenAI could not be reached. Check your connection and try again.', 'offline'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AccountError(data.error_description || data.error?.message || `OpenAI refused (${res.status}).`, data.error?.code || data.error || String(res.status));
  return data;
}
const discover = async () => (await fetch(`${AUTH}/.well-known/openid-configuration`, { redirect: 'error', signal: AbortSignal.timeout(15_000) })).json();

// Checks that the identity really comes from OpenAI, is meant for this app, and belongs to this very sign-in.
async function readIdentity(token, { clientId, nonce }) {
  const [head, body, sign] = String(token || '').split('.');
  const parse = (part) => JSON.parse(Buffer.from(part || '', 'base64url').toString('utf8'));
  let header; let claims;
  try { header = parse(head); claims = parse(body); } catch { throw new AccountError('OpenAI sent an identity that cannot be read.'); }
  const about = await discover();
  const { keys } = await (await fetch(about.jwks_uri, { redirect: 'error', signal: AbortSignal.timeout(15_000) })).json();
  const jwk = keys?.find((k) => k.kid === header.kid);
  const how = { RS256: { hash: 'RSA-SHA256' }, ES256: { hash: 'SHA256', dsaEncoding: 'ieee-p1363' } }[header.alg];
  if (!jwk || !how) throw new AccountError('OpenAI\'s identity could not be checked.');
  const good = verify(how.hash, Buffer.from(`${head}.${body}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), ...(how.dsaEncoding && { dsaEncoding: how.dsaEncoding }) }, Buffer.from(sign || '', 'base64url'));
  const audience = [claims.aud].flat();
  if (!good || claims.iss !== about.issuer || !audience.includes(clientId) || !(claims.exp * 1000 > Date.now() - 60_000) || (nonce && !equal(claims.nonce, nonce))) throw new AccountError('OpenAI\'s identity did not pass the check, so nothing was saved.');
  return claims;
}

// ---------- signing in ----------

const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:17px/1.5 system-ui;max-width:30em;margin:18vh auto;padding:0 1em"><h1 style="font-size:1.4em">${title}</h1><p>${text}</p>`;

export const answerPage = (res, status, title, text) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', Connection: 'close' }); res.end(page(title, text)); };

// `fresh` registers the app for another ChatGPT account. Otherwise the account of last time is used again.
async function signIn({ fresh = false } = {}) {
  G.pending?.server.close();
  G.pending = null;
  G.problem = '';
  let saved = await load();
  if (fresh) { saved = { host: saved.host }; await store(saved); }
  if (!saved.host) { saved.host = `urn:uuid:${randomUUID()}`; await store(saved); } // stays the same for this computer
  const attempt = { state: random(), nonce: random(), verifier: random(48) };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${attempt.port}`);
    const answer = (...what) => answerPage(res, ...what);
    if (req.method !== 'GET' || req.headers.host !== `127.0.0.1:${attempt.port}` || url.pathname !== '/auth/callback') { answer(404, 'Nothing here', ''); return; }
    if (G.pending !== attempt || !equal(url.searchParams.get('state'), attempt.state)) { answer(400, 'This sign-in is not valid', 'Start it again from Planaria.'); return; }
    finish(attempt, url.searchParams).then(
      () => answer(200, 'You are signed in', 'You can close this tab and go back to Planaria.'),
      (e) => { G.problem = e.message; answer(400, 'That did not work', e instanceof AccountError ? e.message.replace(/[<>&]/g, '') : 'Start it again from Planaria.'); },
    ).finally(() => { if (G.pending === attempt) G.pending = null; server.close(); });
  });
  attempt.server = server;
  attempt.port = await listen(server);
  attempt.redirect = `http://127.0.0.1:${attempt.port}/auth/callback`;
  attempt.client = saved.client;
  const query = new URLSearchParams({
    client_id: saved.client || 'dynamic_agent_client', ...(!saved.client && { agent_name_hint: 'Planaria' }), ext_agent_host_id: saved.host,
    ...(saved.client && saved.email && { login_hint: saved.email }), ...(saved.client && saved.id_token && { id_token_hint: saved.id_token }),
    response_type: 'code', redirect_uri: attempt.redirect, scope: SCOPES, resource: RESOURCE, state: attempt.state, nonce: attempt.nonce,
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
  });
  G.pending = attempt;
  setTimeout(() => { if (G.pending === attempt) { G.pending = null; server.close(); } }, 10 * 60_000).unref();
  return { url: `${AUTH}/api/accounts/authorize?${query}` };
}

// OpenAI allows any free port, as long as the address is 127.0.0.1 and the path stays the same.
const listen = (server) => new Promise((resolve, reject) => {
  const ports = [1455, 1456, 1457, 0];
  const next = () => { const port = ports.shift(); server.once('error', (e) => (ports.length ? next() : reject(e))); server.listen(port, '127.0.0.1', () => { server.removeAllListeners('error'); resolve(server.address().port); }); };
  next();
});

async function finish(attempt, query) {
  if (query.get('error')) throw new AccountError(query.get('error') === 'access_denied' ? 'You did not allow it, so nothing was connected.' : 'OpenAI reported a problem with the sign-in.');
  const issued = query.get('client_id');
  if (attempt.client && issued && issued !== attempt.client) throw new AccountError('OpenAI answered for a different registration.');
  const client = attempt.client || issued;
  if (!client || client === 'dynamic_agent_client' || !query.get('code')) throw new AccountError('The registration was not completed.');
  const got = await form(`${AUTH}/api/accounts/oauth/token`, { grant_type: 'authorization_code', client_id: client, code: query.get('code'), code_verifier: attempt.verifier, redirect_uri: attempt.redirect, resource: RESOURCE });
  const who = await readIdentity(got.id_token, { clientId: client, nonce: attempt.nonce });
  if (!String(got.scope || '').split(' ').includes(PLAN)) throw new AccountError('Using your plan was not allowed in the last step. Sign in again and tick that box.');
  const saved = await load();
  if (attempt.client && saved.subject && saved.subject !== who.sub) throw new AccountError('That is a different ChatGPT account than before. To change it, sign out and choose "Use another account".');
  await store({ host: saved.host, client, subject: who.sub, email: who.email || '', ...tokens(got) });
}
const tokens = (got) => ({ id_token: got.id_token, access_token: got.access_token, refresh_token: got.refresh_token, scope: got.scope, until: Date.now() + (Number(got.expires_in) || 3600) * 1000 });

// One renewal at a time, also when the app and the command both run, because each one replaces the token that the next one
// needs. `refused` is a token that OpenAI did not accept any more.
async function accessToken(refused = '') {
  const saved = await load();
  if (!saved.access_token) throw new AccountError('Sign in with ChatGPT in Settings first.', 'signed-out');
  if (saved.until - Date.now() > 120_000 && saved.access_token !== refused) return saved.access_token;
  G.refreshing ??= alone(`${FILE()}.lock`, () => renew(refused)).finally(() => { G.refreshing = null; });
  return G.refreshing;
}
async function renew(refused) {
  const saved = await load(); // read again, because a request just before this one may have renewed it
  if (!saved.refresh_token) throw new AccountError('Sign in with ChatGPT in Settings first.', 'signed-out');
  if (saved.until - Date.now() > 120_000 && saved.access_token !== refused) return saved.access_token;
  try {
    const got = await form(`${AUTH}/api/accounts/oauth/token`, { grant_type: 'refresh_token', refresh_token: saved.refresh_token, client_id: saved.client, resource: RESOURCE });
    const next = tokens(got);
    await store({ ...saved, ...next, id_token: next.id_token || saved.id_token, refresh_token: next.refresh_token || saved.refresh_token, scope: next.scope || saved.scope });
    return got.access_token;
  } catch (e) {
    if (e.code !== 'invalid_grant') throw e;
    const now = await load();
    if (now.access_token && now.refresh_token !== saved.refresh_token) return now.access_token; // another copy of the app was faster
    const { access_token: a, refresh_token: b, until: c, ...rest } = saved;
    await store(rest);
    throw new AccountError('Your ChatGPT sign-in has ended. Sign in again in Settings.', 'signed-out');
  }
}

async function signOut() {
  const saved = await load();
  let told = true;
  if (saved.refresh_token) {
    try {
      const about = await discover();
      const res = await fetch(about.revocation_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: saved.refresh_token, token_type_hint: 'refresh_token', client_id: saved.client }), signal: AbortSignal.timeout(15_000) });
      told = res.ok;
    } catch { told = false; }
  }
  await store({ host: saved.host, client: saved.client, email: saved.email, subject: saved.subject });
  return { note: told ? '' : 'You are signed out here, but OpenAI could not be told. You can also disconnect Planaria in ChatGPT, under Settings.' };
}

const status = async () => { const saved = await load(); return { signedIn: Boolean(saved.access_token), email: saved.email || '', pending: Boolean(G.pending), problem: G.problem }; };

// ---------- the one operation the page can call ----------

const FORBIDDEN = ['temperature', 'max_output_tokens', 'prompt', 'background', 'conversation', 'metadata', 'moderation', 'previous_response_id'];

export async function chatgpt({ what, body, fresh }, { signal, guarded }) {
  if (what === 'status') return status();
  // Without the browser pass, any program on this computer could spend the plan through this port.
  if (!guarded && process.env.PLANARIA_TESTING !== '1') throw new AccountError('To use your ChatGPT plan, start the app with the planaria command. That way only this browser can use it.');
  if (what === 'signin') return signIn({ fresh: fresh === true });
  if (what === 'signout') return { ...await signOut(), ...await status() };
  if (what !== 'models' && what !== 'responses') throw new AccountError('Unknown request.');
  const ask = async (token) => fetch(`${API}/${what}`, what === 'models' ? { headers: { Authorization: `Bearer ${token}` }, signal, redirect: 'error' }
    : { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal, redirect: 'error', body: JSON.stringify({ ...Object.fromEntries(Object.entries(body || {}).filter(([k]) => !FORBIDDEN.includes(k))), store: false, stream: true }) });
  let res;
  try {
    const token = await accessToken();
    res = await ask(token);
    if (res.status === 401) res = await ask(await accessToken(token));
  } catch (e) { if (e instanceof AccountError || signal?.aborted) throw e; throw new AccountError('OpenAI could not be reached. Check your connection.', 'offline'); }
  // Passed on as it comes, without any header that could carry something private.
  return new Response(res.body, { status: res.status, headers: { 'Content-Type': res.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store, no-transform', 'X-Content-Type-Options': 'nosniff', ...(res.headers.get('retry-after') && { 'Retry-After': res.headers.get('retry-after') }) } });
}
