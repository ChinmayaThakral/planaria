// Turns a workspace HTML file into one self-contained page, so it can run in the preview sandbox.
// The files it links to are read from the workspace and placed inside it.

const TYPES = { css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', html: 'text/html', txt: 'text/plain' };
const outside = (ref) => !ref || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref);

function resolve(from, ref) {
  const clean = decodeURIComponent(ref.split(/[?#]/)[0]);
  const parts = clean.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const p of clean.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
  return parts.join('/');
}
const encode = (text) => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };

export async function buildPreview(ws, path) {
  const cache = new Map();
  const readText = async (p) => { const got = await ws.read(p); if (got.binary) throw new Error(`${p} is not text`); return got.text; };

  async function dataUrl(p, trail = []) {
    if (cache.has(p)) return cache.get(p);
    if (trail.includes(p) || trail.length > 30) return null; // files that import each other cannot be nested
    const type = TYPES[p.split('.').pop().toLowerCase()];
    let url = null;
    try {
      if (type) {
        let text = await readText(p);
        if (type === 'text/css') text = await inCss(text, p, [...trail, p]);
        if (type === 'text/javascript') text = await inModule(text, p, [...trail, p]);
        url = `data:${type};base64,${encode(text)}`;
      } else if (ws.asset) { const got = await ws.asset(p); url = `data:${got.mime};base64,${got.base64}`; }
    } catch { /* a missing file stays missing, as it would on a real page */ }
    cache.set(p, url);
    return url;
  }
  async function replaceAll(text, re, from, trail) {
    const found = [...text.matchAll(re)].filter((m) => !outside(m.groups.ref));
    let out = '';
    let at = 0;
    for (const m of found) {
      const url = await dataUrl(resolve(from, m.groups.ref), trail);
      if (!url) continue;
      const start = m.index + m[0].indexOf(m.groups.ref, m.groups.before?.length || 0);
      out += text.slice(at, start) + url;
      at = start + m.groups.ref.length;
    }
    return out + text.slice(at);
  }
  const inCss = async (text, from, trail) => replaceAll(await replaceAll(text, /(?<before>url\(\s*["']?)(?<ref>[^"')]+)/g, from, trail), /(?<before>@import\s+["'])(?<ref>[^"']+)/g, from, trail);
  const inModule = (text, from, trail) => replaceAll(text, /(?<before>\b(?:from|import)\s*\(?\s*["'])(?<ref>\.{0,2}\/[^"'\n]+)/g, from, trail);

  const html = await readText(path);
  if (/\.svg$/i.test(path)) return `<!doctype html><body style="margin:0;display:grid;place-items:center;min-height:100vh">${html}`;
  const doc = new DOMParser().parseFromString(html, 'text/html'); // inert: nothing in it runs or loads here
  for (const [selector, name] of [['link[href]', 'href'], ['script[src]', 'src'], ['img[src]', 'src'], ['source[src]', 'src'], ['video[src]', 'src'], ['video[poster]', 'poster'], ['audio[src]', 'src'], ['image[href]', 'href'], ['use[href]', 'href']]) {
    for (const el of doc.querySelectorAll(selector)) {
      const ref = el.getAttribute(name);
      if (outside(ref)) continue;
      const url = await dataUrl(resolve(path, ref));
      if (url) { el.setAttribute(name, url); el.removeAttribute('integrity'); el.removeAttribute('crossorigin'); }
    }
  }
  for (const el of doc.querySelectorAll('style')) el.textContent = await inCss(el.textContent, path, [path]);
  for (const el of doc.querySelectorAll('script[type="module"]:not([src])')) el.textContent = await inModule(el.textContent, path, [path]);
  for (const el of doc.querySelectorAll('meta[http-equiv]')) if (/refresh|content-security-policy/i.test(el.httpEquiv)) el.remove();
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}
