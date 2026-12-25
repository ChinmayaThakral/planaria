'use client';
import { useRef, useState } from 'react';
import * as core from '../lib/core.js';
import { Icon, Mark } from './icons.js';
import { useMenuKeys } from './ModelPicker.js';

export default function Sidebar() {
  const { state } = core;
  const { active, archived } = core.visibleSessions();
  const searching = Boolean(state.ui.search.trim());
  return (
    <nav className="sidebar" data-testid="sidebar" aria-label="Sessions">
      <div className="brand"><Mark size={22} /><span className="brand-name">Planaria</span>
        <button className="icon-button" onClick={() => core.ui({ sidebar: false })} aria-label="Hide sidebar" title="Hide sidebar (⌘B)"><Icon name="sidebar" /></button></div>
      <div className="side-new"><button className="side-action" data-testid="new-session" onClick={() => core.newSession()}><Icon name="plus" />New session</button><OpenFile className="icon-button" id="open-file" title="Open a conversation from a file"><Icon name="file" /></OpenFile></div>
      <label className="side-search"><Icon name="search" /><input data-testid="session-search" type="search" placeholder="Search sessions" value={state.ui.search} onChange={(e) => core.ui({ search: e.target.value })} /></label>
      <div className="session-list" data-testid="session-list">
        {active.map((s) => <Row key={s.id} s={s} />)}
        {!active.length && <p className="side-empty">{searching ? 'No session matches.' : 'No sessions yet.'}</p>}
        {archived.length > 0 && (
          <>
            <button className="side-heading" data-testid="archived-toggle" aria-expanded={state.ui.showArchived || searching} onClick={() => core.ui({ showArchived: !state.ui.showArchived })}><Icon name={state.ui.showArchived || searching ? 'down' : 'right'} size={12} />Archived ({archived.length})</button>
            {(state.ui.showArchived || searching) && archived.map((s) => <Row key={s.id} s={s} />)}
          </>
        )}
      </div>
      <div className="side-foot">
        <button className="side-action" data-testid="open-bench" onClick={() => core.openDialog('bench')}><Icon name="bench" />Bench</button>
        <button className="side-action" data-testid="open-settings" onClick={() => core.openDialog('settings')}><Icon name="gear" />Settings</button>
      </div>
    </nav>
  );
}

// Opens a conversation that was saved as a file, here or on another device.
export function OpenFile({ id, className, title, children }) {
  const picker = useRef(null);
  return (
    <>
      <button className={className} title={title} aria-label={title} data-testid={id} onClick={() => picker.current.click()}>{children}</button>
      <input ref={picker} type="file" hidden data-testid={`${id}-input`} onChange={(e) => { const [file] = e.target.files; if (file) core.openSaved(file); e.target.value = ''; }} />
    </>
  );
}

function RowMenu({ children }) {
  const box = useRef(null);
  useMenuKeys(box);
  return <div className="menu row-menu" role="menu" ref={box}>{children}</div>;
}

function Row({ s }) {
  const [editing, setEditing] = useState(false);
  const { state } = core;
  const r = core.rt(s.id);
  const menu = `row:${s.id}`;
  const needs = r.waiting.size > 0;
  const act = (fn) => () => { core.ui({ menu: null }); fn(); };
  if (editing) {
    const done = (e) => { core.rename(s.id, e.target.value); setEditing(false); };
    return <input className="row-rename" data-testid="rename-input" autoFocus defaultValue={s.title} onFocus={(e) => e.target.select()} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(e); if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); } }} aria-label="Session name" />;
  }
  return (
    <div className={`row${s.id === state.currentId ? ' current' : ''}`} data-testid="session-row" data-id={s.id} data-pinned={s.pinned || undefined}>
      <button className="row-main" onClick={() => core.select(s.id)} aria-current={s.id === state.currentId ? 'page' : undefined}>
        {(r.working || r.watching) && <span className={needs ? 'dot needs' : 'dot'} title={needs ? 'Waiting for you' : r.working ? 'Working' : 'Working in another window'} />}
        {s.pinned && !r.working && <Icon name="pin" size={12} />}
        <span className="row-title">{s.title}</span>
      </button>
      <button className="icon-button row-more" data-testid="row-menu" aria-label={`Options for ${s.title}`} aria-expanded={state.ui.menu === menu} onClick={() => core.toggleMenu(menu)}><Icon name="dots" /></button>
      {state.ui.menu === menu && (
        <RowMenu>
          <button role="menuitem" data-testid="row-rename" onClick={act(() => setEditing(true))}><Icon name="pencil" />Rename</button>
          <button role="menuitem" data-testid="row-pin" onClick={act(() => core.changeSession(s.id, { pinned: !s.pinned }))}><Icon name="pin" />{s.pinned ? 'Unpin' : 'Pin'}</button>
          <button role="menuitem" data-testid="row-duplicate" onClick={act(() => core.duplicate(s.id))}><Icon name="copy" />Duplicate, to try another model</button>
          <button role="menuitem" data-testid="row-save" onClick={act(() => core.saveAsFile(s))}><Icon name="download" />Save as a file, to go on elsewhere</button>
          <button role="menuitem" data-testid="row-archive" onClick={act(() => core.archive(s.id, !s.archived))}><Icon name="archive" />{s.archived ? 'Move back' : 'Archive'}</button>
          <button role="menuitem" className="danger" data-testid="row-delete" onClick={() => core.openDialog('confirm-delete', { id: s.id })}><Icon name="trash" />Delete</button>
        </RowMenu>
      )}
    </div>
  );
}
