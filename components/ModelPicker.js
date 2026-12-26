'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as core from '../lib/core.js';
import { Icon } from './icons.js';

const money = (perToken) => { const n = perToken * 1e6; return n === 0 ? 'free' : `$${n < 0.1 ? n.toFixed(3) : n < 10 ? n.toFixed(2) : n.toFixed(0)}`; };
const size = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : `${Math.round(n / 1000)}k`);

// One click instead of a key to copy.
export const OpenRouter = ({ className = 'button' }) => <button type="button" className={className} data-testid="openrouter-signin" onClick={core.signInOpenrouter}>{core.state.joining ? 'Waiting for you in the other tab. Open it again' : 'Sign in with OpenRouter'}</button>;

const place = (el) => {
  const { bottom, height, right } = el.getBoundingClientRect();
  if (height > bottom - 10) el.style.maxHeight = `${Math.max(140, bottom - 10)}px`;
  if (right > window.innerWidth - 8) el.style.left = `${el.offsetLeft - (right - window.innerWidth + 8)}px`;
};

// A menu stays inside the window, also when the window gets smaller.
export function useInside(box) {
  useLayoutEffect(() => place(box.current));
  useEffect(() => {
    const again = () => { Object.assign(box.current.style, { left: '', maxHeight: '' }); place(box.current); };
    const views = [window, window.visualViewport].filter(Boolean); // the keyboard of a phone only changes the second one
    for (const view of views) view.addEventListener('resize', again);
    return () => { for (const view of views) view.removeEventListener('resize', again); };
  }, [box]);
}

// A menu by keyboard: the focus goes into it, the arrow keys move it, and when the menu closes it goes back to the button
// that opened it. Else the keyboard would start at the top of the page again.
export function useMenuKeys(box) {
  useLayoutEffect(() => {
    const el = box.current;
    const focus = (x) => x?.focus({ preventScroll: true });
    if (el.getAttribute('role') === 'menu') focus(el.querySelector('[aria-checked="true"]') || el.querySelector('button'));
    const keys = (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step || ['number', 'range', 'select-one', 'textarea'].includes(e.target.type)) return; // the arrows mean something else there
      e.preventDefault();
      const all = [...el.querySelectorAll('button:not(:disabled), input')];
      all.at((all.indexOf(document.activeElement) + step) % all.length)?.focus();
    };
    el.addEventListener('keydown', keys);
    return () => { el.removeEventListener('keydown', keys); if (el.contains(document.activeElement)) focus(el.parentElement?.querySelector('[aria-expanded]')); };
  }, [box]);
}

// A menu that opens upwards.
export function Above({ className = '', ...rest }) {
  const box = useRef(null);
  useInside(box);
  useMenuKeys(box);
  return <div ref={box} className={`menu above ${className}`} {...rest} />;
}

export default function ModelPicker({ s }) {
  const open = core.state.ui.menu === 'model';
  return (
    <div className="pill-wrap">
      <button className={`pill${s.model ? '' : ' wanted'}`} data-testid="pill-model" aria-haspopup="dialog" aria-expanded={open} onClick={() => core.toggleMenu('model')} title={s.model ? `${s.model.id} on ${core.provider(s.model.provider)?.name || 'a removed machine'}` : undefined}><Icon name="chip" size={14} /><span className="pill-text">{core.modelLabel(s.model)}</span></button>
      {open && <Above className="models" data-testid="menu-model"><ModelList chosen={s.model} onPick={(m) => core.pickModel(m, s)} /></Above>}
    </div>
  );
}

// The models that work on parts of a job for the main one, all of them with this whole conversation.
export function TeamPicker({ s }) {
  const open = core.state.ui.menu === 'team';
  const n = s.team.length;
  return (
    <div className="pill-wrap">
      <button className="pill" data-testid="pill-team" aria-haspopup="dialog" aria-expanded={open} onClick={() => core.toggleMenu('team')} title={n ? s.team.map(core.modelLabel).join(', ') : 'Let several models work at the same time'}><Icon name="team" size={14} /><span className="pill-text">{n ? `Team of ${n}` : 'Team'}</span></button>
      {open && <Above className="models" data-testid="menu-team">
        <p className="menu-note team-note">Tick up to {core.MOST_MEMBERS} models. Your main model can hand out parts to them, and /team asks all of them at once. Each one gets this whole conversation, so each one costs as much to read it as a message to that model.</p>
        <ModelList many={s.team} agents onPick={(m) => core.flipMember(s, m)} />
      </Above>}
    </div>
  );
}

