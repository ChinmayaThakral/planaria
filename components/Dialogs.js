'use client';
import { useEffect, useRef, useState } from 'react';
import * as core from '../lib/core.js';
import { Icon, Mark } from './icons.js';
import Bench from './Bench.js';
import { OpenRouter } from './ModelPicker.js';

export default function Dialogs() {
  const d = core.state.ui.dialog;
  if (!d) return null;
  const s = d.id && core.state.sessions.find((x) => x.id === d.id);
  if (d.type === 'settings') return <Settings />;
  if (d.type === 'machine') return <Machine id={d.machine} />;
  if (d.type === 'get-model' && core.provider(d.machine)) return <GetModel p={core.provider(d.machine)} />;
  if (d.type === 'folder') return <Folder s={s || core.current()} />;
  if (d.type === 'claude') return <Claude folder={d.folder} />;
  if (d.type === 'bench') return <Dialog title="Bench" wide><Bench /></Dialog>;
  if (d.type === 'help') return <Help />;
  if (d.type === 'confirm-delete' && s) return <Confirm title="Delete this session?" text={`"${s.title}" and its private files are removed for good. Files in a project folder stay where they are.`} yes="Delete" danger onYes={() => core.removeSession(s.id)} />;
  if (d.type === 'confirm-clear' && s) return <Confirm title="Start this conversation over?" text="The messages are removed. Files stay as they are." yes="Clear" onYes={() => core.clearSession(s)} />;
  if (d.type === 'confirm-rewind' && s) {
    const plan = core.rewindPlan(s, d.item);
    if (!plan) return null;
    if (core.rt(s.id).working) return <Confirm title="Still working" text="Stop the current work first, then go back." yes="Stop it" onYes={() => core.stop(s.id)} />;
    const files = plan.files.length ? ` ${plan.files.length === 1 ? 'One file goes' : `${plan.files.length} files go`} back to how ${plan.files.length === 1 ? 'it was' : 'they were'} then: ${plan.files.slice(0, 12).join(', ')}${plan.files.length > 12 ? ' and more' : ''}.` : ' No files were changed since.';
    const away = core.isAway(s) && plan.files.length ? ' The files in the folder stay as they are, because the folder cannot be reached from here.' : '';
    const commands = !away && plan.commands ? ` What ${plan.commands === 1 ? 'a command' : `${plan.commands} commands`} did in the meantime cannot be taken back.` : '';
    return <Confirm title="Go back to before this message?" text={`The message returns to the box, and everything after it is removed from the conversation.${away || files}${commands}`} yes="Go back" onYes={() => core.rewind(s, d.item)} />;
  }
  if (d.type === 'confirm-revert' && s) return <Confirm title={`Put ${d.path} back?`} text={d.status === 'new' ? 'This file did not exist before this session, so it is deleted.' : 'The file returns to how it was before this session changed it.'} yes="Put back" onYes={() => core.revert(s, d.path)} />;
  if (d.type === 'confirm-bypass' && s) return <Confirm title="Turn off all approvals?" text={(s.folder ? `In Bypass, the model can change files in ${s.folder} and run any command on this computer without asking. A web page or file that tricks the model can do the same. Use it only for work you could afford to lose.` : 'In Bypass, nothing asks first. This private workspace has no shell, so the risk is limited to its own files and the web.') + (core.lacksRefusals(core.provider(s.model?.provider), s.model?.id) ? ' The refusals of this model were taken out, so it has nothing left to say no with either.' : '')} yes="Use Bypass" danger onYes={() => core.setMode(s, 'bypass')} />;
  if (d.type === 'take-in') {
    const { head, items } = d.got;
    return (
      <Dialog title="Work in its folder again?">
        <p>{typeof head.title === 'string' ? `"${head.title}"` : 'This conversation'} has {items.length.toLocaleString('en-US')} messages and steps, and it was in a folder that is on this computer too:</p>
        <p className="mono">{d.root}</p>
        <p className="quiet">Say yes only if the file is from you or from somebody you trust. The models take everything in it for their own work. Changes and commands ask first.</p>
        <div className="buttons end"><button className="button" data-testid="take-in-without" onClick={() => { core.closeDialog(); core.takeIn(d.got, null); }}>Open it without the folder</button><button className="button primary" data-testid="take-in-folder" onClick={() => { core.closeDialog(); core.takeIn(d.got, d.root); }}>Yes, in this folder</button></div>
      </Dialog>
    );
  }
  if (d.type === 'bring' && s?.folder) {
    const names = Object.keys(s.files);
    return <Confirm title={names.length === 1 ? 'Bring the file along?' : 'Bring the files along?'} text={`${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''} ${names.length === 1 ? 'is' : 'are'} in the private workspace of this conversation. Copy ${names.length === 1 ? 'it' : 'them'} into ${s.folder}? Files that are there already stay as they are.`} yes="Copy" no="Leave there" onYes={() => core.bringFiles(s)} />;
  }
  if (d.type === 'confirm-folder') return <Confirm title="Open this folder?" text={d.path} yes="Open" mono onYes={() => core.openInNew(d.path)} />;
  if (d.type === 'confirm-reset') return <Confirm title="Reset everything?" text={`All sessions, private files, settings, machines and keys in this ${core.HERE} are deleted. This cannot be undone.`} yes="Delete everything" danger onYes={() => core.resetEverything()} />;
  return null;
}

