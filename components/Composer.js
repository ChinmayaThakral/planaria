'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as core from '../lib/core.js';
import { dollars } from './ContextBar.js';
import { Icon } from './icons.js';
import ModelPicker, { Above, TeamPicker, useInside } from './ModelPicker.js';

// Commands or files to choose from. The one that Enter would take is always in sight.
function Suggestions({ pick, ...rest }) {
  const box = useRef(null);
  useInside(box);
  useLayoutEffect(() => { box.current.children[pick]?.scrollIntoView({ block: 'nearest' }); }, [pick]);
  return <div ref={box} className="menu above" role="listbox" id="suggestions" {...rest} />;
}

export default function Composer({ s }) {
  const { state } = core;
  const r = core.rt(s.id);
  const input = useRef(null);
  const picker = useRef(null);
  const { images } = r;
  const setImages = (list) => core.setImages(s, list);
  const [files, setFiles] = useState(null); // suggestions for @
  const [at, setAt] = useState(0);
  const text = s.draft || '';
  const setText = (v) => core.setDraft(s, v);
  useLayoutEffect(() => { const el = input.current; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 280)}px`; }, [text, s.id]);
  useEffect(() => { if (!core.isTouch()) input.current?.focus({ preventScroll: true }); setFiles(null); }, [s.id]);

  const slash = /^\/(\w*)$/.exec(text);
  const commands = slash ? core.COMMANDS.filter((c) => c.name.startsWith(slash[1].toLowerCase())) : [];
  const options = files?.length ? files : commands;
  const pick = Math.min(at, Math.max(0, options.length - 1));

  const change = async (e) => {
    const { value, selectionStart } = e.target;
    setText(value);
    setAt(0);
    const m = /(?:^|\s)@([\w./-]*)$/.exec(value.slice(0, selectionStart));
    if (!m) { setFiles(null); return; }
    const found = await core.suggestFiles(s, m[1]);
    if (input.current?.value === value) setFiles(found);
  };
  const choose = (o) => {
    if (o.name) { if (o.takes) setText(`/${o.name} `); else core.send(`/${o.name}`); input.current.focus(); return; }
    const el = input.current;
    const before = text.slice(0, el.selectionStart).replace(/@[\w./-]*$/, `@${o} `);
    setText(before + text.slice(el.selectionStart));
    setFiles(null);
    if (!s.sources.pins.includes(o)) core.togglePin(s, o);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(before.length, before.length); });
  };
  const submit = () => { if (core.send(text, images)) setFiles(null); };
  const keys = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (options.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((pick + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length); return; }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); choose(options[pick]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (files) setFiles(null); else setText(''); return; }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !(e.shiftKey || core.isTouch()))) { e.preventDefault(); submit(); }
  };
  const attach = core.takeFiles;
  const paste = (e) => { const found = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/')); if (found.length) { e.preventDefault(); attach(found); } };
  const ready = Boolean(text.trim() || images.length);
  const seesNot = images.length > 0 && core.findModel(s.model)?.vision === false;
  return (
    <div className="composer-wrap">
      {s.queue.length > 0 && <div className="queue" data-testid="queue">{s.queue.map((q) => <div key={q.id} className="queued"><span>{q.goal ? 'Next goal' : q.everyone ? 'Next, for the whole team' : 'Next'}: {q.text || 'Image'}</span><button className="icon-button" aria-label="Remove from queue" data-testid="unqueue" onClick={() => core.unqueue(s, q.id)}><Icon name="x" size={14} /></button></div>)}</div>}
      {s.goal && <Goal s={s} idle={!r.working && !r.watching} input={input} />}
      <div className="composer" data-testid="composer" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); attach([...e.dataTransfer.files]); }}>
        {options.length > 0 && (
          <Suggestions pick={pick} aria-label={files ? 'Files' : 'Commands'} data-testid={files ? 'file-menu' : 'slash-menu'}>
            {options.map((o, i) => <button key={o.name || o} id={`suggestion-${i}`} role="option" aria-selected={i === pick} className={i === pick ? 'on' : ''} data-testid="menu-option" onMouseMove={() => { if (i !== pick) setAt(i); }} onMouseDown={(e) => { e.preventDefault(); choose(o); }}>{o.name ? <><span className="mono">/{o.name}</span><span className="quiet">{o.about}</span></> : <><Icon name="file" size={14} /><span className="mono">{o}</span></>}</button>)}
          </Suggestions>
        )}
        {images.length > 0 && <div className="shots" data-testid="attachments">{images.map((src, i) => <span key={i} className="shot"><img src={src} alt={`Attachment ${i + 1}`} /><button className="icon-button" aria-label="Remove image" onClick={() => setImages(images.filter((_, j) => j !== i))}><Icon name="x" size={12} /></button></span>)}{seesNot && <span className="hint">This model cannot see images.</span>}</div>}
        <textarea ref={input} rows={1} value={text} onChange={change} onKeyDown={keys} onPaste={paste} data-testid="composer-input" aria-label="Message" aria-autocomplete="list" aria-controls={options.length ? 'suggestions' : undefined} aria-activedescendant={options.length ? `suggestion-${pick}` : undefined} placeholder={r.working ? 'Add something. It is sent at the next step.' : r.watching ? 'Another window is at work here. You can send when it is done.' : window.innerWidth < 520 ? 'Describe what to build or change' : 'Describe what to build or change. / for commands, @ for files'} />
        <div className="composer-row">
          <button className="icon-button" onClick={() => picker.current.click()} aria-label="Attach images" title="Attach images" data-testid="attach"><Icon name="image" /></button>
          <input ref={picker} type="file" accept="image/*" multiple hidden data-testid="attach-input" onChange={(e) => { attach([...e.target.files]); e.target.value = ''; }} />
          <span className="grow" />
          {r.working && !ready
            ? <button className="send stop" onClick={() => core.stop(s.id)} data-testid="stop" aria-label="Stop" title="Stop (Esc)"><span /></button>
            : <button className={ready ? 'send ready' : 'send'} onClick={submit} disabled={!ready} data-testid="send" aria-label={r.working ? 'Add to queue' : 'Send'}><Icon name="up" /></button>}
        </div>
      </div>
      <div className="pills" data-testid="pills">
        <FolderPill s={s} /><ModePill s={s} /><ModelPicker s={s} /><TeamPicker s={s} /><EffortPill s={s} /><ContextPill s={s} />
      </div>
    </div>
  );
}

// The goal every model works on. It stays here until one of them says that it is reached, or until you drop it.
function Goal({ s, idle, input }) {
  const begun = s.items.some((it) => it.goal && it.at === s.goal.at);
  return (
    <div className="goal" data-testid="goal">
      <Icon name="flag" size={14} />
      <button className="goal-text" title={`${s.goal.text}\n\nClick to change it`} data-testid="goal-text" onClick={() => { core.runSlash(s, 'goal'); input.current.focus(); }}><span className="quiet">Goal</span> {s.goal.text}</button>
      {idle && begun && <button className="button small" data-testid="goal-go" onClick={() => core.retry(s)}>Keep going</button>}
      <button className="icon-button" aria-label="Drop the goal" title="Drop the goal" data-testid="goal-drop" onClick={() => core.setGoal(s, '')}><Icon name="x" size={14} /></button>
    </div>
  );
}

function Pill({ name, icon, label, tone, children, title }) {
  const open = core.state.ui.menu === name;
  return (
    <div className="pill-wrap">
      <button className={`pill ${tone || ''}`} data-testid={`pill-${name}`} aria-haspopup="menu" aria-expanded={open} title={title} onClick={() => core.toggleMenu(name)}><Icon name={icon} size={14} /><span className="pill-text">{label}</span></button>
      {open && <Above role="menu" data-testid={`menu-${name}`}>{children}</Above>}
    </div>
  );
}
const Choice = ({ on, name, about, id, onClick, tone }) => <button role="menuitemradio" aria-checked={on} className={`choice ${tone || ''}`} data-testid={id} onClick={onClick}><span className="choice-tick">{on && <Icon name="check" size={14} />}</span><span><span className="choice-name">{name}</span>{about && <span className="choice-about">{about}</span>}</span></button>;

function FolderPill({ s }) {
  const r = core.rt(s.id);
  const terminal = core.terminalCommand(s);
  const recent = core.WEB ? [] : core.state.settings.folders.filter((f) => f !== s.folder);
  const go = async (f) => { try { await core.openFolder(s, f); } catch (e) { core.toast(e.message, 'error'); } };
  return (
    <Pill name="folder" icon={s.folder ? 'folder' : 'box'} label={s.folder ? s.folder.split('/').pop() : 'Private workspace'} title={core.isAway(s) ? `${s.folder}, on your computer. It cannot be reached from here.` : s.folder || 'Files stay inside the app'} tone={r.folderError ? 'bad' : ''}>
      {!core.isAway(s) && <Choice id="use-private" on={!s.folder} name="Private workspace" about="Files stay inside the app. No shell." onClick={() => core.usePrivate(s)} />}
      {s.folder && <Choice on name={s.folder.split('/').pop()} about={core.isAway(s) ? 'On your computer. It cannot be reached from here.' : r.folderError || s.folder} onClick={() => core.ui({ menu: null })} />}
      {recent.map((f) => <Choice key={f} name={f.split('/').pop()} about={f} onClick={() => go(f)} />)}
      <hr />
      {core.WEB && <a className="choice" role="menuitem" data-testid="get-app" href={core.GET_APP} target="_blank" rel="noreferrer"><span className="choice-tick"><Icon name="folder" size={14} /></span><span><span className="choice-name">Work in your own folders</span><span className="choice-about">With the app for Mac, Windows and Linux. It also runs commands</span></span></a>}
      {!core.WEB && <button className="choice" role="menuitem" data-testid="open-folder" onClick={() => core.chooseFolder(s)}><span className="choice-tick"><Icon name="folder" size={14} /></span><span className="choice-name">Open a folder…</span></button>}
      {s.folder && !core.WEB && <button className="choice" role="menuitem" data-testid="open-claude" onClick={() => core.openDialog('claude', { folder: s.folder })}><span className="choice-tick"><Icon name="terminal" size={14} /></span><span><span className="choice-name">Continue a session from another agent…</span><span className="choice-about">Claude Code, Codex and others, with everything in it</span></span></button>}
      {terminal && <button className="choice" role="menuitem" data-testid="to-terminal" onClick={() => { navigator.clipboard?.writeText(terminal).then(() => core.toast('Copied. Paste it in your terminal to go on there.'), () => core.toast(terminal)); core.ui({ menu: null }); }}><span className="choice-tick"><Icon name="copy" size={14} /></span><span><span className="choice-name">Go on in the terminal</span><span className="choice-about">Copies the command for {core.provider(s.model.provider).name}</span></span></button>}
    </Pill>
  );
}
function ModePill({ s }) {
  const mode = core.MODES.find((m) => m.id === s.mode);
  const allowed = Object.keys(s.allow);
  return (
    <Pill name="mode" icon="shield" label={mode.name} tone={s.mode === 'bypass' ? 'bad' : ''}>
      {core.MODES.map((m) => <Choice key={m.id} id={`mode-${m.id}`} on={m.id === s.mode} name={m.name} about={m.about} tone={m.id === 'bypass' ? 'danger' : ''} onClick={() => (m.id === 'bypass' && s.mode !== 'bypass' ? core.openDialog('confirm-bypass', { id: s.id }) : core.setMode(s, m.id))} />)}
      {allowed.length > 0 && <><hr /><p className="menu-note">Always allowed in this session</p>{allowed.map((name) => <button key={name} className="choice" role="menuitem" data-testid="disallow" onClick={() => core.disallow(s, name)}><span className="choice-tick"><Icon name="x" size={14} /></span><span className="choice-name mono">{name}</span></button>)}</>}
    </Pill>
  );
}
function EffortPill({ s }) {
  return <Pill name="effort" icon="gauge" label={s.effort === 'default' ? 'Effort' : s.effort === 'off' ? 'No thinking' : `${s.effort[0].toUpperCase()}${s.effort.slice(1)} effort`}>{core.EFFORTS.map((e) => <Choice key={e} id={`effort-${e}`} on={s.effort === e} name={e === 'default' ? "Model's default" : e === 'off' ? 'No thinking' : e[0].toUpperCase() + e.slice(1)} about={e === 'off' ? 'Faster, for models that think by default' : undefined} onClick={() => { core.changeSession(s.id, { effort: e }); core.ui({ menu: null }); }} />)}</Pill>;
}
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);

// How much is loaded on purpose, how full the window is, and what reading it costs before anything is sent.
function ContextPill({ s }) {
  const use = core.contextUse(s);
  const cost = core.readCost(s);
  const level = core.levelOf(s.sources);
  const next = cost && (cost.warm ? cost.again : cost.full);
  return (
    <Pill name="context" icon="layers" title="How much the model gets to see" label={`Context${use ? ` ${Math.round(use.full * 100)}%` : ''}${next >= 0.01 ? `, ${dollars(next)}` : ''}`}>
      {core.LEVELS.map((l) => <Choice key={l.id} id={`level-${l.id}`} on={level === l.id} name={l.name} about={l.about} onClick={() => core.setLevel(s, l.id)} />)}
      {level === 'custom' && <Choice id="level-custom" on name="Your own mix" about="Set in the Context tab." onClick={() => core.ui({ menu: null })} />}
      <hr />
      {use && <p className="menu-note" data-testid="context-cost">{short(use.tokens)} of {short(use.window)} tokens now.{cost ? ` Reading that costs ${dollars(cost.full)}${cost.again < cost.full ? `, or ${dollars(cost.again)} while the service remembers it` : ''}.` : core.isOwn(s.model) ? ' Free, on your own machine.' : core.isPlan(s.model) ? " Nothing extra to pay, but it counts towards your plan's limits." : ''}</p>}
      <button className="choice" role="menuitem" data-testid="context-more" onClick={() => { core.ui({ menu: null }); core.openPane('context'); core.measureContext(s); }}><span className="choice-tick"><Icon name="layers" size={14} /></span><span className="choice-name">All options…</span></button>
    </Pill>
  );
}
