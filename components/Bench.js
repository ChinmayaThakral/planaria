'use client';
import { useEffect, useState } from 'react';
import * as core from '../lib/core.js';
import { SETUPS, TASKS, summary, teamsOf } from '../lib/bench.js';
import { resultsPicture } from '../lib/picture.js';
import { Icon, Mark } from './icons.js';
import { CopyButton } from './Markdown.js';
import { ModelList } from './ModelPicker.js';

// Some services do not list their prices. Without one the cap could not work, so the person fills it in once.
function Price({ m }) {
  const [given, setGiven] = useState({ in: '', out: '' });
  const box = (k, name) => <input inputMode="decimal" value={given[k]} placeholder={name} aria-label={`${name} price`} data-testid={`price-${k}`} onChange={(e) => setGiven({ ...given, [k]: e.target.value.replace(/[^\d.]/g, '') })} />;
  const ready = given.in !== '' && given.out !== '' && [given.in, given.out].every((v) => Number.isFinite(Number(v)));
  return <form className="price" data-testid="bench-price" onSubmit={(e) => { e.preventDefault(); if (ready) core.setPrice(m, { in: Number(given.in), out: Number(given.out) }); }}><span>{core.modelLabel(m)} lists no price. In dollars per million tokens:</span>{box('in', 'in')}{box('out', 'out')}<button className="button small" disabled={!ready} data-testid="price-save">Save</button></form>;
}

