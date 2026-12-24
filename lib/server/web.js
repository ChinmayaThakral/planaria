// Web reading for the local server: fetch a page as text, and a best-effort search.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import { stripInvisible } from '../text.js';

const TIMEOUT = 20_000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_HOPS = 5;
const AGENT = 'Mozilla/5.0 (compatible; PlanariaCode/1.0; local coding tool)';

export class WebError extends Error {}

// ---------- which addresses may be reached ----------

const blocked = new net.BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(ip, bits, 'ipv4');
for (const [ip, bits] of [
  ['::', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 23], ['2001:db8::', 32],
  ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
]) blocked.addSubnet(ip, bits, 'ipv6');

// 'loopback' is this computer, 'private' is the home or office network and reserved ranges.
export function addressKind(address) {
  let ip = String(address).replace(/^\[|\]$/g, '').replace(/%.*$/, '').toLowerCase();
  const family = net.isIP(ip);
  if (!family) return 'invalid';
  if (family === 6) {
    // Write an IPv4 address hidden inside IPv6 (::ffff:7f00:1) as plain IPv4 before checking it.
    const full = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
    if (full === '::1') return 'loopback';
    const mapped = full.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (!mapped) return blocked.check(full, 'ipv6') ? 'private' : 'public';
    const [hi, lo] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
    ip = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  if (ip.startsWith('127.')) return 'loopback';
  return blocked.check(ip, 'ipv4') ? 'private' : 'public';
}

const portOf = (url) => Number(url.port || (url.protocol === 'https:' ? 443 : 80));

function vet(url, { local, ownPort }) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new WebError('Only http and https addresses can be opened.');
  if (url.username || url.password) throw new WebError('Addresses with a user name or password in them are not opened.');
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  const isLocalName = host === 'localhost' || host.endsWith('.localhost');
  const kind = isLocalName ? 'loopback' : net.isIP(host) ? addressKind(host) : 'name';
  check(kind, url, { local, ownPort });
  return host;
}

function check(kind, url, { local, ownPort }) {
  if (kind === 'private' || kind === 'invalid') throw new WebError('That address is on a private network, so it is not opened.');
  if (kind === 'loopback') {
    if (portOf(url) === ownPort) throw new WebError('That is Planaria itself, so it is not opened.');
    if (!local) throw new WebError('That address is on this computer. It needs your approval first.');
  }
}

function requestOnce(url, rules, signal) {
  const host = vet(url, rules);
  // The name is resolved here and only here, and the socket uses exactly the address that was checked.
  // Without this, a site could answer "public" to the check and "127.0.0.1" to the connection.
  const lookup = (name, options, done) => dns.lookup(name, { ...options, all: true }, (error, found) => {
    if (error) return done(error);
    try { for (const a of found) check(addressKind(a.address), url, rules); } catch (e) { return done(e); }
    return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
  });
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).request({
      host, port: portOf(url), path: url.pathname + url.search, method: 'GET', lookup, signal, agent: false,
      servername: net.isIP(host) ? undefined : host,
      headers: {
        Host: url.host, 'User-Agent': AGENT, 'Accept-Language': 'en,*;q=0.5', 'Accept-Encoding': 'gzip, deflate, br',
        Accept: 'text/html,application/xhtml+xml,application/json,text/*;q=0.9,*/*;q=0.5',
      },
    }, resolve);
    req.on('error', reject);
    req.end();
  });
}

async function readCapped(res) {
  const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
  const inflate = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress }[encoding];
  const stream = inflate ? res.pipe(inflate()) : res;
  if (inflate) res.on('error', (e) => stream.destroy(e));
  const chunks = [];
  let size = 0;
  let truncated = false;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_BYTES) { chunks.push(chunk.subarray(0, chunk.length - (size - MAX_BYTES))); truncated = true; break; }
    chunks.push(chunk);
  }
  res.destroy();
  return { body: Buffer.concat(chunks), truncated };
}