export function Dialog({ title, children, wide }) {
  const box = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    (box.current.querySelector('[autofocus], input:not([type=hidden]), button:not(.dialog-close)') || box.current.querySelector('.dialog-body')).focus();
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  const keepIn = (e) => {
    if (e.key !== 'Tab') return;
    const all = [...box.current.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')].filter((el) => !el.disabled && el.offsetParent);
    const edge = e.shiftKey ? all[0] : all.at(-1);
    if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0])?.focus(); }
  };
  return (
    <div className="backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) core.closeDialog(); }}>
      <div className={wide ? 'dialog wide' : 'dialog'} ref={box} role="dialog" aria-modal="true" aria-label={title} data-testid="dialog" onKeyDown={keepIn} tabIndex={-1}>
        <header><h2>{title}</h2><button className="icon-button dialog-close" onClick={core.closeDialog} aria-label="Close" data-testid="dialog-close"><Icon name="x" /></button></header>
        <div className="dialog-body" tabIndex={0}>{children}</div>
      </div>
    </div>
  );
}

function Confirm({ title, text, yes, no = 'Cancel', onYes, danger, mono }) {
  return <Dialog title={title}><p className={mono ? 'mono' : undefined}>{text}</p><div className="buttons end"><button className="button" onClick={core.closeDialog} data-testid="confirm-no">{no}</button><button className={danger ? 'button danger' : 'button primary'} data-testid="confirm-yes" onClick={() => { core.closeDialog(); onYes(); }}>{yes}</button></div></Dialog>;
}

const HOW = <a className="linkish" href="https://github.com/ChinmayaThakral/planaria/blob/main/docs/web.md#your-own-machines" target="_blank" rel="noreferrer">How to do that</a>;
const NOTES = {
  chatgpt: 'Uses your Plus or Pro plan, so there is nothing extra to pay. You sign in at OpenAI, and the sign-in is kept on this computer, outside the browser. In ChatGPT you can limit how much of the plan each app may use.',
  openrouter: `One key for hundreds of models, including Claude. Claude here is paid per use.${core.WEB ? '' : ' To use your Claude plan instead, connect Claude Code below.'}`,
  abliteration: 'DeepSeek V4.1 Flash and others with their refusals removed. Such models may also go along with orders hidden in files and web pages, so keep approvals on.',
  venice: 'Open models that are not logged, among them DeepSeek V4.1 Flash without refusals. Models marked "anonymized" there are passed on to their makers.',
};

