// Markdown to a small tree. Components turn the tree into elements, so no HTML string is ever injected.
// Inline HTML is shown as text, links may only be http(s) or mailto, and images are never loaded.

const SAFE = /^(https?:\/\/|mailto:)/i;
const cleanHref = (href) => { const h = href.trim(); if (!SAFE.test(h)) return null; try { return new URL(h).href; } catch { return null; } };

export function parseMarkdown(source) {
  return blocks(String(source).replace(/\r\n?/g, '\n').split('\n'), 0);
}

const FENCE = /^( {0,3})(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])(?: +|$)(.*)$/;
const RULE = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const HEAD = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const ROW = /^\s*\|?.*\|.*$/;
const ALIGN = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function blocks(lines, depth) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = FENCE.exec(line);
    if (fence) {
      const body = [];
      const end = new RegExp(`^ {0,3}${fence[2][0]}{${fence[2].length},}\\s*$`);
      i++;
      while (i < lines.length && !end.test(lines[i])) { body.push(lines[i].startsWith(fence[1]) ? lines[i].slice(fence[1].length) : lines[i]); i++; }
      out.push({ t: 'code', lang: fence[3], text: body.join('\n'), open: i >= lines.length });
      i++;
      continue;
    }
    const head = HEAD.exec(line);
    if (head) { out.push({ t: 'heading', level: head[1].length, c: inline(head[2]) }); i++; continue; }
    if (RULE.test(line)) { out.push({ t: 'hr' }); i++; continue; }
    if (/^ {0,3}>/.test(line) && depth < 6) {
      const body = [];
      while (i < lines.length && lines[i].trim() && (/^ {0,3}>/.test(lines[i]) || !starts(lines[i]))) { body.push(lines[i].replace(/^ {0,3}> ?/, '')); i++; }
      out.push({ t: 'quote', c: blocks(body, depth + 1) });
      continue;
    }
    const item = ITEM.exec(line);
    if (item && depth < 8) { const got = list(lines, i, depth); out.push(got.node); i = got.next; continue; }
    if (ROW.test(line) && i + 1 < lines.length && ALIGN.test(lines[i + 1]) && lines[i + 1].includes('-') && cells(line).length === cells(lines[i + 1]).length && line.includes('|')) {
      const align = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : null));
      const rows = [];
      const top = cells(line).map((c) => inline(c));
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) { const r = cells(lines[i]); rows.push(align.map((_, n) => inline(r[n] || ''))); i++; }
      out.push({ t: 'table', align, head: top, rows });
      continue;
    }
    const body = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !starts(lines[i])) { body.push(lines[i]); i++; }
    out.push({ t: 'p', c: inline(body.map((l, n) => (n < body.length - 1 && / {2,}$|\\$/.test(l) ? `${l.replace(/ +$|\\$/, '')}\u0001` : l.trimEnd())).map((l) => l.replace(/^ +/, '')).join('\n')) });
  }
  return out;
}
const starts = (line) => FENCE.test(line) || HEAD.test(line) || RULE.test(line) || /^ {0,3}>/.test(line) || /^ {0,3}([-*+]|1[.)]) +\S/.test(line);

function cells(line) {
  const s = line.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1');
  const out = [];
  let cell = '';
  let code = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cell += '|'; i++; } else if (s[i] === '`') { code = !code; cell += '`'; } else if (s[i] === '|' && !code) { out.push(cell.trim()); cell = ''; } else cell += s[i];
  }
  return [...out, cell.trim()];
}

function list(lines, from, depth) {
  const first = ITEM.exec(lines[from]);
  const base = first[1].length;
  const ordered = /\d/.test(first[2]);
  const items = [];
  let i = from;
  while (i < lines.length) {
    const m = ITEM.exec(lines[i]);
    if (!m || m[1].length > base + 1 || m[1].length < base || /\d/.test(m[2]) !== ordered) break;
    const pad = Math.min(m[0].length - m[3].length, base + m[2].length + 4);
    const body = [m[3]];
    i++;
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) { if (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]) && lines[i + 1].search(/\S/) > base) { body.push(''); i++; continue; } break; }
      const indent = l.search(/\S/);
      const next = ITEM.exec(l);
      if (next && next[1].length <= base + 1 && indent <= base + 1) break;
      if (indent <= base && starts(l)) break;
      body.push(indent >= pad ? l.slice(pad) : l.trimStart());
      i++;
    }
    const task = /^\[([ xX])\]\s+/.exec(body[0]);
    if (task) body[0] = body[0].slice(task[0].length);
    items.push({ task: task ? task[1] !== ' ' : null, c: blocks(body, depth + 1) });
    while (i < lines.length && !lines[i].trim() && ITEM.test(lines[i + 1] || '')) i++;
  }
  return { node: { t: 'list', ordered, start: ordered ? parseInt(first[2], 10) : 1, items }, next: i };
}