async function download(address, rules, outerSignal) {
  const signal = AbortSignal.any([AbortSignal.timeout(TIMEOUT), ...(outerSignal ? [outerSignal] : [])]);
  let url;
  try { url = new URL(address); } catch { throw new WebError('That is not a valid web address.'); }
  let allowed = rules;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      const res = await requestOnce(url, allowed, signal);
      const { location } = res.headers;
      if (res.statusCode >= 300 && res.statusCode < 400 && location) {
        res.destroy();
        const next = new URL(location, url);
        // A public page may not bounce the request into this computer.
        const host = url.hostname.replace(/^\[|\]$/g, '');
        const wasLocal = host === 'localhost' || host.endsWith('.localhost') || addressKind(host) === 'loopback';
        allowed = { ...rules, local: rules.local && wasLocal };
        url = next;
        continue;
      }
      const { body, truncated } = await readCapped(res);
      return { url: url.href, status: res.statusCode, type: String(res.headers['content-type'] || ''), body, truncated };
    }
  } catch (error) {
    if (error instanceof WebError) throw error;
    if (outerSignal?.aborted) throw new WebError('Stopped.');
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new WebError(`${url.host} took longer than ${TIMEOUT / 1000} seconds.`);
    if (error.code === 'ENOTFOUND' || error.code === 'EAI_AGAIN') throw new WebError(`There is no site at ${url.hostname}, or this computer is offline.`);
    if (error.code === 'ECONNREFUSED') throw new WebError(`Nothing is answering at ${url.host}.`);
    throw new WebError(`Could not open ${url.host} (${error.code || error.message}).`);
  }
  throw new WebError('Too many redirects.');
}

function decode(body, type) {
  const named = /charset=["']?([\w-]+)/i.exec(type)?.[1] || /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(body.subarray(0, 2048).toString('latin1'))?.[1];
  try { return new TextDecoder(named || 'utf-8').decode(body); } catch { return new TextDecoder().decode(body); }
}

export async function fetchPage({ url, local = false }, { ownPort, signal }) {
  if (typeof url !== 'string' || url.length > 4000) throw new WebError('That is not a valid web address.');
  const got = await download(url, { local: local === true, ownPort }, signal);
  const kind = got.type.split(';')[0].trim().toLowerCase();
  const head = { url: got.url, status: got.status, type: kind || 'unknown', truncated: got.truncated };
  const texty = !kind || /^text\/|[/+](json|xml|javascript|x-javascript|yaml|x-yaml|toml)$/.test(kind);
  if (!texty || got.body.subarray(0, 4000).includes(0)) return { ...head, binary: true, bytes: got.body.length, text: '' };
  const raw = decode(got.body, got.type);
  if (/html/.test(kind) || (!kind && /^\s*<(!doctype|html)/i.test(raw))) return { ...head, ...htmlToText(raw, got.url) };
  return { ...head, title: '', text: stripInvisible(raw) };
}

// ---------- HTML to readable text ----------

const DROP = new Set(['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'object', 'canvas', 'select', 'textarea']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'track']);
const BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'ul', 'ol', 'dl', 'dt', 'dd',
  'table', 'tr', 'form', 'fieldset', 'figure', 'figcaption', 'blockquote', 'details', 'summary', 'address']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '\u2014', ndash: '\u2013',
  lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', bull: '•', middot: '·', laquo: '«', raquo: '»', times: '×', rarr: '→', larr: '←', euro: '€', pound: '£', deg: '°' };

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, name) => {
    if (name[0] !== '#') return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? all;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
  });
}