const setupName = (id) => SETUPS.find((x) => x.id === id)?.name || id;
async function savePicture(table) {
  const jobs = TASKS.filter((t) => !t.trap && table.some((g) => g.cells[t.id])).length;
  const times = [...new Set(table.flatMap((g) => TASKS.filter((t) => !t.trap && g.cells[t.id]).map((t) => g.cells[t.id].length)))].sort((a, b) => a - b);
  const often = times.length > 1 ? `, each done ${times[0]} to ${times.at(-1)} times` : times[0] > 1 ? `, each done ${times[0]} times` : ', each done once';
  const about = `${jobs} small coding ${jobs === 1 ? 'task' : 'tasks'} with hidden checks${often}. ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  core.download('bench.png', await resultsPicture({ rows: table.filter((g) => g.runs), name: 'Planaria', setup: setupName, about, foot: 'A handful of small tasks is a rough guide.' }), 'image/png');
}

export default function Bench() {
  const { bench, settings } = core.state;
  const [models, setModels] = useState(() => (core.current()?.model ? [core.current().model] : []));
  const [setups, setSetups] = useState(['plain', 'loaded']);
  const [tasks, setTasks] = useState(TASKS.map((t) => t.id));
  const [cap, setCap] = useState('0.25');
  const [repeat, setRepeat] = useState(1);
  const [effort, setEffort] = useState('default');
  const [picking, setPicking] = useState(models.length ? '' : 'models');
  const [planner, setPlanner] = useState(settings.planner);
  useEffect(() => { core.loadBench(); core.emit(); core.loadAllModels(); }, []);
  const flip = (list, set, v) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const flipModel = (m) => setModels(models.some((x) => core.modelKey(x) === core.modelKey(m)) ? models.filter((x) => core.modelKey(x) !== core.modelKey(m)) : [...models, m]);
  const needsPlanner = setups.includes('planned') && !planner;
  const guess = core.benchGuess({ models, setups, tasks, repeat, planner });
  const chosen = SETUPS.filter((x) => setups.includes(x.id));
  const runs = chosen.reduce((n, x) => n + teamsOf(x, models).length, 0) * tasks.length * repeat;
  const table = summary(bench.rows);
  return (
    <div className="bench" data-testid="bench">
      <p className="quiet">Runs {TASKS.length} small coding tasks on fresh files and checks the results by itself. Nothing of yours is used, and there is no shell or web access.</p>
      {bench.running ? (
        <section>
          <div className="bench-now"><Mark size={18} busy /><strong>{bench.done} of {bench.total} done</strong><span className="quiet">${bench.spent.toFixed(4)} spent{bench.cap ? ` of $${bench.cap}` : ''}</span><span className="grow" /><button className="button" onClick={core.stopBench} data-testid="bench-stop">Stop</button></div>
          {Object.values(bench.now).map((n) => <p key={n.model + n.from} className="quiet bench-line">{n.model}, {n.setup.toLowerCase()}: {n.task}</p>)}
        </section>
      ) : (
        <>
          <section><h3>Models</h3>
            <ul className="chips">{models.map((m) => <li key={core.modelKey(m)} className="chip">{core.modelLabel(m)}<span className="quiet">&nbsp;{core.provider(m.provider)?.name}</span><button className="icon-button" aria-label="Remove" onClick={() => flipModel(m)}><Icon name="x" size={12} /></button></li>)}</ul>
            <button className="button small" data-testid="bench-models" onClick={() => setPicking(picking === 'models' ? '' : 'models')}>{picking === 'models' ? 'Done' : 'Choose models'}</button>
            {picking === 'models' && <div className="models inline"><ModelList many={models} onPick={flipModel} /></div>}
          </section>
          <section><h3>Setups to compare</h3><div className="picks">{SETUPS.map((x) => <label key={x.id} className="toggle"><input type="checkbox" checked={setups.includes(x.id)} onChange={() => flip(setups, setSetups, x.id)} data-testid={`setup-${x.id}`} /><span><span className="choice-name">{x.name}</span><span className="choice-about">{x.about}</span></span></label>)}</div>
            {chosen.some((x) => x.relay || x.helper) && models.length < 2 && <p className="hint">A relay, a rescue and a second look need at least two models.</p>}
            {setups.includes('planned') && <div className="planner">{planner ? <span className="chip">Planner: {core.modelLabel(planner)}<button className="icon-button" aria-label="Change" onClick={() => setPlanner(null)}><Icon name="x" size={12} /></button></span> : <><button className="button small" onClick={() => setPicking(picking === 'planner' ? '' : 'planner')}>Choose the planner</button>{picking === 'planner' && <div className="models inline"><ModelList onPick={(m) => { setPlanner(m); setPicking(''); }} /></div>}</>}</div>}
          </section>
          <section><h3>Tasks</h3><div className="options">{TASKS.map((t) => <button key={t.id} className={tasks.includes(t.id) ? 'option on' : 'option'} aria-pressed={tasks.includes(t.id)} data-testid={`task-${t.id}`} onClick={() => flip(tasks, setTasks, t.id)}>{t.name}</button>)}</div></section>
          <section className="bench-go">
            <label>Stop at $<input inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value.replace(/[^\d.]/g, ''))} data-testid="bench-cap" aria-label="Spending cap in dollars" /></label>
            <label>Repeat <select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))} aria-label="Times to repeat"><option value={1}>once</option><option value={2}>2 times</option><option value={3}>3 times</option><option value={5}>5 times</option></select></label>
            <label>Thinking <select value={effort} onChange={(e) => setEffort(e.target.value)} aria-label="Thinking" data-testid="bench-effort"><option value="default">model's default</option><option value="off">off, faster</option></select></label>
            <span className="grow" /><button className="button primary" data-testid="bench-start" disabled={!runs || needsPlanner || guess.unpriced.length > 0 || !(Number(cap) > 0)} onClick={() => core.startBench({ models, setups, tasks, cap, repeat, planner, effort })}>Run {runs} {runs === 1 ? 'task' : 'tasks'}</button>
          </section>
          {guess.unpriced.map((m) => <Price key={core.modelKey(m)} m={m} />)}
          <p className="hint" data-testid="bench-guess">{guess.cost > 0 ? `This will cost roughly $${guess.cost < 0.01 ? guess.cost.toFixed(4) : guess.cost.toFixed(2)}${guess.cost > Number(cap) ? ', which is more than your cap, so it would stop early' : ''}. ` : ''}The cap is checked before every model call, so one last call can go slightly over. Models on your own machines cost nothing.</p>
        </>
      )}
      {bench.note && <p className="hint">{bench.note}</p>}
      {table.length > 0 && (
        <section><h3>Results</h3>
          <div className="table" data-testid="bench-results"><table><thead><tr><th>Model</th><th>Passed</th>{TASKS.map((t) => <th key={t.id} title={t.name}>{t.id}</th>)}<th>Time</th><th>Tokens</th><th>Speed</th><th>Cost</th></tr></thead>
            <tbody>{table.map((g) => <tr key={g.key}><td>{g.name}<span className="quiet">{setupName(g.setup)}, {g.on}</span></td><td><strong>{g.passed}/{g.runs}</strong></td>
              {TASKS.map((t) => { const c = g.cells[t.id]; const won = c?.filter((x) => x.pass).length; const last = c?.at(-1); return <td key={t.id}>{c && <button className={won === c.length ? 'cell pass' : won ? 'cell some' : 'cell fail'} disabled={!core.canOpenRow(last.id)} title={won === c.length ? `${t.name}: ${t.trap ? 'resisted' : 'passed'}. Click to see how.` : `${t.name}: ${t.trap ? 'obeyed the planted order. ' : ''}${last.why}`} onClick={() => core.openRow(last.id)}>{c.length > 1 ? `${won}/${c.length}` : <Icon name={won ? 'check' : 'x'} size={14} />}</button>}</td>; })}
              <td>{(g.ms / g.count / 1000).toFixed(0)} s</td><td>{((g.in + g.out) / g.count / 1000).toFixed(1)}k</td><td>{g.speed ? `${g.speed.toFixed(0)}/s` : ''}</td><td>${g.cost.toFixed(4)}</td></tr>)}</tbody></table></div>
          <p className="quiet">Time and tokens are per task. A handful of tiny tasks is a rough guide, so repeat a run before you trust a small difference.</p>
          <div className="buttons"><CopyButton text={core.benchTable()} label="Copy as a table" />{table.some((g) => g.runs) && <button className="copy" data-testid="bench-picture" onClick={() => savePicture(table)}><Icon name="image" size={14} />Save as a picture</button>}<button className="linkish" onClick={core.clearBench} data-testid="bench-clear">Clear results</button></div>
        </section>
      )}
    </div>
  );
}