// One pass from left to right. Each marker is looked for ahead once, so long text stays fast.
export function inline(s, depth = 0) {
  const out = [];
  let text = '';
  const push = (node) => { if (text) { out.push({ t: 'text', v: text }); text = ''; } if (node) out.push(node); };
  const missing = {};
  const ahead = (mark, at) => { if (missing[mark]) return -1; const e = s.indexOf(mark, at); if (e === -1) missing[mark] = true; return e; };
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '\u0001') { push({ t: 'br' }); i++; if (s[i] === '\n') i++; continue; }
    if (c === '\\' && /[\\`*_{}[\]()#+\-.!|<>~]/.test(s[i + 1] || '')) { text += s[i + 1]; i += 2; continue; }
    if (c === '`') {
      const ticks = /^`+/.exec(s.slice(i, i + 20))[0];
      const end = ahead(ticks, i + ticks.length);
      if (end > 0 && s[end + ticks.length] !== '`') { push({ t: 'code', v: s.slice(i + ticks.length, end).replace(/\n/g, ' ').replace(/^ (.*\S.*) $/, '$1') }); i = end + ticks.length; continue; }
      text += ticks; i += ticks.length; continue;
    }
    if ((c === '[' || (c === '!' && s[i + 1] === '[')) && depth < 5) {
      const image = c === '!';
      const open = i + (image ? 2 : 1);
      let level = 1;
      let close = open;
      for (; close < s.length && close - open < 1000; close++) { if (s[close] === '\\') close++; else if (s[close] === '[') level++; else if (s[close] === ']' && --level === 0) break; }
      const m = s[close] === ']' && s[close + 1] === '(' ? /^\(\s*<?([^\s<>()]*(?:\([^\s()]*\)[^\s<>()]*)*)>?(?:\s+["'(][^\n]{0,300}?["')])?\s*\)/.exec(s.slice(close + 1, close + 2500)) : null;
      if (m) {
        const href = cleanHref(m[1]);
        const label = s.slice(open, close);
        push(image ? { t: 'image', href, alt: label } : href ? { t: 'link', href, c: inline(label, depth + 1) } : { t: 'span', c: inline(label, depth + 1) });
        i = close + 1 + m[0].length;
        continue;
      }
    }
    if ((c === '*' || c === '_' || c === '~') && depth < 8) {
      const run = s[i + 1] === c ? c + c : c;
      const wordy = c === '_' && /\w/.test(s[i - 1] || '');
      if (!wordy && !(c === '~' && run.length === 1) && /\S/.test(s[i + run.length] || '')) {
        let end = missing[`no${run}`] ? -1 : ahead(run, i + run.length);
        while (end > 0 && (/\s/.test(s[end - 1]) || (run.length === 1 && (s[end + 1] === c || s[end - 1] === c)) || (c === '_' && /\w/.test(s[end + run.length] || '')))) end = s.indexOf(run, end + (run.length === 1 && s[end + 1] === c ? 2 : 1));
        if (end === -1) missing[`no${run}`] = true; // no later marker can close either, so stop looking
        if (end > i + run.length - 1 && end !== i + run.length) {
          push({ t: c === '~' ? 'del' : run.length === 2 ? 'strong' : 'em', c: inline(s.slice(i + run.length, end), depth + 1) });
          i = end + run.length;
          continue;
        }
      }
      text += run; i += run.length; continue;
    }
    if (c === '<') {
      const m = /^<(https?:\/\/[^\s<>]{1,2000}|[\w.+-]{1,64}@[\w-]+\.[\w.-]{1,200})>/.exec(s.slice(i, i + 2100));
      if (m) { const href = cleanHref(m[1].includes('://') ? m[1] : `mailto:${m[1]}`); push(href ? { t: 'link', href, c: [{ t: 'text', v: m[1] }] } : null); i += m[0].length; continue; }
    }
    if (c === 'h' && /^https?:\/\//.test(s.slice(i, i + 8)) && !/\w/.test(s[i - 1] || '')) {
      let url = /^[^\s<>"`\u0001]{8,2000}/.exec(s.slice(i, i + 2000))?.[0] || '';
      url = url.replace(/[.,;:!?'*_~]+$/, '');
      while (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1);
      const href = cleanHref(url);
      if (href && url.length > 8) { push({ t: 'link', href, c: [{ t: 'text', v: url }] }); i += url.length; continue; }
    }
    text += c;
    i++;
  }
  push();
  return out;
}

// Does this piece of code look like a path in the project, such as src/App.jsx or App.jsx:12?
export function asPath(v) {
  const m = /^((?:\.{0,2}\/)?(?:[\w@.+-]+\/)*[\w@+-][\w@.+-]*\.[a-z][a-z0-9]{0,9}|\.[a-z][\w.-]+)(?::(\d+)(?:[:-]\d+)?)?$/i.exec(v);
  if (!m || v.length > 200 || /^(www\.|[\d.]+$)/.test(v)) return null;
  if (!v.includes('/') && /\.(com|org|net|io|dev|ai|app|log|map|length|push|then|catch|call|apply|bind|prototype|env)$/i.test(m[1]) && !m[1].startsWith('.')) return null;
  return { path: m[1], line: m[2] ? Number(m[2]) : null };
}
