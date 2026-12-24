'use client';
import { memo, useMemo, useState } from 'react';
import * as core from '../lib/core.js';
import { asPath, parseMarkdown } from '../lib/markdown.js';
import { Icon } from './icons.js';

export function CopyButton({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { core.toast('The browser did not allow copying.', 'error'); } };
  return <button className="copy" data-testid="copy-code" onClick={copy}><Icon name={done ? 'check' : 'copy'} size={14} />{done ? 'Copied' : label}</button>;
}

const openPath = (p) => core.openFile(core.current(), p.path, p.line);

function Inline({ nodes }) {
  return nodes.map((n, i) => {
    if (n.t === 'text') return n.v;
    if (n.t === 'code') { const p = asPath(n.v); return p ? <button key={i} className="code path" data-testid="path-link" title="Open in the side pane" onClick={() => openPath(p)}>{n.v}</button> : <code key={i} className="code">{n.v}</code>; }
    if (n.t === 'strong') return <strong key={i}><Inline nodes={n.c} /></strong>;
    if (n.t === 'em') return <em key={i}><Inline nodes={n.c} /></em>;
    if (n.t === 'del') return <del key={i}><Inline nodes={n.c} /></del>;
    if (n.t === 'span') return <span key={i}><Inline nodes={n.c} /></span>;
    if (n.t === 'br') return <br key={i} />;
    if (n.t === 'link') return <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" title={n.href}><Inline nodes={n.c} /></a>;
    // Loading a picture tells its server something, so pictures are only linked.
    if (n.t === 'image') return n.href ? <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" title={n.href}>{n.alt || 'Image'} (picture)</a> : <span key={i}>{n.alt}</span>;
    return null;
  });
}

function Blocks({ nodes }) {
  return nodes.map((n, i) => {
    if (n.t === 'p') return <p key={i}><Inline nodes={n.c} /></p>;
    if (n.t === 'heading') { const H = `h${Math.min(6, n.level + 1)}`; return <H key={i}><Inline nodes={n.c} /></H>; }
    if (n.t === 'code') return <div key={i} className="codeblock"><div className="codeblock-head"><span>{n.lang || 'text'}</span><CopyButton text={n.text} /></div><pre tabIndex={0}><code>{n.text}</code></pre></div>;
    if (n.t === 'quote') return <blockquote key={i}><Blocks nodes={n.c} /></blockquote>;
    if (n.t === 'hr') return <hr key={i} />;
    if (n.t === 'list') {
      const L = n.ordered ? 'ol' : 'ul';
      return <L key={i} start={n.ordered ? n.start : undefined}>{n.items.map((it, j) => <li key={j} className={it.task === null ? undefined : 'task'}>{it.task !== null && <input type="checkbox" checked={it.task} readOnly tabIndex={-1} aria-label={it.task ? 'Done' : 'Not done'} />}{it.c.length === 1 && it.c[0].t === 'p' ? <Inline nodes={it.c[0].c} /> : <Blocks nodes={it.c} />}</li>)}</L>;
    }
    if (n.t === 'table') return <div key={i} className="table"><table><thead><tr>{n.head.map((c, j) => <th key={j} className={n.align[j] || undefined}><Inline nodes={c} /></th>)}</tr></thead><tbody>{n.rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} className={n.align[j] || undefined}><Inline nodes={c} /></td>)}</tr>)}</tbody></table></div>;
    return null;
  });
}

export default memo(function Markdown({ text }) {
  const tree = useMemo(() => parseMarkdown(text), [text]);
  return <div className="md"><Blocks nodes={tree} /></div>;
});