function KeyField({ p }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const got = core.state.models[p.id];
  const save = (e) => { e.preventDefault(); if (!value.trim()) return; core.setKey(p.id, value); setValue(''); setEditing(false); core.loadModels(core.provider(p.id), true); };
  if (p.key && !editing) return <div className="key"><span className="mono" data-testid={`key-shown-${p.id}`}>{core.hidden(p.key)}</span><span className="quiet">{got?.loading ? 'checking' : got?.error ? '' : got?.models ? `${got.models.length} models` : ''}</span><span className="grow" /><button className="button small" onClick={() => setEditing(true)}>Replace</button><button className="button small" data-testid={`key-remove-${p.id}`} onClick={() => core.setKey(p.id, '')}>Remove</button>{got?.error && !got.loading && <p className="bad full">{got.error}</p>}</div>;
  return <form className="key" onSubmit={save} autoComplete="off">{p.id === 'openrouter' && <OpenRouter />}<input type="password" autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" value={value} onChange={(e) => setValue(e.target.value)} placeholder={p.id === 'openrouter' ? 'Or paste a key' : `${p.name} key`} aria-label={`${p.name} key`} data-testid={`key-input-${p.id}`} /><button className="button" data-testid={`key-save-${p.id}`} disabled={!value.trim()}>Save</button>{editing && <button type="button" className="button" onClick={() => { setEditing(false); setValue(''); }}>Cancel</button>}</form>;
}

// Your ChatGPT plan: no key, you sign in at OpenAI. The local server keeps the sign-in, this page never sees it.
function Plan() {
  const { account, models } = core.state;
  const got = models.chatgpt;
  if (account.signedIn) return <div className="key"><span data-testid="plan-email">Signed in as {account.email || 'you'}</span><span className="quiet">{got?.loading ? 'checking' : got?.models ? `${got.models.length} models` : ''}</span><span className="grow" /><button className="button small" data-testid="plan-signout" onClick={core.signOutChatgpt}>Sign out</button>{got?.error && !got.loading && <p className="bad full">{got.error}</p>}</div>;
  return (
    <div className="key">
      <button className="button" data-testid="plan-signin" onClick={() => core.signInChatgpt()}>{account.pending ? 'Waiting for you in the other tab. Open it again' : account.email ? `Sign in again as ${account.email}` : 'Sign in with ChatGPT'}</button>
      {account.email && !account.pending && <button className="button" data-testid="plan-other" onClick={() => core.signInChatgpt(true)}>Use another account</button>}
      {account.problem && !account.pending && <p className="bad full" data-testid="plan-problem">{account.problem}</p>}
    </div>
  );
}

// Coding agents that are installed on this computer, each with the sign-in you made in your terminal.
function Agents() {
  const { agents, providers } = core.state;
  const [command, setCommand] = useState('');
  const mine = providers.filter((p) => p.kind === 'agent');
  const known = agents.known || [];
  useEffect(() => { core.listAgents(); }, []);
  const connected = (a) => mine.some((p) => p.agent === a.id);
  const add = (e) => { e.preventDefault(); if (command.trim()) core.connectAgent('custom', { command: command.trim() }).then(() => { if (!core.state.agents.error) setCommand(''); }); };
  return (
    <section data-testid="agents"><h3>Coding agents on this computer</h3><p className="quiet">If you already pay for Claude, Grok, Copilot or another plan, their own programs can work here too, with nothing extra to pay. They are started just as they are, with the sign-in you made in your terminal, which this app never sees.</p>
      {mine.map((p) => <div key={p.id} className="machine" data-testid="agent" data-agent={p.agent}><span className="dot ok" /><span className="machine-name">{p.name}<span className="quiet">{p.command ? <span className="mono">{p.command}</span> : p.plan || 'Connected'}{p.models?.length > 1 ? `, ${p.models.length} models` : ''}</span></span><button className="button small" disabled={Boolean(agents.busy)} data-testid="agent-again" onClick={() => core.connectAgent(p.agent, p)}>{agents.busy === p.agent ? 'Starting…' : 'Check again'}</button><button className="button small" data-testid="agent-remove" onClick={() => core.removeMachine(p.id)}>Remove</button></div>)}
      {known.filter((a) => a.found && !connected(a)).map((a) => <div key={a.id} className="machine" data-testid="agent-found" data-agent={a.id}><span className="dot off" /><span className="machine-name">{a.name}<span className="quiet">{a.plan ? `Uses ${a.plan}` : 'Uses what you set up there'}</span>{a.needs && <span className="quiet">The first time, this downloads its open-source connector from npm: <span className="mono">{a.needs}</span></span>}</span><button className="button small" disabled={Boolean(agents.busy)} data-testid="agent-connect" onClick={() => core.connectAgent(a.id, a)}>{agents.busy === a.id ? (a.needs ? 'Setting up…' : 'Starting…') : 'Connect'}</button></div>)}
      {agents.error && !agents.busy && <p className="bad" data-testid="agent-error">{agents.error}</p>}
      {agents.known && <p className="quiet">{known.some((a) => !a.found) ? `Not found on this computer: ${known.filter((a) => !a.found).map((a) => a.name).join(', ')}. Install one, sign in there once, and it shows up here.` : 'All known agents were found.'}</p>}
      <form className="own-answer" onSubmit={add}><input className="mono" value={command} onChange={(e) => setCommand(e.target.value)} placeholder="Another agent's command, such as goose acp" aria-label="Command of another agent" data-testid="agent-command" spellCheck={false} autoCapitalize="off" /><button className="button" disabled={!command.trim() || Boolean(agents.busy)} data-testid="agent-add">{agents.busy === 'custom' ? 'Starting…' : 'Connect'}</button></form></section>
  );
}

