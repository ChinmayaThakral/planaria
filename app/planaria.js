'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import * as core from '../lib/core.js';
import Composer from '../components/Composer.js';
import { ContextBar } from '../components/ContextBar.js';
import Dialogs from '../components/Dialogs.js';
import { Icon, Mark } from '../components/icons.js';
import SidePane from '../components/SidePane.js';
import Sidebar from '../components/Sidebar.js';
import Transcript from '../components/Transcript.js';

const keys = (e) => {
  if (e.key === 'Escape') { if (core.closeTopmost()) e.preventDefault(); return; }
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  const does = k === 'b' && !e.shiftKey ? () => core.ui({ sidebar: !core.state.ui.sidebar })
    : k === 'o' && e.shiftKey ? () => core.newSession()
      : k === 'm' && e.shiftKey ? () => core.toggleMenu('model')
        : k === 'k' && e.shiftKey ? () => core.swapModel()
          : k === ',' ? () => core.openDialog('settings') : null;
  if (does) { e.preventDefault(); does(); }
};
// A click anywhere else closes an open menu.
const away = (e) => { if (core.state.ui.menu && !e.target.closest('.menu, .pill, .row-more')) core.ui({ menu: null }); };

export default function Planaria() {
  useSyncExternalStore(core.subscribe, core.getVersion, () => 0);
  useEffect(() => {
    core.init();
    addEventListener('keydown', keys);
    addEventListener('mousedown', away);
    return () => { removeEventListener('keydown', keys); removeEventListener('mousedown', away); };
  }, []);
  const { state } = core;
  if (!state.loaded) return null;
  const s = core.current();
  const { ui } = state;
  return (
    <div className={`app${ui.sidebar ? ' with-sidebar' : ''}${ui.pane ? ' with-pane' : ''}`} style={{ '--pane': `${state.settings.paneWidth}px` }} data-testid="app">
      {ui.sidebar && <><Sidebar /><button className="scrim" aria-label="Close sidebar" onClick={() => core.ui({ sidebar: false })} /></>}
      <main className={core.lengthOf(s) ? 'main' : 'main fresh'}>
        <Header s={s} />
        {ui.locked && <p className="locked" role="alert" data-testid="locked">{core.desktop ? 'This window cannot use files and commands. Close Planaria and open it again.' : <>This browser cannot use files and commands yet. Run <code>planaria</code> in your terminal once, and it opens the app with access.</>}</p>}
        {s.asleep ? <p className="opening" role="status">Opening…</p> : <>{s.items.length ? <Transcript key={s.id} s={s} /> : <Welcome s={s} />}<Composer s={s} /></>}
      </main>
      {ui.pane && <SidePane s={s} />}
      <Dialogs />
      <div className="toasts" role="status" aria-live="polite">{ui.toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`} data-testid="toast">{t.text}</div>)}</div>
    </div>
  );
}

const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`);
const dollars = (n) => (n === 0 ? '$0' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

function Header({ s }) {
  const { ui } = core.state;
  const [open, setOpen] = useState(false);
  const total = core.totals(s);
  const use = core.contextUse(s);
  return (
    <header className="header">
      {!ui.sidebar && <button className="icon-button" onClick={() => core.ui({ sidebar: true })} aria-label="Show sidebar" title="Show sidebar (⌘B)" data-testid="show-sidebar"><Icon name="sidebar" /></button>}
      <h1 className="title" data-testid="session-title" title={s.title}>{s.items.length ? s.title : ''}</h1>
      {total.tokens > 0 && (
        <div className="totals-wrap">
          <button className="totals" data-testid="totals" aria-expanded={open} onClick={() => setOpen(!open)}><span data-testid="total-tokens">{short(total.tokens)} tokens</span><span data-testid="total-cost">{dollars(total.cost)}{total.unpriced ? '+' : ''}</span></button>
          {open && <div className="menu totals-menu" data-testid="totals-menu"><table><thead><tr><th>Model</th><th>Calls</th><th>In</th><th>Out</th><th>Speed</th><th>Cost</th></tr></thead><tbody>{total.models.map((m, i) => <tr key={i}><td>{m.name}<span className="quiet">{m.on}</span></td><td>{m.calls}</td><td>{short(m.in)}</td><td>{short(m.out)}</td><td>{m.ms ? `${((m.tokens / m.ms) * 1000).toFixed(0)}/s` : ''}</td><td>{dollars(m.cost)}</td></tr>)}</tbody></table>{total.unpriced && <p className="quiet">A + means a service did not give a price.</p>}</div>}
        </div>
      )}
      <button className="icon-button" onClick={() => (ui.pane ? core.ui({ pane: false }) : core.openPane(ui.tab))} aria-label={ui.pane ? 'Close side pane' : 'Open side pane'} aria-pressed={ui.pane} data-testid="toggle-pane"><Icon name="pane" /></button>
      {use && <button className="strip" onClick={() => { core.openPane('context'); core.measureContext(s); }} aria-label="What is in the window" title={`Window ${Math.round(use.full * 100)}% full`}><ContextBar use={use} /></button>}
    </header>
  );
}

function Welcome({ s }) {
  const ready = core.state.providers.some((p) => core.hasKey(p));
  return (
    <div className="welcome" data-testid="welcome">
      <Mark size={34} />
      <h2>{s.folder ? `What should happen in ${s.folder.split('/').pop()}?` : 'What are we building?'}</h2>
      {!ready && <div className="notice" data-testid="no-key-notice"><p>To start, add a machine of your own or a key for a model service.</p><div className="buttons"><button className="button primary" data-testid="notice-open-settings" onClick={() => core.openDialog('settings')}>Open settings</button><button className="button" onClick={() => core.openDialog('machine')}>Add a machine</button></div></div>}
    </div>
  );
}