// The list on its own, also used to choose a planner and for the bench. `agents` shows coding agents in a list to tick.
export function ModelList({ chosen, onPick, many = null, agents = false }) {
  const { state } = core;
  const [find, setFind] = useState('');
  useEffect(() => { core.loadAllModels(); }, []);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (m, p) => { const t = `${m.name} ${m.id} ${p.name}`.toLowerCase(); return words.every((w) => t.includes(w)); };
  const recent = words.length || many ? [] : state.settings.recent.map((m) => ({ m, info: core.findModel(m), p: core.provider(m.provider) })).filter((x) => x.info && x.p);
  const is = (p, m) => (many ? many.some((x) => x.provider === p.id && x.id === m.id) : chosen?.provider === p.id && chosen?.id === m.id);
  const row = (p, m, from) => (
    <button key={`${from}${p.id}${m.id}`} className={`model${is(p, m) ? ' on' : ''}`} data-testid="model-option" data-model={m.id} role={many ? 'checkbox' : undefined} aria-checked={many ? is(p, m) : undefined} onClick={() => onPick({ provider: p.id, id: m.id })}>
      {many && <span className="model-tick">{is(p, m) && <Icon name="check" size={12} />}</span>}
      <span className="model-name">{m.name}{from === 'r' && <span className="quiet"> on {p.name}</span>}</span>
      <span className="model-facts">{m.tools === false && <span>text tools</span>}{m.vision && <span>sees images</span>}{m.facts && <span>{m.facts}</span>}{m.context && <span>{size(m.context)}</span>}{m.priceIn !== null && m.priceIn !== undefined && <span>{m.priceIn === 0 && !m.priceOut ? 'free' : `${money(m.priceIn)} in, ${money(m.priceOut || 0)} out`}</span>}</span>
    </button>
  );
  return (
    <>
      <label className="model-search"><Icon name="search" size={14} /><input autoFocus={!core.isTouch()} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search models" data-testid="model-search" aria-label="Search models" /><button className="icon-button" title="Check all machines again" aria-label="Refresh" data-testid="model-refresh" onClick={() => core.loadAllModels(true)}><Icon name="refresh" size={14} /></button></label>
      <div className="model-list">
        {recent.length > 0 && <div className="model-group"><p className="model-head">Recent</p>{recent.map(({ m, info, p }) => row(p, { ...info, id: m.id }, 'r'))}</div>}
        {state.providers.filter((p) => !(many && !agents && p.kind === 'agent')).sort((a, b) => Boolean(a.builtin) - Boolean(b.builtin)).map((p) => {
          const got = state.models[p.id];
          if (!core.hasKey(p)) return words.length ? null : <div key={p.id} className="model-group" data-testid={`no-key-${p.id}`}><p className="model-head">{p.name}</p><div className="notice small">{p.kind === 'chatgpt' ? 'Not signed in. ' : 'No key yet. '}{p.id === 'openrouter' && <><OpenRouter className="linkish" /> or </>}<button className="linkish" data-testid="notice-settings" onClick={() => core.openDialog('settings')}>{p.id === 'openrouter' ? 'open settings' : 'Open settings'}</button></div></div>;
          const all = (got?.models || []).filter((m) => fits(m, p));
          if (words.length && !all.length) return null;
          return (
            <div key={p.id} className="model-group">
              <p className="model-head">{p.name}{p.kind === 'agent' && <span className="quiet">{p.plan || 'on this computer'}</span>}{got?.loading ? <span className="quiet">checking</span> : got?.error ? <span className="bad">not reachable</span> : got?.ms !== undefined ? <span className="quiet">{got.ms} ms</span> : null}</p>
              {got?.error && !got.loading && <p className="model-error">{got.error}</p>}
              {all.slice(0, 80).map((m) => row(p, m, 'l'))}
              {all.length > 80 && <p className="model-more">{all.length - 80} more. Type to narrow it down.</p>}
              {p.kind === 'ollama' && !words.length && !many && got?.models && !got.error && <button className="linkish get" data-testid="get-model" onClick={() => core.openDialog('get-model', { machine: p.id })}>Get a model, with DeepSeek without refusals first</button>}
            </div>
          );
        })}
        {!words.length && !many && <button className="linkish add-machine" data-testid="add-machine" onClick={() => core.openDialog('machine')}>Add one of your machines</button>}
      </div>
    </>
  );
}
