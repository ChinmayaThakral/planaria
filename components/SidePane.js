'use client';
import { useEffect, useRef, useState } from 'react';
import * as core from '../lib/core.js';
import { Icon } from './icons.js';
import { ContextBar, LAYERS, dollars } from './ContextBar.js';
import { ModelList } from './ModelPicker.js';
import { Diff, Steps } from './Transcript.js';

const TABS = [['files', 'Files'], ['changes', 'Changes'], ['preview', 'Preview'], ['tasks', 'Tasks'], ['context', 'Context']];

export default function SidePane({ s }) {
  const { tab } = core.state.ui;
  const wide = (px) => core.setSetting('paneWidth', Math.round(Math.min(Math.max(px, 320), window.innerWidth * 0.7)));
  const nudge = (e) => { const by = { ArrowLeft: 24, ArrowRight: -24 }[e.key]; if (by) { e.preventDefault(); wide(core.state.settings.paneWidth + by); } };
  const drag = (e) => {
    e.preventDefault();
    const from = e.clientX;
    const width = core.state.settings.paneWidth;
    const move = (m) => wide(width + from - m.clientX);
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); document.body.classList.remove('dragging'); };
    document.body.classList.add('dragging');
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  return (
    <aside className="pane" data-testid="pane" aria-label="Side pane">
      <div className="pane-grip" onPointerDown={drag} onKeyDown={nudge} tabIndex={0} role="separator" aria-orientation="vertical" aria-label="Width of the side pane" aria-valuenow={core.state.settings.paneWidth} aria-valuemin={320} />
      <div className="tabs">
        <div role="tablist" aria-label="Side pane">{TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} data-testid={`tab-${id}`} onClick={() => { core.openPane(id); if (id === 'context') core.measureContext(s); }}>{name}</button>)}</div>
        <button className="icon-button" onClick={() => core.ui({ pane: false })} aria-label="Close side pane" data-testid="pane-close"><Icon name="x" /></button>
      </div>
      <div className="pane-body" key={s.id} role="tabpanel">
        {core.isAway(s) && ['files', 'changes', 'preview'].includes(tab) ? <Away s={s} /> : <>{tab === 'files' && <Files s={s} />}{tab === 'changes' && <Changes s={s} />}{tab === 'preview' && <Preview s={s} />}</>}{tab === 'tasks' && <Tasks s={s} />}{tab === 'context' && <Context s={s} />}
      </div>
    </aside>
  );
}

// The web version cannot reach a folder. What was read and changed there can be seen in the conversation itself.
const Away = ({ s }) => <p className="empty" data-testid="away">The folder of this conversation is on your computer, in <span className="mono">{s.folder}</span>. It cannot be opened from here. You can go on talking about it, and work in it again in the app on that computer.</p>;