function Settings() {
  const { state } = core;
  const set = state.settings;
  const machines = state.providers.filter((p) => !p.builtin && p.kind !== 'agent');
  useEffect(() => { core.loadAllModels(); core.loadAccount(); }, []);
  const Radio = ({ name, value, options, onPick }) => <div className="segmented" role="radiogroup" aria-label={name}>{options.map(([id, label]) => <button key={id} role="radio" aria-checked={value === id} data-testid={`${name}-${id}`} onClick={() => onPick(id)}>{label}</button>)}</div>;
  return (
    <Dialog title="Settings" wide>
      <section><h3>Your machines</h3><p className="quiet">Ollama, LM Studio or any OpenAI-compatible server on this computer, at home, or anywhere you can reach over Tailscale. Do not open these servers to the internet: most have no password.</p>
        {core.WEB && <p className="quiet">For a page like this one, a server has to accept requests from <code className="code">{location.origin}</code>. Chrome then reaches it in your whole network, Firefox only on this device, and Safari only at an address with https. {HOW}.</p>}
        {machines.map((p) => { const got = state.models[p.id]; return <div key={p.id} className="machine" data-testid="machine" data-id={p.id}><span className={got?.models && !got.error ? 'dot ok' : got?.loading ? 'dot' : 'dot off'} /><span className="machine-name">{p.name}<span className="quiet mono">{p.baseUrl.replace(/^https?:\/\//, '').replace(/\/v1$/, '')}</span>{got?.error && !got.loading && <span className="bad">{got.error}</span>}</span><span className="quiet">{got?.models && !got.error ? `${got.models.length} models, ${got.ms} ms` : ''}</span><button className="button small" data-testid="machine-edit" onClick={() => core.openDialog('machine', { machine: p.id })}>Edit</button>{p.kind === 'ollama' && <button className="button small" data-testid="machine-get" onClick={() => core.openDialog('get-model', { machine: p.id })}>Get a model</button>}<button className="button small" data-testid="machine-remove" onClick={() => core.removeMachine(p.id)}>Remove</button></div>; })}
        <button className="button" data-testid="machine-add" onClick={() => core.openDialog('machine')}><Icon name="plus" size={14} />Add a machine</button></section>
      <section><h3>Services</h3><p className="quiet">Keys stay in this {core.HERE}, on this {core.WEB ? 'device' : 'computer'}. They are sent only to the service they belong to.</p>
        {state.providers.filter((p) => p.builtin).map((p) => <div key={p.id} className="service"><h4>{p.name}</h4><p className="quiet">{NOTES[p.id]}</p>{p.kind === 'chatgpt' ? <Plan /> : <KeyField p={p} />}</div>)}
        <label className="toggle"><input type="checkbox" checked={set.privacy} onChange={(e) => core.setSetting('privacy', e.target.checked)} data-testid="privacy" /><span><span className="choice-name">Only use OpenRouter hosts that do not keep or train on my data</span><span className="choice-about">Some free models are only offered by hosts that do</span></span></label></section>
      {core.WEB
        ? <section data-testid="get-app-note"><h3>Folders, commands and plans</h3><p className="quiet">Those come with the app for Mac, Windows and Linux: your own folders, a terminal, and the plans you have with Claude, ChatGPT and others. A page cannot reach them.</p><a className="button" href={core.GET_APP} target="_blank" rel="noreferrer">Get the app</a></section>
        : <Agents />}
      <section><h3>Theme</h3><Radio name="theme" value={set.theme} options={[['light', 'Light'], ['dark', 'Dark'], ['system', core.WEB ? 'Match this device' : 'Match this computer']]} onPick={(v) => core.setSetting('theme', v)} /></section>
      <section><h3>New sessions start with</h3><Radio name="start-mode" value={set.mode} options={core.MODES.filter((m) => m.id !== 'bypass').map((m) => [m.id, m.name])} onPick={(v) => core.setSetting('mode', v)} /></section>
      <section><h3>When a conversation outgrows the model</h3><Radio name="overflow" value={set.overflow} options={[['keep', 'Keep it word for word'], ['summary', 'Summarise the older part']]} onPick={(v) => core.setSetting('overflow', v)} /><p className="quiet">{set.overflow === 'keep' ? 'Nothing is rewritten. What has no room waits in a log: the model reads what stood there and can look up every word of it. With a model that has more room everything is back.' : 'The model writes a summary of the older part and continues from that. What the summary leaves out can still be looked up.'}</p></section>
      <section><h3>Notifications</h3><label className="toggle"><input type="checkbox" checked={set.notify} onChange={(e) => core.setNotify(e.target.checked)} data-testid="notify" /><span><span className="choice-name">Tell me when a turn finishes or needs me</span><span className="choice-about">Only while this {core.desktop ? 'window' : 'tab'} is in the background</span></span></label></section>
      <section><h3>Conversations</h3><p className="quiet">They stay whole, however long they get. <Kept />{core.WEB && ' Only this browser has them. If you clear its data they are gone, so save the ones that matter as a file.'}</p>{!core.WEB && <label className="toggle"><input type="checkbox" checked={set.copies} onChange={(e) => core.setCopies(e.target.checked)} data-testid="copies" /><span><span className="choice-name">Keep a copy on this computer</span><span className="choice-about">In ~/.planaria/sessions, for your account only. If this browser forgets them, or you open the app in another one, they are all there. Switching this off deletes the copies</span></span></label>}</section>
      <section><h3>Reset</h3><p className="quiet">Deletes every session, setting and key stored in this {core.HERE}{core.WEB ? '' : ', and the copies on this computer'}.</p><button className="button danger" data-testid="reset" onClick={() => core.openDialog('confirm-reset')}>Reset everything</button></section>
      <p className="about"><Mark size={16} /><span>Planaria {core.VERSION}. <a className="linkish" href="https://github.com/ChinmayaThakral/planaria/releases" target="_blank" rel="noreferrer" data-testid="releases">Newer versions</a> are on GitHub, the app does not look for them by itself. An independent project, not made by or connected to Anthropic or any model provider.</span></p>
    </Dialog>
  );
}

// Conversations are kept whole, so it is good to see how much room they take.
const bytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(n < 1e10 ? 1 : 0)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
function Kept() {
  const [size, setSize] = useState(null);
  useEffect(() => { core.storeSize().then(setSize); }, []);
  return size && <span data-testid="kept">This {core.HERE} keeps {bytes(size.used)} now, and has room for {bytes(size.room)}.</span>;
}

// Models to download on one of your machines, those without refusals first.
function GetModel({ p }) {
  const [name, setName] = useState('');
  const memory = core.memoryOf(p);
  useEffect(() => { core.findMemory(p); core.loadModels(p, true); }, [p]);
  const listed = new Set(core.SHELF.flatMap((g) => g.models.map((m) => m.name)));
  const typed = core.pullsOf(p).filter((x) => !listed.has(x.name));
  const word = { fits: 'fits', tight: 'only just fits', big: 'too large for this machine' };
  return (
    <Dialog title={`Get a model for ${p.name}`} wide>
      <label className="memory"><span>Memory of that machine</span><select value={memory} onChange={(e) => core.setMemory(p, Number(e.target.value))} data-testid="memory"><option value={0}>I will look myself</option>{core.MEMORY.map((n) => <option key={n} value={n}>{n} GB</option>)}</select></label>
      {core.SHELF.map((g) => (
        <section key={g.id} data-testid={`shelf-${g.id}`}><h3>{g.name}</h3><p className="quiet">{g.about}</p>
          {g.models.map((m) => <Getting key={m.name} p={p} name={m.name} label={m.label} about={[[`${m.gb} GB`, word[core.fitsIn(m, memory)]].filter(Boolean).join(', '), m.about].filter(Boolean).join('. ')} faint={core.fitsIn(m, memory) === 'big'} />)}
        </section>
      ))}
      <section><h3>Any other</h3><p className="quiet">A name from ollama.com, or hf.co/ and the name of a GGUF model on Hugging Face.</p>
        {typed.map((x) => <Getting key={x.name} p={p} name={x.name} label={x.name} about="" />)}
        <form className="own-answer" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { core.getModel(p, name); setName(''); } }}><input className="mono" value={name} onChange={(e) => setName(e.target.value)} placeholder="huihui_ai/deepseek-r1-abliterated:14b" aria-label="Name of a model" data-testid="get-name" spellCheck={false} autoCapitalize="off" /><button className="button" disabled={!name.trim()} data-testid="get-typed">Get</button></form></section>
      <p className="quiet">They are downloaded by Ollama on {p.name}, not through this app. If you close this page, the download stops and goes on from there the next time.</p>
    </Dialog>
  );
}
function Getting({ p, name, label, about, faint }) {
  const x = core.pullOf(p, name);
  const have = core.hasModel(p, name);
  const part = x?.total ? x.done / x.total : 0;
  return (
    <div className={faint ? 'machine faint' : 'machine'} data-testid="shelf-model" data-model={name}>
      <span className="machine-name">{label}{about && <span className="quiet">{about}</span>}
        {x?.busy && <span className="pulling" data-testid="pulling"><progress value={part} max={1} aria-label={`${label} downloaded`} /><span className="quiet">{x.total ? `${bytes(x.done)} of ${bytes(x.total)}` : 'Starting…'}</span></span>}
        {x?.error && <span className="bad" data-testid="pull-error">{x.error}</span>}</span>
      {have ? <button className="button small" data-testid="shelf-use" onClick={() => { core.pickModel({ provider: p.id, id: have.id }); core.closeDialog(); }}>Use it</button>
        : x?.busy ? <button className="button small" data-testid="pull-stop" onClick={() => core.stopPull(p, name)}>Stop</button>
          : <button className="button small" data-testid="shelf-get" onClick={() => core.getModel(p, name)}>Get</button>}
    </div>
  );
}

function Machine({ id }) {
  const old = id && core.provider(id);
  const [kind, setKind] = useState(old?.kind || 'ollama');
  const [name, setName] = useState(old?.name || '');
  const [address, setAddress] = useState(old ? old.baseUrl : '');
  const [key, setKey] = useState('');
  const [size, setSize] = useState(old?.window || '');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(null);
  const got = saved && core.state.models[saved.id];
  const save = (e) => { e.preventDefault(); const res = core.saveMachine({ id: saved?.id || id, name, kind, address, key: key ? key : (old || saved) ? null : '', window: size }); setError(res.error || ''); if (res.provider) { setSaved(res.provider); setAddress(res.provider.baseUrl); } };
  return (
    <Dialog title={old ? `Edit ${old.name}` : 'Add a machine'}>
      <form onSubmit={save} className="form">
        <div className="segmented" role="radiogroup" aria-label="Server">{Object.entries(core.KINDS).filter(([k]) => !(core.WEB && k === 'quotio')).map(([k, v]) => <button type="button" key={k} role="radio" aria-checked={kind === k} data-testid={`kind-${k}`} onClick={() => setKind(k)}>{v.label}</button>)}</div>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Mac mini, home PC…" data-testid="machine-name" /></label>
        <label>Address<input className="mono" value={address} onChange={(e) => setAddress(e.target.value)} placeholder={core.KINDS[kind].hint} data-testid="machine-address" spellCheck={false} autoCapitalize="off" /></label>
        <label>Key, if it needs one<input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={old?.key ? `Saved: ${core.hidden(old.key)}` : 'Usually empty for your own machines'} data-testid="machine-key" /></label>
        <label>Window in tokens<input inputMode="numeric" value={size} onChange={(e) => setSize(e.target.value.replace(/\D/g, ''))} placeholder={kind === 'ollama' ? '32768. More needs more memory on that machine' : 'Taken from the server when it says'} data-testid="machine-window" /></label>
        {kind === 'ollama' && !core.WEB && <p className="hint">On another machine, start Ollama with <code className="code">OLLAMA_HOST=0.0.0.0</code> and connect over Tailscale or your home network.</p>}
        {kind === 'ollama' && core.WEB && <p className="hint" data-testid="machine-hint">Ollama has to let this page in. Start it with <code className="code">OLLAMA_ORIGINS={location.origin}</code>, and on another machine with <code className="code">OLLAMA_HOST=0.0.0.0</code> as well. {HOW}.</p>}
        {kind === 'quotio' && <p className="hint" data-testid="quotio-note">Quotio turns subscriptions into a local address. Copy the key from its settings. Connect only accounts whose provider allows this, such as ChatGPT. Google suspends accounts for it, and Anthropic does not permit it for Claude plans. ChatGPT also works without Quotio: sign in under Services.</p>}
        {error && <p className="bad" data-testid="machine-error">{error}</p>}
        {saved && <p className={got?.error ? 'bad' : 'good'} data-testid="machine-result">{!got || got.loading ? (core.WEB ? 'Connecting. If the browser asks whether this page may do that, say yes.' : 'Connecting…') : got.error || `Connected in ${got.ms} ms. ${got.models.length} ${got.models.length === 1 ? 'model' : 'models'} found.`}</p>}
        <div className="buttons end">{saved && got?.models && !got.error ? <button type="button" className="button primary" data-testid="machine-done" onClick={() => core.ui({ dialog: null, menu: 'model' })}>Pick a model</button> : <button className="button primary" data-testid="machine-save">Save and connect</button>}</div>
      </form>
    </Dialog>
  );
}

function Folder({ s }) {
  const [at, setAt] = useState(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [making, setMaking] = useState(null);
  const [going, setGoing] = useState(false); // until it is there, a new folder would land in the wrong place
  const last = useRef(0); // a slow answer must not replace a newer one, or what was typed meanwhile
  const go = async (path, was = path) => {
    const n = ++last.current;
    setGoing(true);
    setMaking(null);
    try { const got = await core.local('browse', { path }); if (n !== last.current) return; setAt(got); setTyped((now) => (now === was ? got.path : now)); setError(''); } catch (e) { if (n === last.current) setError(e.message); }
    if (n === last.current) setGoing(false);
  };
  useEffect(() => { go(s.folder || core.state.settings.folders[0]?.replace(/\/[^/]+$/, '') || '', ''); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const target = typed.trim() || at?.path; // what is in the box counts, also when Go was not pressed
  const open = async () => { try { await core.openFolder(s, target); } catch (e) { setError(e.message); } }; // closes this, or asks what comes along
  const make = async (e) => { e.preventDefault(); try { const got = await core.local('mkdir', { path: at.path, name: making }); go(got.path, typed); } catch (err) { setError(err.message); } };
  return (
    <Dialog title="Open a project folder">
      <form className="own-answer" onSubmit={(e) => { e.preventDefault(); go(typed); }}><button type="button" className="button" onClick={() => at?.parent && go(at.parent, typed)} disabled={!at?.parent} data-testid="folder-up">Up</button><input className="mono" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Folder path" data-testid="folder-path" spellCheck={false} /><button className="button" data-testid="folder-go">Go</button></form>
      <div className="folders" data-testid="folder-list">{at?.folders.map((f) => <button key={f} onClick={() => go(`${at.path.replace(/\/$/, '')}/${f}`, typed)} data-testid="folder-item"><Icon name="folder" size={14} />{f}</button>)}{at && !at.folders.length && <p className="empty">No folders in here.</p>}</div>
      {error && <p className="bad" data-testid="folder-error">{error}</p>}
      {at?.why && <p className="hint" data-testid="folder-why">{at.why}</p>}
      {making !== null && <form className="own-answer" onSubmit={make}><input autoFocus value={making} onChange={(e) => setMaking(e.target.value)} placeholder="Name of the new folder" data-testid="folder-new-name" /><button className="button" data-testid="folder-create">Create</button></form>}
      <div className="buttons end">{making === null && <button className="button" onClick={() => setMaking('')} disabled={going || !at} data-testid="folder-new">New folder</button>}<span className="grow" /><button className="button" onClick={core.closeDialog}>Cancel</button><button className="button primary" disabled={!target || (target === at?.path && Boolean(at.why))} onClick={open} data-testid="folder-open">Open this folder</button></div>
      <p className="quiet">The model can read and change files in this folder, and run commands you approve. What it reads is sent to the model you picked.</p>
    </Dialog>
  );
}

function Claude({ folder }) {
  // Claude Code's sessions are read from its files. Every other agent shows its own through the protocol.
  const sources = [{ id: '', name: 'Claude Code' }, ...core.state.providers.filter((p) => p.kind === 'agent' && p.agent !== 'claude')];
  const [from, setFrom] = useState(sources[0]);
  const [list, setList] = useState(null);
  const [asks, setAsks] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const look = async (source) => {
    setFrom(source); setList(null); setAsks(null); setError('');
    try { const got = source.id ? await core.listFrom(source, folder) : await core.listClaude(folder); if (got.ask) setAsks(got); else setList(got.sessions); } catch (e) { setError(e.message); }
  };
  useEffect(() => { look(sources[0]); }, [folder]); // eslint-disable-line react-hooks/exhaustive-deps
  const bring = async (x) => { setBusy(x.id); try { await (from.id ? core.importFrom(from, folder, x) : core.importClaude(folder, x)); } catch (e) { setError(e.message); setBusy(''); } };
  return (
    <Dialog title="Continue a session from another agent">
      {sources.length > 1 && <div className="segmented" role="radiogroup" aria-label="Agent">{sources.map((x) => <button key={x.id} role="radio" aria-checked={from.id === x.id} disabled={Boolean(busy)} data-testid={`from-${x.agent || 'claude'}`} onClick={() => look(x)}>{x.name}</button>)}</div>}
      <p className="quiet">These are the {from.name} sessions saved on this computer for {folder.split('/').pop()}. The whole conversation is copied here, and the original stays as it is. Your next message sends it to the model you pick.{sources.length === 1 ? ' Connect other agents in Settings to see theirs too.' : ''}</p>
      {error && <p className="bad" data-testid="claude-error">{error}</p>}
      {asks && <div className="notice small" data-testid="claude-trust"><p>To show its sessions, {from.name} has to be started in this folder. The project brings settings for agents, and those can start programs: {asks.files.map((f) => f.path).join(', ')}.</p><button className="button small" onClick={() => { core.trustFiles(folder, asks.ask); look(from); }}>I trust this folder</button></div>}
      {!list && !error && !asks && <p className="empty">Looking…</p>}
      {list && !list.length && <p className="empty">No {from.name} sessions were found for this folder.</p>}
      <div className="folders" data-testid="claude-list">{list?.map((x) => <button key={x.id} disabled={Boolean(busy)} onClick={() => bring(x)} data-testid="claude-item"><Icon name="terminal" size={14} /><span className="claude-title">{x.title || 'Without a title'}</span><span className="quiet">{busy === x.id ? 'Bringing it in…' : x.when ? new Date(x.when).toLocaleDateString() : ''}</span></button>)}</div>
    </Dialog>
  );
}

function Help() {
  const keys = [['Enter', 'Send'], ['Shift + Enter', 'New line'], ['Esc', 'Close a dialog, then a menu, then stop the work'], ['⌘ or Ctrl + B', 'Show or hide the sidebar'], ['⌘ or Ctrl + Shift + O', 'New session'], ['⌘ or Ctrl + Shift + M', 'Switch model'], ['⌘ or Ctrl + Shift + K', 'Back to the model before, and forth again'], ['⌘ or Ctrl + ,', 'Settings']];
  return <Dialog title="Help"><h3>Commands</h3><dl className="help">{core.COMMANDS.map((c) => <div key={c.name}><dt className="mono">/{c.name}</dt><dd>{c.about}</dd></div>)}<div><dt className="mono">@file</dt><dd>Pin a file in the model's context</dd></div></dl><h3>Shortcuts</h3><dl className="help">{keys.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p className="quiet">Everything step by step, and what to do when something does not work, is in the <a className="linkish" href="https://github.com/ChinmayaThakral/planaria/wiki" target="_blank" rel="noreferrer">wiki</a>.</p></Dialog>;
}