function attribute(tag, name) {
  const m = new RegExp(`[\\s"'/]${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3]) : null;
}

function absolute(href, base) {
  try {
    const url = new URL(href, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch { return null; }
}

// Text a visitor cannot see is a common place to plant instructions for an AI, so it is left out.
function isHidden(tag) {
  if (/\shidden(\s|=|\/|$)/i.test(tag) && !/\shidden\s*=\s*["']?until-found/i.test(tag)) return true;
  if (/\saria-hidden\s*=\s*["']?true/i.test(tag)) return true;
  const style = (attribute(tag, 'style') || '').replace(/\s+/g, '').toLowerCase();
  return /display:none|visibility:hidden|opacity:0(?![.\d])|font-size:0(?![.\d])/.test(style);
}

// One forward pass over the page, so a hostile page cannot make it slow.
export function htmlToText(html, base) {
  const out = [];
  const links = [];
  let title = '';
  let pre = 0;
  let skip = null; // { name, depth } while inside a dropped or hidden element
  let i = 0;
  const line = (n = 1) => { out.push('\n'.repeat(n)); };
  const text = (raw) => {
    if (skip || !raw) return;
    const s = decodeEntities(raw);
    out.push(pre ? s : s.replace(/\s+/g, ' '));
  };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) { text(html.slice(i)); break; }
    if (lt > i) text(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) { const end = html.indexOf('-->', lt + 4); i = end === -1 ? html.length : end + 3; continue; }
    if (!/[a-z/!?]/i.test(html[lt + 1] || '')) { text('<'); i = lt + 1; continue; }
    let j = lt + 1;
    let quote = '';
    for (; j < html.length && j - lt < 20_000; j++) {
      const c = html[j];
      if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
    }
    const tag = html.slice(lt + 1, j);
    i = j + 1;
    const m = /^(\/?)([a-z][a-z0-9-]*)/i.exec(tag);
    if (!m) continue;
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    if (!closing && RAW.has(name)) {
      const re = new RegExp(`</${name}`, 'gi');
      re.lastIndex = i;
      const end = re.exec(html);
      if (name === 'title' && !title && !skip) title = decodeEntities(html.slice(i, end ? end.index : i + 300)).replace(/\s+/g, ' ').trim();
      const gt = end ? html.indexOf('>', end.index) : -1;
      i = gt === -1 ? html.length : gt + 1;
      continue;
    }
    if (skip) {
      if (name === skip.name && !VOID.has(name)) { skip.depth += closing ? -1 : 1; if (skip.depth <= 0) skip = null; }
      continue;
    }
    if (!closing && !VOID.has(name) && !tag.endsWith('/') && name !== 'body' && name !== 'html' && (DROP.has(name) || isHidden(tag))) { skip = { name, depth: 1 }; continue; }
    if (/^h[1-6]$/.test(name)) { line(2); if (!closing) out.push(`${'#'.repeat(Number(name[1]))} `); }
    else if (name === 'pre') { if (closing) { pre = Math.max(0, pre - 1); line(); out.push('```'); line(2); } else { line(2); out.push('```'); line(); pre++; } }
    else if (name === 'li') { if (!closing) { line(); out.push('- '); } }
    else if (name === 'br') line();
    else if (name === 'hr') { line(2); out.push('---'); line(2); }
    else if (name === 'td' || name === 'th') { if (closing) out.push(' | '); }
    else if (name === 'code' && !pre) out.push('`');
    else if (name === 'img') {
      const src = attribute(tag, 'src') || attribute(tag, 'data-src');
      const to = src && absolute(src, base);
      if (to) out.push(`![${(attribute(tag, 'alt') || '').replace(/\s+/g, ' ').trim()}](${to})`);
    } else if (name === 'a') {
      if (!closing) links.push({ at: out.length, to: absolute(attribute(tag, 'href') || '', base) });
      else if (links.length) {
        const { at, to } = links.pop();
        const label = out.splice(at).join('').replace(/\s+/g, ' ');
        out.push(to && label.trim() ? `[${label.trim()}](${to})` : label);
      }
    } else if (BLOCK.has(name)) line(name === 'p' || name === 'blockquote' || name === 'table' ? 2 : 1);
  }
  const body = out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+(?=\S)/g, (s) => (pre ? s : '\n')).replace(/\n{3,}/g, '\n\n').trim();
  return { title: stripInvisible(title), text: stripInvisible(body) };
}

// ---------- search ----------

export function parseResults(html) {
  const results = [];
  const re = /<a\b[^>]{0,800}class="result__a"[^>]{0,2000}>/g;
  let m;
  while ((m = re.exec(html)) && results.length < 10) {
    let href = attribute(m[0].slice(1), 'href') || '';
    const wrapped = /[?&]uddg=([^&]+)/.exec(href);
    if (wrapped) { try { href = decodeURIComponent(wrapped[1]); } catch { continue; } }
    const url = absolute(href, 'https://duckduckgo.com/');
    if (!url || /^https?:\/\/([\w-]+\.)?duckduckgo\.com\//.test(url)) continue; // ads and internal links
    const end = html.indexOf('</a>', re.lastIndex);
    const nextResult = html.indexOf('class="result__a"', re.lastIndex);
    const area = html.slice(re.lastIndex, nextResult === -1 ? re.lastIndex + 6000 : nextResult);
    const snip = /class="result__snippet"[^>]{0,2000}>([\s\S]{0,3000}?)<\/(?:a|div|td)>/.exec(area);
    const plain = (s) => htmlToText(s, url).text.replace(/\s+/g, ' ').trim();
    results.push({ title: plain(html.slice(re.lastIndex, end === -1 ? re.lastIndex : end)), url, snippet: snip ? plain(snip[1]) : '' });
  }
  return results;
}

export async function searchWeb({ query }, { signal }) {
  const q = String(query || '').trim();
  if (!q) throw new WebError('Type something to search for.');
  // The address can only be changed by whoever starts the server. The test run points it at a mock page.
  const base = process.env.PLANARIA_SEARCH_URL || 'https://html.duckduckgo.com/html/';
  const url = new URL(base);
  url.searchParams.set('q', q.slice(0, 400));
  const got = await download(url.href, { local: Boolean(process.env.PLANARIA_SEARCH_URL), ownPort: -1 }, signal);
  const html = decode(got.body, got.type);
  const results = parseResults(html);
  if (!results.length && (got.status === 202 || /anomaly|unusual traffic|captcha/i.test(html))) {
    throw new WebError('The search page refused an automated request. Try again later, or give a web address instead.');
  }
  return { query: q, results };
}