function Files({ s }) {
  const r = core.rt(s.id);
  useEffect(() => { if (s.folder && !r.tree['']) core.loadDir(s, ''); }, [s, s.folder, r]);
  if (r.viewer) return <Viewer s={s} v={r.viewer} />;
  const top = core.treeOf(s, '');
  if (r.treeError) return <p className="empty">{r.treeError}</p>;
  if (!top) return <p className="empty">Loading…</p>;
  if (!top.length) return <p className="empty">{s.folder ? 'This folder is empty.' : 'No files yet. Files the model writes appear here and stay inside the app.'}</p>;
  return (
    <>
      <div className="tree" data-testid="file-tree"><Level s={s} path="" depth={0} /></div>
      {!s.folder && <button className="button small" data-testid="download-all" onClick={() => core.downloadAll(s)}><Icon name="download" size={14} />Download all as zip</button>}
    </>
  );
}
function Level({ s, path, depth }) {
  const r = core.rt(s.id);
  const entries = core.treeOf(s, path);
  if (!entries) return null;
  return entries.map((e) => {
    const name = e.path.split('/').pop();
    const open = r.open.has(e.path);
    const pinned = s.sources.pins.includes(e.path);
    if (e.type === 'dir') return <div key={e.path}><button className="leaf" style={{ paddingLeft: 8 + depth * 14 }} disabled={e.skipped} aria-expanded={open} data-testid="tree-dir" onClick={() => core.toggleDir(s, e.path)}><Icon name={open ? 'down' : 'right'} size={12} />{name}{e.skipped && <span className="quiet">skipped</span>}</button>{open && <Level s={s} path={e.path} depth={depth + 1} />}</div>;
    return <div key={e.path} className="leaf-row"><button className="leaf" style={{ paddingLeft: 26 + depth * 14 }} data-testid="tree-file" data-path={e.path} onClick={() => core.openFile(s, e.path)}>{name}{e.type === 'link' && <span className="quiet">link</span>}</button><button className={pinned ? 'icon-button pin on' : 'icon-button pin'} aria-label={pinned ? `Unpin ${name}` : `Pin ${name} in context`} title={pinned ? 'Unpin from context' : 'Pin in context'} data-testid="pin-file" onClick={() => core.togglePin(s, e.path)}><Icon name="pin" size={13} /></button></div>;
  });
}
function Viewer({ s, v }) {
  const line = useRef(null);
  useEffect(() => { line.current?.scrollIntoView({ block: 'center' }); }, [v.path, v.line, v.text]);
  const html = /\.(html?|svg)$/i.test(v.path);
  return (
    <div className="viewer" data-testid="file-viewer" data-path={v.path}>
      <div className="viewer-head"><button className="icon-button" onClick={() => core.closeFile(s)} aria-label="Back to files" data-testid="viewer-back"><Icon name="undo" size={14} /></button><span className="mono viewer-path">{v.path}</span>
        {html && <button className="button small" data-testid="viewer-preview" onClick={() => { try { core.showPreview(s, v.path); } catch (e) { core.toast(e.message, 'error'); } }}><Icon name="eye" size={14} />Preview</button>}
        {v.text !== undefined && <button className="icon-button" aria-label="Download this file" title="Download" data-testid="download-file" onClick={() => core.download(v.path, v.text)}><Icon name="download" size={14} /></button>}</div>
      {v.loading && <p className="empty">Loading…</p>}
      {v.error && <p className="empty">{v.error}</p>}
      {v.image ? <img className="viewer-image" src={v.image} alt={v.path} /> : v.binary && <p className="empty">This is not a text file.</p>}
      {v.text !== undefined && <pre className="source" tabIndex={0}>{v.text.replace(/\n$/, '').split('\n').slice(0, 5000).map((t, i) => <span key={i} ref={v.line === i + 1 ? line : null} className={v.line === i + 1 ? 'src here' : 'src'}><span className="n">{i + 1}</span>{t}{'\n'}</span>)}</pre>}
    </div>
  );
}

function Changes({ s }) {
  const { changes } = core.rt(s.id);
  const count = Object.keys(s.originals).length;
  useEffect(() => { core.loadChanges(s); }, [s, count]);
  if (!changes) return <p className="empty">Loading…</p>;
  if (!changes.length) return <p className="empty">No changes yet. Edits the model makes with its file tools show up here, compared with how each file was before. Changes made by commands are not tracked.</p>;
  return (
    <div data-testid="changes">
      <p className="quiet pane-note">{changes.length} {changes.length === 1 ? 'file' : 'files'} changed in this session</p>
      {changes.map((c) => <section key={c.path} className="change" data-testid="change" data-path={c.path}><div className="change-tools"><span className={`status ${c.status}`}>{c.status}</span>{!c.tooBig && <button className="linkish" data-testid="revert" onClick={() => core.openDialog('confirm-revert', { id: s.id, path: c.path, status: c.status })}>Put back</button>}</div>{c.tooBig ? <p>{c.path} is too large to compare.</p> : <Diff diff={c} path={c.path} />}</section>)}
    </div>
  );
}

