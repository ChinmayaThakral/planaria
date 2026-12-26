'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import * as core from '../lib/core.js';
import Composer from '../components/Composer.js';
import { ContextBar } from '../components/ContextBar.js';
import Dialogs from '../components/Dialogs.js';
import { OpenRouter } from '../components/ModelPicker.js';
import Guard from '../components/Guard.js';
import { Icon, Mark } from '../components/icons.js';
import SidePane from '../components/SidePane.js';
import Sidebar, { OpenFile } from '../components/Sidebar.js';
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

// A file can be dropped anywhere. Without this, the browser would open it in place of the app.
const over = (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
const drop = (e) => { if (e.defaultPrevented || !e.dataTransfer?.files.length) return; e.preventDefault(); core.takeFiles([...e.dataTransfer.files]); };

// The keyboard of an iPhone lies over the page and pushes it up, header and all. So the app takes the room that is left. On a
// phone that lies on its side that is too little, and there the field you type in moves into sight.
let left = 0; // the room above a keyboard, 0 without one
const fitIn = () => {
  const { height, scale } = window.visualViewport;
  const root = document.documentElement;
  const now = scale < 1.05 && root.clientHeight - height > 100 ? height : 0; // when somebody zooms in, it stays as it is
  const fits = now > 240;
  root.style.setProperty('--high', fits ? `${now}px` : ''); // nothing takes it away
  root.classList.toggle('covered', fits);
  if (fits) window.scrollTo(0, 0);
  if (now && now !== left) document.activeElement?.scrollIntoView({ block: fits ? 'nearest' : 'end' });
  left = now;
};

export default function Planaria() {
  useSyncExternalStore(core.subscribe, core.getVersion, () => 0);
  const [failed, setFailed] = useState(null);
  const [framed, setFramed] = useState(false);
  useEffect(() => {
    if (core.WEB && window.top !== window) { setFramed(true); return undefined; } // another site could lay something over it
    core.init().catch((error) => setFailed({ error }));
    const heard = [['keydown', keys], ['mousedown', away], ['dragover', over], ['drop', drop]];
    for (const [what, how] of heard) addEventListener(what, how);
    for (const what of ['resize', 'scroll']) window.visualViewport?.addEventListener(what, fitIn);
    return () => { for (const [what, how] of heard) removeEventListener(what, how); for (const what of ['resize', 'scroll']) window.visualViewport?.removeEventListener(what, fitIn); };
  }, []);
  if (failed) throw failed.error; // app/error.js says so, instead of an empty page
  if (framed) return <p className="opening"><a href={window.location.pathname} target="_blank" rel="noreferrer">Open Planaria in a tab of its own</a></p>;
  const { state } = core;
  if (!state.loaded) return <p className="opening late" role="status">Opening…</p>;
  const s = core.current();
  const { ui } = state;
  return (
    <div className={`app${ui.sidebar ? ' with-sidebar' : ''}${ui.pane ? ' with-pane' : ''}`} style={{ '--pane': `${state.settings.paneWidth}px` }} data-testid="app">
      {ui.sidebar && <><Sidebar /><button className="scrim" aria-label="Close sidebar" onClick={() => core.ui({ sidebar: false })} /></>}
      <main className={core.lengthOf(s) ? 'main' : 'main fresh'}>
        <Guard again={s.id} instead={() => null}><Header s={s} /></Guard>
        {ui.locked && <p className="locked" role="alert" data-testid="locked">{core.desktop ? 'This window cannot use files and commands. Close Planaria and open it again.' : <>This browser cannot use files and commands yet. Run <code>planaria</code> in your terminal once, and it opens the app with access.</>}</p>}
        {s.asleep ? <p className="opening" role="status">Opening…</p> : <Guard key={s.id} instead={() => <Unshown />}>{s.items.length ? <Transcript s={s} /> : <Welcome s={s} />}<Composer s={s} /></Guard>}
      </main>
      {ui.pane && <Guard again={`${s.id} ${ui.tab}`} instead={() => <aside className="pane"><p className="empty">This cannot be shown right now.</p><button className="button small" onClick={() => core.ui({ pane: false })}>Close</button></aside>}><SidePane s={s} /></Guard>}
      <Guard again={ui.dialog} instead={() => <p className="toast error" role="alert">This cannot be shown right now. <button className="button small" onClick={core.closeDialog}>Close</button></p>}><Dialogs /></Guard>
      <div className="toasts" role="status" aria-live="polite">{ui.toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`} data-testid="toast">{t.text}</div>)}</div>
    </div>
  );
}

const Unshown = () => (
  <div className="unshown-all" role="alert" data-testid="unshown-all">
    <p>This conversation cannot be shown right now. It is saved, and nothing in it was changed. Reload the page to try again, or go on in another session.</p>
    <button className="button" onClick={() => window.location.reload()}>Reload</button>
  </div>
);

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
      {use && <button className="strip" onClick={() => { core.openPane('context'); core.measureContext(s); }} tabIndex={-1} aria-hidden="true" title={`Window ${Math.round(use.full * 100)}% full`}><ContextBar use={use} /></button>}
    </header>
  );
}

// The first start. What can do the work is often on this computer already, and then it is one click.
function Start() {
  const { near, agents, account } = core.state;
  useEffect(() => { if (core.WEB) return undefined; core.lookNearby(); addEventListener('focus', core.lookNearby); return () => removeEventListener('focus', core.lookNearby); }, []); // you may come back from installing something
  const found = [
    ...near.map((m) => ({ id: m.kind, name: core.KINDS[m.kind].label, about: 'Runs here, so nothing leaves this computer', use: () => core.startWithServer(m) })),
    ...(agents.known || []).filter((a) => a.found).map((a) => ({ id: a.id, name: a.name, about: `Uses ${a.plan || 'what you set up there'}${a.needs ? ', and downloads its connector once' : ''}`, needs: a.needs, use: () => core.startWithAgent(a) })),
  ];
  return (
    <div className="notice" data-testid="no-key-notice">
      <p>{found.length ? 'Choose what does the work first. You can change it at any moment, also in the middle of a conversation.' : core.WEB ? 'To start, connect a service for models, or a machine of your own.' : 'To start, connect a plan you have, a key for a model service, or a machine of your own.'}</p>
      {found.map((f) => <div key={f.id} className="machine" data-testid="near" data-kind={f.id}><span className="machine-name">{f.name}<span className="quiet" title={f.needs && `Open source, from npm: ${f.needs}`}>{f.about}</span></span><button className="button small" disabled={Boolean(agents.busy)} onClick={f.use} aria-label={`Use it: ${f.name}`} data-testid="near-use">{agents.busy === f.id ? (f.needs ? 'Setting up…' : 'Starting…') : 'Use it'}</button></div>)}
      {agents.error && !agents.busy && <p className="bad" data-testid="near-error">{agents.error}</p>}
      <div className="buttons">{core.WEB && <OpenRouter className="button primary" />}<button className={found.length || core.WEB ? 'button' : 'button primary'} data-testid="notice-open-settings" onClick={() => core.openDialog('settings')}>Open settings</button>{!core.WEB && <button className="button" data-testid="notice-chatgpt" onClick={() => core.signInChatgpt()}>{account.pending ? 'Waiting for you in the other tab. Open it again' : 'Sign in with ChatGPT'}</button>}<button className="button" onClick={() => core.openDialog('machine')}>Add a machine</button></div>
      {core.WEB && <p>Or go on with a conversation from your computer: save it there as a file, from its menu in the sidebar, and open that here. <OpenFile className="linkish" id="start-open-file">Open a file</OpenFile></p>}
      {core.WEB && <p className="quiet">This is the light version. It runs in your browser, and your files and conversations stay there. For your own folders, commands and plans, get <a className="linkish" href={core.GET_APP} target="_blank" rel="noreferrer">the app</a>.</p>}
    </div>
  );
}

function Welcome({ s }) {
  const ready = core.state.providers.some((p) => core.hasKey(p));
  return (
    <div className="welcome" data-testid="welcome">
      <Mark size={34} />
      <h2>{s.folder ? `What should happen in ${s.folder.split('/').pop()}?` : 'What are we building?'}</h2>
      {!ready && <Start />}
    </div>
  );
}
