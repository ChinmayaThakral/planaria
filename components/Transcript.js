'use client';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as core from '../lib/core.js';
import { compactDiff } from '../lib/diff.js';
import { TOOLS } from '../lib/tools.js';
import { dollars } from './ContextBar.js';
import Guard from './Guard.js';
import { Icon, Mark } from './icons.js';
import Markdown, { CopyButton } from './Markdown.js';

// Drawing thousands of messages at once takes seconds. So the latest ones come first, and older ones when you scroll up.
const SOME = 300;

export default function Transcript({ s }) {
  const box = useRef(null);
  const follow = useRef(true);
  const top = useRef(0); // where the view was
  const goTo = (y) => { box.current.scrollTop = y; top.current = box.current.scrollTop; };
  // Whoever scrolls up wants to stay there. Less room is no such wish. This also looks before the view is moved, because on
  // a slow computer the next word may be drawn before the browser tells about the scrolling.
  const look = () => {
    const el = box.current;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (near) follow.current = true; else if (el.scrollTop < top.current) follow.current = false;
    top.current = el.scrollTop;
    return near;
  };
  const [away, setAway] = useState(false);
  const r = core.rt(s.id);
  const line = core.lineOf(s);
  const last = line.length - 1;
  const newest = Math.max(0, line.length - SOME);
  const [from, setFrom] = useState(newest);
  const first = Math.min(from, newest); // the first one that is drawn
  const keep = useRef(null); // how far the view was from the end before older ones were put above it
  useLayoutEffect(() => {
    const el = box.current;
    look();
    if (keep.current?.first === first) { goTo(el.scrollHeight - keep.current.left); keep.current = null; } else if (follow.current) goTo(el.scrollHeight);
  });
  // When less room is left, as above the keyboard of a phone, the end stays in sight.
  useEffect(() => {
    const el = box.current;
    const seen = new ResizeObserver(() => { look(); if (follow.current) goTo(el.scrollHeight); });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  useEffect(() => { if (from > 0 && follow.current && line.length - from > 3 * SOME) setFrom(newest); }, [from, newest, line.length]);
  const older = (n) => { const el = box.current; const to = Math.max(0, first - n); keep.current = { first: to, left: el.scrollHeight - el.scrollTop }; follow.current = false; setAway(true); setFrom(to); };
  const onScroll = () => {
    const near = look();
    setAway(!follow.current);
    if (first && !near && top.current < 600 && !keep.current) older(SOME);
  };
  const jump = () => { follow.current = true; goTo(box.current.scrollHeight); setAway(false); };
  const lanes = new Map(); // what each member of a team did
  for (const it of s.items) if (it.lane) { if (lanes.has(it.lane)) lanes.get(it.lane).push(it); else lanes.set(it.lane, [it]); }
  let who = ''; // whose work goes on
  return (
    <div className="transcript-wrap">
      <div className="transcript" ref={box} onScroll={onScroll} data-testid="transcript" tabIndex={0} aria-label="Conversation">
        <div className="column">
          {first > 0 && <p className="earlier" data-testid="earlier">{count(first, 'earlier message')} and steps follow when you scroll up.<button className="button small" onClick={() => older(first)} data-testid="earlier-all">Show all</button></p>}
          {line.slice(first).map((it, at) => {
            const i = first + at;
            const next = line[i + 1];
            if (it.team) return <Safe key={it.id} it={it}><Team it={it} s={s} lanes={lanes} /></Safe>;
            // Another model in the middle of the work: one quiet line says so.
            const by = it.type === 'assistant' ? it.by?.key : it.type === 'tool' ? who : '';
            const takes = it.type === 'assistant' && who && by && who !== by;
            who = by;
            // The model's name goes under the last thing it says before the person speaks or another model takes over.
            const signs = it.type === 'assistant' && it.text && !it.live && !(i === last && r.working) && (!next || next.type === 'user' || next.type === 'note' || (next.type === 'assistant' && next.by?.key !== it.by?.key));
            return <Safe key={it.id} it={it}><Item it={it} rev={it.rev} sid={s.id} signs={signs} takes={takes} latest={i === last} idle={!r.working && !r.watching} /></Safe>;
          })}
          {r.working ? <Working r={r} s={s} /> : r.watching ? <Elsewhere /> : <GoesOn s={s} />}
        </div>
      </div>
      <Aloud s={s} r={r} />
      {away && <button className="jump" onClick={jump} data-testid="jump"><Icon name="down" />Latest</button>}
    </div>
  );
}

// For people who hear the page instead of seeing it: that something waits for them, and that an answer is there.
function Aloud({ s, r }) {
  const worked = useRef(false);
  if (r.working) worked.current = true;
  const [first] = r.waiting.keys();
  const asks = first && s.items.find((it) => it.id === first);
  const end = !r.working && worked.current && core.lineOf(s).findLast((it) => it.type === 'assistant' && it.text);
  return <p className="unseen" role="status" data-testid="aloud">{asks ? `Waiting for you: ${asks.ask?.question || asks.question?.question || ''}` : end ? `${end.by?.name || 'The model'} has answered.` : ''}</p>;
}

// Between a switch and the next message: what the model you picked will get.
const count = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const k = (n) => (n < 1000 ? `${n}` : `${Math.round(n / 1000).toLocaleString('en-US')}k`);
function GoesOn({ s }) {
  const x = core.goesOn(s);
  if (!x) return null;
  const all = `${count(x.said, 'message')} and ${count(x.steps, 'step')}`;
  const what = x.results ? `what was said and what came out of ${count(x.steps, 'step')}, and it can look up every one of them`
    : x.left ? `as much as its window of ${k(x.window)} tokens holds, word for word. The other ${k(x.left)} tokens wait in the log: it reads what stood there and can look up every word`
      : `${x.short ? 'the summary and ' : 'everything, '}${x.short ? all : `word for word: ${all}`}, ${k(x.tokens)} tokens`;
  return <p className="goes-on" data-testid="goes-on" role="status"><Icon name="chip" size={14} /><span><b>{x.name}</b> goes on from here with {what}.{x.kept > 0 && ` ${count(x.kept, 'result')} with keys in ${x.kept === 1 ? 'it stays' : 'them stay'} with the service that read ${x.kept === 1 ? 'it' : 'them'}.`}{x.team && " The team's work comes as reports, and every step behind them can be looked up."}{s.goal && ' It works on until the goal is reached.'}</span></p>;
}

const Elsewhere = () => <div className="working" data-testid="elsewhere" role="status"><Mark size={18} busy /><span>Another window is at work in this conversation. What it does shows up here.</span></div>;

function Working({ r, s }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  if (r.waiting.size) return null;
  const secs = Math.max(0, Math.round((Date.now() - r.started) / 1000));
  const live = core.lineOf(s).at(-1);
  const change = core.handingOver(s);
  const what = r.status || (change ? `${change.from} finishes this step, then ${change.to} goes on` : '') || (live?.team ? 'The team is at work' : '') || (live?.type === 'tool' && live.status === 'running' && !live.show && core.mustWait() ? 'Working, or waiting until one of your other sessions is done' : '') || (live?.writing ? `Preparing ${TOOLS[live.writing.name]?.does[0].toLowerCase() || 'a step'}${live.writing.size > 400 ? ` (${(live.writing.size / 1000).toFixed(1)}k characters)` : ''}` : live?.type === 'assistant' && live.live && live.thinking && !live.text ? 'Thinking' : r.planning ? 'Planning' : 'Working');
  return <div className="working" data-testid="working" role="status"><Mark size={18} busy /><span>{what}</span><span className="quiet" aria-hidden="true">{secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`}</span></div>;
}

// What cannot be drawn is shown as plain text, so nothing that was said is ever hidden.
const asText = (it) => [it.text, it.name && `${it.name} ${it.args || ''}`, it.output].filter((x) => typeof x === 'string' && x.trim()).join('\n\n');
const Safe = ({ it, children }) => <Guard again={it.rev} instead={() => <div className="unshown" data-testid="unshown"><p className="quiet">This part cannot be shown the usual way, so here it is as plain text.</p><pre>{asText(it)}</pre></div>}>{children}</Guard>;

const Item = memo(function Item(props) {
  // An attempt that was taken back stays in sight, but no model gets it any more.
  return props.it.gone ? <div className="gone" data-testid="gone" title="Taken back. It is not sent to any model now.">{view(props)}</div> : view(props);
}, (a, b) => a.it === b.it && a.rev === b.rev && a.signs === b.signs && a.takes === b.takes && a.latest === b.latest && a.idle === b.idle);

function view({ it, sid, signs, takes, latest, idle }) {
  if (it.type === 'user') return it.auto ? <Auto it={it} /> : <User it={it} sid={sid} />;
  if (it.type === 'assistant') return <>{takes && <p className="takes" data-testid="takes"><b>{it.by.name}</b> goes on from here</p>}<Assistant it={it} signs={signs} /></>;
  if (it.type === 'tool') return <Tool it={it} sid={sid} />;
  if (it.type === 'compact') return <details className="divider" data-testid="compact-divider"><summary><span>Summarised up to here</span></summary><Markdown text={it.summary} /></details>;
  if (it.type === 'note') return <Note it={it} latest={latest && idle} />;
  return null;
}

function User({ it, sid }) {
  return (
    <div className="user" data-testid="user-message">
      {!it.lane && <button className="icon-button rewind" title="Go back to before this message" aria-label="Go back to before this message" data-testid="rewind" onClick={() => core.openDialog('confirm-rewind', { id: sid, item: it.id })}><Icon name="undo" size={14} /></button>}
      {it.images?.length > 0 && <div className="shots">{it.images.map((src, i) => <img key={i} src={src} alt={`Attached image ${i + 1}`} />)}</div>}
      {it.goal && <p className="user-goal"><Icon name="flag" size={13} />Goal</p>}
      {it.everyone && <p className="user-goal"><Icon name="team" size={13} />To the whole team</p>}
      {it.text && <div className="user-text">{it.text}</div>}
      {it.changed && <p className="user-note" title={it.changed.join('\n')} data-testid="changed-note">The model was told that {it.changed.length === 1 ? `${it.changed[0]} changed` : `${it.changed.length} files changed`} on disk.</p>}
    </div>
  );
}
function Auto({ it }) { return <details className="auto" data-testid="auto-message"><summary>The app {typeof it.auto === 'string' ? it.auto : 'wrote to the model'}</summary><p>{it.text}</p></details>; }

function Assistant({ it, signs }) {
  const thinking = it.live && !it.text;
  return (
    <div className="assistant" data-testid="assistant-message" data-model={it.by?.key}>
      {it.thinking && <details className="thinking" data-testid="thinking"><summary>{thinking ? 'Thinking' : 'Thought it through'}{thinking && <span className="thinking-peek">{it.thinking.slice(-120).replace(/\s+/g, ' ')}</span>}</summary><div className="thinking-text">{it.thinking}</div></details>}
      {it.text && <Markdown text={it.text} />}
      {it.empty && <p className="quiet">The model sent an empty reply.</p>}
      {it.stopped && <p className="tagline" data-testid="stopped-label">Stopped here</p>}
      {it.cut && <p className="tagline">The reply hit this model's length limit.</p>}
      {it.stuck && <p className="tagline">Stopped because the model kept repeating itself.</p>}
      {signs && it.by && <p className="signature" data-testid="signature">{it.by.name} on {it.by.on}{it.stats?.speed ? `, ${it.stats.speed.toFixed(it.stats.speed < 10 ? 1 : 0)} tokens a second` : ''}</p>}
    </div>
  );
}

function Note({ it, latest }) {
  const s = core.current();
  return (
    <div className={`note ${it.tone}`} data-testid={`note-${it.tone}`}>
      {it.tone === 'goal' && <Icon name="flag" size={14} />}<span>{it.text}</span>
      {latest && it.fix === 'retry' && <span className="note-actions"><button className="button small" data-testid="retry" onClick={() => core.retry(s)}>Try again</button><button className="button small" onClick={() => core.ui({ menu: 'model' })}>Switch model</button></span>}
      {latest && it.fix === 'continue' && <button className="button small" data-testid="continue" onClick={() => core.retry(s)}>Keep going</button>}
      {latest && it.fix === 'settings' && <button className="button small" onClick={() => core.openDialog('settings')}>Open settings</button>}
    </div>
  );
}

// A team at work, with one row for each member: what it does now, how it ended, and every step when you open it. Whatever
// needs your OK is always in sight.
const ENDS = { waiting: 'Waits for its turn', done: '', failed: 'Could not be done', stopped: 'Stopped', paused: 'Paused', skipped: 'Not begun' };
function Team({ it, s, lanes }) {
  const done = it.team.filter((x) => x.status === 'done').length;
  const busy = it.status === 'running';
  return (
    <section className="team" data-testid="team" data-status={it.status} aria-label="Team">
      <p className={busy ? 'team-head busy' : 'team-head'}><Icon name="team" size={14} /><span>{busy ? 'The team is at work' : 'The team was at work'}{it.what ? `: ${it.what}` : ''}</span><span className="tool-note">{done} of {it.team.length} done</span></p>
      {it.team.map((x) => <Member key={x.lane} x={x} s={s} items={lanes.get(x.lane) || []} />)}
    </section>
  );
}
function doing(x, items) {
  const status = core.laneStatus(x.lane);
  if (status) return status;
  const it = items.at(-1);
  if (it?.type === 'tool' && it.status === 'waiting') return 'Needs your OK';
  if (it?.type === 'tool' && it.status === 'running') return `${TOOLS[it.name]?.does[0] || it.label || it.name} ${it.what?.split('\n')[0] || ''}`.trim();
  if (it?.type === 'assistant' && it.live) return it.writing ? `Preparing ${TOOLS[it.writing.name]?.does[0].toLowerCase() || 'a step'}` : it.text ? 'Writing' : 'Thinking';
  return 'Working';
}
function Member({ x, s, items }) {
  const [open, setOpen] = useState(false);
  const busy = x.status === 'running';
  const steps = items.reduce((n, it) => n + (it.type === 'assistant' ? it.calls?.length || 0 : 0), 0);
  const cost = items.reduce((n, it) => n + (it.usage?.cost || 0), 0);
  const secs = x.started && x.ended ? Math.round((x.ended - x.started) / 1000) : 0;
  const facts = [ENDS[x.status], steps && count(steps, 'step'), cost >= 0.005 && dollars(cost), secs > 0 && (secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`)].filter(Boolean).join(', ');
  const last = items.findLast((it) => it.type === 'assistant' && it.text);
  return (
    <div className={`member ${x.status}`} data-testid="member" data-status={x.status} data-model={x.id}>
      <div className="member-row">
        <button className="member-head" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="member-head">
          {busy ? <Mark size={14} busy /> : <Icon name={{ done: 'check', waiting: 'dots' }[x.status] || 'x'} size={14} />}
          <span className="member-name">{x.by || x.name}</span><span className="member-work">{busy ? doing(x, items) : x.work.split('\n')[0]}</span><span className="tool-note">{facts}</span>
        </button>
        {(busy || x.status === 'waiting') && <button className="icon-button" title="Stop this part" aria-label="Stop this part" data-testid="stop-part" onClick={() => core.stopPart(s, x.lane)}><Icon name="x" size={14} /></button>}
      </div>
      {x.note && <p className="member-note">{x.note}</p>}
      {open ? <div className="lane" data-testid="lane">{items.map((it) => <Item key={it.id} it={it} rev={it.rev} sid={s.id} signs={it === last && !busy} />)}</div>
        : items.filter((it) => it.type === 'tool' && it.status === 'waiting').map((it) => <Item key={it.id} it={it} rev={it.rev} sid={s.id} />)}
    </div>
  );
}

const ICONS = { read: 'file', edit: 'pencil', command: 'terminal', web: 'globe', script: 'code', show: 'eye', meta: 'list', stop: 'x' };

function Tool({ it, sid }) {
  const tool = TOOLS[it.name];
  const show = it.show;
  const [open, setOpen] = useState(null);
  if (show?.kind === 'chapter') return <div className="chapter" data-testid="chapter"><span>{show.title}</span></div>;
  if (show?.kind === 'recap') return <Recap show={show} />;
  if (it.status === 'waiting' && it.question) return <Question it={it} sid={sid} />;
  if (it.status === 'waiting' && it.ask) return <Approval it={it} sid={sid} />;
  const busy = it.status === 'running';
  const bad = it.status === 'failed' || it.status === 'denied' || it.status === 'stopped';
  const expanded = open ?? (busy && it.name === 'run_command');
  // A command that ended with an error did run. Anything else that failed was not done.
  const label = tool ? tool.does[busy || (bad && !/^exit (code )?\d/.test(it.note || '')) ? 0 : 1] : it.label || it.name;
  const right = it.status === 'denied' ? it.why || 'Denied' : it.status === 'stopped' ? 'Stopped' : it.note || (it.status === 'failed' ? 'Failed' : '');
  return (
    <div className={`tool ${it.status}`} data-testid="tool" data-tool={it.name} data-status={it.status}>
      <button className="tool-head" onClick={() => setOpen(!expanded)} aria-expanded={expanded}>
        <Icon name={it.name === 'search_files' || it.name === 'find_files' ? 'search' : ICONS[tool?.kind] || 'list'} size={14} />
        <span className="tool-verb">{label}</span>{it.what && <span className="tool-what">{it.what.split('\n')[0]}</span>}
        <span className="tool-note">{right}</span>
      </button>
      {show?.url && <button className="button small tool-open" data-testid="open-preview" onClick={() => { try { core.showPreview(core.current(), show.url); } catch (e) { core.toast(e.message, 'error'); } }}><Icon name="eye" size={14} />Open preview</button>}
      {expanded && <div className="tool-body" data-testid="tool-body">{show?.kind === 'diff' ? <Diff diff={show.diff} path={show.path} /> : show?.kind === 'plan' ? <Steps steps={show.steps} /> : show?.kind === 'answer' ? <p>{show.question} <strong>{show.answer}</strong></p> : <pre tabIndex={0}>{show?.text || clip(it.output)}</pre>}</div>}
    </div>
  );
}
const clip = (t) => (t && t.length > 6000 ? `${t.slice(0, 6000)}\n… (${(t.length - 6000).toLocaleString('en-US')} more characters)` : t || 'Nothing yet.');

export function Steps({ steps }) {
  return <ul className="steps" data-testid="plan">{steps.map((x, i) => <li key={i} className={x.status}><span className="step-box">{x.status === 'done' && <Icon name="check" size={12} />}</span>{x.title}</li>)}</ul>;
}

export function Diff({ diff, path, max = 400 }) {
  const [all, setAll] = useState(false);
  const lines = compactDiff(diff.lines);
  const shown = all ? lines : lines.slice(0, max);
  return (
    <div className="diff" data-testid="diff">
      {path && <div className="diff-head"><button className="linkish" onClick={() => core.openFile(core.current(), path)}>{path}</button><span className="add">+{diff.add}</span><span className="del">−{diff.del}</span></div>}
      <div className="diff-lines" tabIndex={0}>{shown.map((l, i) => (l.k === '…' ? <div key={i} className="gap">{l.n} unchanged {l.n === 1 ? 'line' : 'lines'}</div> : <div key={i} className={l.k === '+' ? 'line add' : l.k === '-' ? 'line del' : 'line'}><span className="n">{l.a ?? ''}</span><span className="n">{l.b ?? ''}</span><span className="k">{l.k === '-' ? '−' : l.k}</span><span className="t">{l.s}</span></div>))}</div>
      {lines.length > shown.length && <button className="linkish more" onClick={() => setAll(true)}>Show {lines.length - shown.length} more lines</button>}
    </div>
  );
}

function Approval({ it, sid }) {
  const { ask } = it;
  const answer = (a) => core.answerAsk(sid, it.id, a);
  return (
    <section className="approval" data-testid="approval" data-tool={it.name} aria-label="Needs your approval">
      <h2>{ask.question}</h2>
      {ask.purpose && <p className="quiet">The model says: {ask.purpose}</p>}
      {ask.kind === 'command' && <pre className="command" data-testid="approval-detail">{ask.command}</pre>}
      {ask.kind === 'address' && <pre className="command" data-testid="approval-detail">{ask.url}</pre>}
      {ask.kind === 'script' && <pre className="command" data-testid="approval-detail">{ask.code}</pre>}
      {ask.diffs?.map((d) => <div key={d.path} data-testid="approval-detail"><Diff diff={d.diff} path={d.path} max={2000} /></div>)}
      {ask.kind === 'diff' && !ask.diffs && (ask.diff ? <div data-testid="approval-detail"><Diff diff={ask.diff} path={ask.path} max={2000} /></div> : <p data-testid="approval-detail">{ask.path} is not a text file, so its contents cannot be shown.</p>)}
      {ask.risks?.length > 0 && <ul className="risks" data-testid="risks">{ask.risks.map((r) => <li key={r}>{r}</li>)}</ul>}
      {ask.hint && <p className="hint">{ask.hint}</p>}
      {core.rt(sid).watching ? <p className="hint">The answer has to come from the window that is at work.</p> : <div className="buttons">
        <button className="button primary" data-testid="allow-once" onClick={() => answer('once')}>{ask.yes || 'Allow once'}</button>
        {ask.always && <button className="button" data-testid="allow-always" onClick={() => answer('always')} title="For this session. Anything risky still asks.">Always allow {it.name}</button>}
        <button className="button" data-testid="deny" onClick={() => answer('deny')}>Deny</button>
      </div>}
    </section>
  );
}

function Question({ it, sid }) {
  const { question, options, multiple } = it.question;
  const [picked, setPicked] = useState([]);
  const [own, setOwn] = useState('');
  const reply = (text) => core.answerQuestion(sid, it.id, text);
  const toggle = (o) => (multiple ? setPicked(picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o]) : reply(o));
  const submit = (e) => { e.preventDefault(); const all = [...picked, own.trim()].filter(Boolean); if (all.length) reply(all.join(', ')); };
  return (
    <section className="approval" data-testid="question" aria-label="The model has a question">
      <h2>{question}</h2>
      {core.rt(sid).watching && <p className="hint">The answer has to come from the window that is at work.</p>}
      <div className="options">{options.map((o) => <button key={o} className={picked.includes(o) ? 'option on' : 'option'} data-testid="question-option" aria-pressed={multiple ? picked.includes(o) : undefined} onClick={() => toggle(o)}>{o}</button>)}</div>
      <form className="own-answer" onSubmit={submit}><input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Or type your own answer" data-testid="question-own" aria-label="Your own answer" /><button className="button primary" data-testid="question-send" disabled={!picked.length && !own.trim()}>Answer</button><button type="button" className="button" onClick={() => reply('')}>Skip</button></form>
    </section>
  );
}

function Recap({ show }) {
  return (
    <section className="recap" data-testid="recap">
      <p>{show.summary}</p>
      {show.changes.length > 0 && <ul>{show.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>}
      {show.next.length > 0 && <div className="recap-next"><span className="quiet">You could ask next:</span>{show.next.map((n, i) => <button key={i} className="option" onClick={() => core.send(n)}>{n}</button>)}</div>}
      <CopyButton text={[show.summary, ...show.changes.map((c) => `- ${c}`)].join('\n')} label="Copy recap" />
    </section>
  );
}