function Preview({ s }) {
  const r = core.rt(s.id);
  const p = s.preview;
  const [address, setAddress] = useState('');
  useEffect(() => { setAddress(p?.url || p?.path || ''); if (p?.kind === 'file' && r.page?.path !== p.path) core.renderPreview(s); }, [p?.url, p?.path, p?.kind, r, s]);
  const go = (e) => { e.preventDefault(); try { core.showPreview(s, address); } catch (err) { core.toast(err.message, 'error'); } };
  return (
    <div className="preview">
      <form className="preview-bar" onSubmit={go}><button type="button" className="icon-button" aria-label="Reload" data-testid="preview-reload" onClick={() => core.reloadPreview(s)} disabled={!p}><Icon name="refresh" size={14} /></button><input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={core.WEB ? 'index.html' : 'localhost:5173 or index.html'} aria-label="Address" data-testid="preview-address" />{p?.kind === 'address' && <a className="icon-button" href={p.url} target="_blank" rel="noopener noreferrer" aria-label="Open in a new tab"><Icon name="open" size={14} /></a>}</form>
      {r.blocked?.length > 0 && !p?.online && p?.kind === 'file' && <div className="notice small" data-testid="preview-blocked">This page wants to load things from {r.blocked.slice(0, 3).join(', ')}. Previews are cut off from the internet unless you allow it. <button className="linkish" data-testid="preview-online" onClick={() => core.previewOnline(s, true)}>Allow for this page</button></div>}
      {!p && <p className="empty">Nothing to show yet. Open an HTML file from {core.WEB ? 'the Files tab' : 'your project, or a server running on this computer'}.</p>}
      {p?.kind === 'address' && <iframe key={p.n} className="frame" title="Preview" src={p.url} data-testid="preview-frame" sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads" referrerPolicy="no-referrer" allow="" />}
      {p?.kind === 'file' && r.page?.error && <p className="empty">{r.page.error}</p>}
      {p?.kind === 'file' && r.page?.html !== undefined && <Sandboxed key={`${r.page.n}${p.online}`} html={r.page.html} online={p.online} onBlocked={(host) => core.previewBlocked(s, host)} />}
    </div>
  );
}
function Sandboxed({ html, online, onBlocked }) {
  const frame = useRef(null);
  useEffect(() => {
    const hear = (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      if (e.data?.planaria === 'ready') frame.current.contentWindow.postMessage({ planaria: 'show', html }, '*');
      if (e.data?.planaria === 'blocked') onBlocked(String(e.data.host).slice(0, 100));
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, [html, onBlocked]);
  return <iframe ref={frame} className="frame" title="Preview" data-testid="preview-frame" sandbox="allow-scripts allow-forms" src={online ? 'sandbox/preview-online.html' : 'sandbox/preview.html'} referrerPolicy="no-referrer" allow="" />;
}

function Tasks({ s }) {
  const { procs } = core.state;
  useEffect(() => { core.pollProcs(); }, []);
  return (
    <>
      <h2 className="pane-heading">Plan</h2>
      {s.plan.length ? <Steps steps={s.plan} /> : <p className="empty tight">The model's task list appears here.</p>}
      {!core.WEB && <h2 className="pane-heading">Running in the background</h2>}
      {!core.WEB && !procs.length && <p className="empty tight">Nothing is running.</p>}
      {procs.map((p) => (
        <section key={p.id} className="proc" data-testid="proc" data-id={p.id} data-running={p.running}>
          <div className="proc-head"><span className={p.running ? 'dot' : 'dot off'} /><code className="proc-command">{p.command}</code><button className="button small" data-testid="proc-stop" onClick={() => core.stopProc(p.id)}>{p.running ? 'Stop' : 'Clear'}</button></div>
          <p className="quiet proc-where">{p.root}{p.running ? '' : `, ended ${p.signal ? `by ${p.signal}` : `with code ${p.code}`}`}</p>
          {p.tail && <pre>{p.tail}</pre>}
        </section>
      ))}
    </>
  );
}

const tokens = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k` : `${n}`);
function Context({ s }) {
  const r = core.rt(s.id);
  const use = core.contextUse(s);
  const src = s.sources;
  const [doc, setDoc] = useState('');
  const [busy, setBusy] = useState(false);
  const [planner, setPlanner] = useState(false);
  const [backup, setBackup] = useState(false);
  const [helping, setHelping] = useState(false);
  const { fallback, helper, secondLook, cleanStart } = core.state.settings;
  const cost = core.readCost(s);
  const level = core.levelOf(src);
  const near = core.isOwn(s.model);
  useEffect(() => { core.measureContext(s); }, [s, s.model?.id, s.model?.provider]);
  const add = async (e) => { e.preventDefault(); if (!doc.trim()) return; setBusy(true); try { await core.addDoc(s, doc); setDoc(''); } catch (err) { core.toast(err.message, 'error'); } setBusy(false); };
  const others = core.sorted().filter((x) => x.id !== s.id && core.lengthOf(x) > 1 && !src.sessions.includes(x.id));
  const Toggle = ({ on, set, name, about, id }) => <label className="toggle"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} data-testid={id} /><span><span className="choice-name">{name}</span><span className="choice-about">{about}</span></span></label>;
  return (
    <div className="context" data-testid="context-tab">
      {use ? <><p className="context-total"><strong>{tokens(use.tokens)}</strong> of {tokens(use.window)} tokens in use{r.status ? <span className="quiet">, {r.status}</span> : null}</p><ContextBar use={use} thick />
        <ul className="legend" data-testid="context-legend">{LAYERS.filter(([k]) => use.parts?.[k]).map(([k, name]) => <li key={k}><span className={`swatch layer-${k}`} />{name}<span className="legend-n">{tokens(use.parts[k])}</span></li>)}{use.left > 0 && <li><span className="swatch layer-left" />No room here, in the log<span className="legend-n">{tokens(use.left)}</span></li>}</ul>
        {use.counts && src.project !== 'off' && <p className="quiet" data-testid="context-counts">{use.counts.files} {use.counts.files === 1 ? 'file' : 'files'} in full, {use.counts.outlines} as outlines{use.counts.unlisted ? `, ${use.counts.unlisted} by name only` : ''}.</p>}
        {cost && <p className="quiet" data-testid="read-cost">Reading this costs {dollars(cost.full)}{cost.again < cost.full ? `, or ${dollars(cost.again)} while the service still remembers it (a few minutes to an hour)` : ''}.</p>}
        {use.tokens > 32_000 && core.wantsCoach(s, core.provider(s.model.provider)) && <p className="hint">Many small models start to lose details past about 32k tokens. If answers get worse, load less.</p>}</> : <p className="empty tight">Pick a model to see how full its window is.</p>}
      {r.contextError && <p className="bad">{r.contextError}</p>}

      <h2 className="pane-heading">How much to load</h2>
      <div className="segmented" role="radiogroup" aria-label="How much to load">{core.LEVELS.map((l) => <button key={l.id} role="radio" aria-checked={level === l.id} data-testid={`load-${l.id}`} onClick={() => core.setLevel(s, l.id)}>{l.id === 'off' ? 'Nothing extra' : l.name}</button>)}</div>
      <p className="quiet">{level === 'custom' ? 'Your own mix of the options below.' : core.LEVELS.find((l) => l.id === level).about} The conversation is always there in full.</p>

      <h2 className="pane-heading">Project files</h2>
      <div className="segmented" role="radiogroup" aria-label="Project files">{[['off', 'Off'], ['outline', 'Outlines'], ['full', 'Full files']].map(([id, name]) => <button key={id} role="radio" aria-checked={src.project === id} data-testid={`project-${id}`} onClick={() => core.setSources(s, { project: id })}>{name}</button>)}</div>
      <label className="dial"><span>Fill up to {src.fill}% of the window</span><input type="range" min="10" max="90" step="5" value={src.fill} style={{ '--at': `${((src.fill - 10) / 80) * 100}%` }} data-testid="fill" onChange={(e) => core.setSources(s, { fill: Number(e.target.value) })} /></label>
      {!near && <label className="ceiling">On hosted services, load at most <select value={src.ceiling} onChange={(e) => core.setSources(s, { ceiling: Number(e.target.value) })} data-testid="ceiling" aria-label="Most tokens to load on hosted services">{[25_000, 50_000, 100_000, 200_000, 400_000].map((n) => <option key={n} value={n}>{n / 1000}k tokens</option>)}<option value={0}>as much as fits</option></select></label>}
      <button className="linkish" onClick={() => core.reloadSources(s)} data-testid="reload-context">Read everything again</button>

      <h2 className="pane-heading">Pinned files</h2>
      {src.pins.length ? <ul className="chips">{src.pins.map((f) => <li key={f} className="chip"><span className="mono">{f}</span><button className="icon-button" aria-label={`Unpin ${f}`} onClick={() => core.togglePin(s, f)}><Icon name="x" size={12} /></button></li>)}</ul> : <p className="empty tight">Type @ in the message box, or use the pin in the Files tab.</p>}

      {!core.WEB && <h2 className="pane-heading">Documentation</h2>}
      {!core.WEB && <form className="own-answer" onSubmit={add}><input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="docs address, such as svelte.dev" aria-label="Documentation address" data-testid="doc-address" /><button className="button" disabled={busy || !doc.trim()} data-testid="doc-add">{busy ? 'Reading' : 'Add'}</button></form>}
      {src.docs.length > 0 && <ul className="chips">{src.docs.map((d) => <li key={d.url} className="chip" title={d.url}>{d.title.slice(0, 40)}<button className="icon-button" aria-label="Remove" onClick={() => core.setSources(s, { docs: src.docs.filter((x) => x !== d) })}><Icon name="x" size={12} /></button></li>)}</ul>}
      {s.folder && <Toggle id="use-packages" on={src.packages} set={(v) => core.setSources(s, { packages: v })} name="Installed packages" about="Readmes of the exact versions in node_modules" />}
      {s.folder && <Toggle id="use-git" on={src.git} set={(v) => core.setSources(s, { git: v })} name="Git" about="Recent commits and uncommitted changes" />}
      {s.folder && <Toggle id="use-history" on={src.history} set={(v) => core.setSources(s, { history: v })} name="Earlier sessions in this folder" about="A new session carries on from the old ones" />}

      <h2 className="pane-heading">Examples to learn from</h2>
      {src.sessions.length > 0 && <ul className="chips">{src.sessions.map((id) => { const o = core.state.sessions.find((x) => x.id === id); return o && <li key={id} className="chip">{o.title.slice(0, 40)}<button className="icon-button" aria-label="Remove" onClick={() => core.setSources(s, { sessions: src.sessions.filter((x) => x !== id) })}><Icon name="x" size={12} /></button></li>; })}</ul>}
      {others.length > 0 ? <select value="" onChange={(e) => core.setSources(s, { sessions: [...src.sessions, e.target.value] })} aria-label="Attach a past session" data-testid="attach-session"><option value="" disabled>Attach a past session</option>{others.slice(0, 500).map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select> : <p className="empty tight">Finished sessions can be attached here, so a small model can copy how a strong one worked.</p>}

      <h2 className="pane-heading">Several models on one job</h2>
      <div className="planner"><span className="choice-name">A stronger model plans first</span><span className="choice-about">It reads the project and writes the plan. Your chosen model then does the work.</span>{s.planner ? <span className="chip" data-testid="planner">{core.modelLabel(s.planner)}<button className="icon-button" aria-label="No planner" data-testid="planner-off" onClick={() => core.setPlanner(s, null)}><Icon name="x" size={12} /></button></span> : <button className="button small" data-testid="planner-pick" onClick={() => setPlanner(!planner)}>Choose a planner</button>}{planner && !s.planner && <div className="models inline"><ModelList chosen={s.planner} onPick={(m) => { core.setPlanner(s, m); setPlanner(false); }} /></div>}</div>
      <div className="planner"><span className="choice-name">When your model gets stuck</span><span className="choice-about">{helper ? 'It steps in when edits or tests keep failing, when your model goes in circles, or when it gives up. It finishes that request, and with your next message your own model is back.' : 'Let a stronger model finish the request. Yours does the work, and the stronger one costs you only when it is needed.'}</span>
        {helper ? <span className="chip" data-testid="helper">{core.modelLabel(helper)}<button className="icon-button" aria-label="No helper" data-testid="helper-off" onClick={() => core.setHelper({ helper: null })}><Icon name="x" size={12} /></button></span> : <button className="button small" data-testid="helper-pick" aria-expanded={helping} onClick={() => setHelping(!helping)}>{helping ? 'Close' : 'Choose a model'}</button>}
        {helping && !helper && <div className="models inline"><ModelList onPick={(m) => { core.setHelper({ helper: m }); setHelping(false); }} /></div>}
        {helper && <Toggle id="helper-clean" on={cleanStart} set={(v) => core.setHelper({ cleanStart: v })} name="Let it start over" about="File changes of the stuck attempt are taken back first. In a large study this solved more than carrying on" />}
        {helper && <Toggle id="helper-look" on={secondLook} set={(v) => core.setHelper({ secondLook: v })} name="Also let it look over finished work" about="After each request that changed something. It fixes what is wrong" />}</div>
      <div className="planner"><span className="choice-name">When a model is not available</span><span className="choice-about">{fallback.length ? 'A plan has run out or a machine is off: the first of these that works carries on by itself, with everything so far.' : 'A plan has run out or a machine is off: the work stops and waits for you. Or choose models that carry on by themselves, with everything so far.'}</span>
        {fallback.length > 0 && <ul className="chips" data-testid="fallback">{fallback.map((m) => <li key={core.modelKey(m)} className="chip">{core.modelLabel(m)}<button className="icon-button" aria-label={`Remove ${core.modelLabel(m)}`} data-testid="fallback-off" onClick={() => core.setFallback(fallback.filter((x) => x !== m))}><Icon name="x" size={12} /></button></li>)}</ul>}
        {fallback.length < 5 && <button className="button small" data-testid="fallback-pick" aria-expanded={backup} onClick={() => setBackup(!backup)}>{backup ? 'Close' : fallback.length ? 'Add another' : 'Choose a model'}</button>}
        {backup && <div className="models inline"><ModelList onPick={(m) => { if (!fallback.some((x) => core.modelKey(x) === core.modelKey(m))) core.setFallback([...fallback, m]); setBackup(false); }} /></div>}</div>
      <div className="help-level"><span><span className="choice-name">When a stronger model takes over from a weaker one</span><span className="choice-about">{src.takeover === 'results' ? 'It gets your messages, the answers, the changed files and the last results. Every step stays in a log, word for word, and it can look up any of them. Studies found that strong models then do better.' : 'It gets every step, word for word, like any other model.'}</span></span>
        <div className="segmented" role="radiogroup" aria-label="When a stronger model takes over">{[['all', 'Every step'], ['results', 'Results first']].map(([id, name]) => <button key={id} role="radio" aria-checked={(src.takeover || 'all') === id} data-testid={`takeover-${id}`} onClick={() => core.setSources(s, { takeover: id })}>{name}</button>)}</div></div>
      <Toggle id="use-thinking" on={src.thinking} set={(v) => core.setSources(s, { thinking: v })} name="Share thinking between models" about="After a switch, the next model also sees why things were done" />

      <h2 className="pane-heading">Helping weaker models</h2>
      <Toggle id="use-check" on={src.check} set={(v) => core.setSources(s, { check: v })} name="Make it check its work" about="Asks once, if it changed files and tested nothing" />
      <Toggle id="use-remind" on={src.remind} set={(v) => core.setSources(s, { remind: v })} name="Repeat my request in long contexts" about="Keeps the goal next to the newest result" />
      <div className="help-level"><span><span className="choice-name">Extra help</span><span className="choice-about">Fewer tools, a worked example, steady settings, and a push to act and to test</span></span>
        <div className="segmented" role="radiogroup" aria-label="Extra help">{[['off', 'Off', false], ['auto', 'Weaker models', 'auto'], ['all', 'All models', true]].map(([id, name, value]) => <button key={id} role="radio" aria-checked={src.coach === value} data-testid={`coach-${id}`} onClick={() => core.setSources(s, { coach: value })}>{name}</button>)}</div>
        <span className="choice-about" data-testid="coach-now">{src.coach === 'auto' ? 'Weaker means: on your own machines, abliterated, or hosted and up to 35B. ' : ''}{core.provider(s.model?.provider) ? (core.wantsCoach(s, core.provider(s.model.provider)) ? 'On for the current model.' : 'Off for the current model.') : ''}</span></div>
    </div>
  );
}
