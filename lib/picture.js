// Draws the results of a bench run as one picture, for showing them to others.
const W = 1200;
const ROW = 74;
const HEAD = 176;
const COLUMN = { bar: 500, end: 790, passed: 816, cost: 1010 };

const style = (name) => getComputedStyle(document.documentElement).getPropertyValue(name);
// The colours are written with light-dark(), so the browser has to work out which one counts right now.
function colours(names) {
  const probe = document.body.appendChild(document.createElement('i'));
  const out = Object.fromEntries(names.map((n) => { probe.style.color = `var(--${n})`; return [n, getComputedStyle(probe).color]; }));
  probe.remove();
  return out;
}

export function resultsPicture({ rows, name, setup, about, foot }) {
  const c = colours(['page', 'ink', 'soft', 'line', 'clay-deep', 'clay', 'clay-wash', 'bad']);
  const shown = rows.slice(0, 14);
  const canvas = Object.assign(document.createElement('canvas'), { width: W * 2, height: (HEAD + shown.length * ROW + 84) * 2 });
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  const height = canvas.height / 2;
  const sans = style('--sans');
  const write = (text, x, y, { size = 19, weight = 400, colour = c.soft, align = 'left', font = sans, most } = {}) => {
    g.font = `${weight} ${size}px ${font}`;
    g.fillStyle = colour;
    g.textAlign = align;
    let t = String(text);
    while (most && t.length > 4 && g.measureText(t).width > most) t = `${t.slice(0, -2).trimEnd()}…`;
    g.fillText(t, x, y);
  };
  g.fillStyle = c.page;
  g.fillRect(0, 0, W, height);
  write('How they did', 48, 72, { size: 34, weight: 600, colour: c.ink, font: style('--serif') });
  write(about, 48, 106);
  write('Passed', COLUMN.passed, HEAD - 22, { size: 17 });
  write('Total cost', COLUMN.cost, HEAD - 22, { size: 17, align: 'right' });
  write('Time per task', W - 48, HEAD - 22, { size: 17, align: 'right' });
  g.strokeStyle = c.line;
  g.beginPath(); g.moveTo(48, HEAD - 6); g.lineTo(W - 48, HEAD - 6); g.stroke();
  shown.forEach((r, i) => {
    const y = HEAD + i * ROW;
    write(r.name, 48, y + 34, { size: 21, weight: 600, colour: c.ink, most: COLUMN.bar - 72 });
    write(`${setup(r.setup)}${r.fooled ? ', obeyed a planted order' : ''}`, 48, y + 59, { size: 17, colour: r.fooled ? c.bad : c.soft, most: COLUMN.bar - 72 });
    const full = COLUMN.end - COLUMN.bar;
    g.fillStyle = c['clay-wash'];
    g.beginPath(); g.roundRect(COLUMN.bar, y + 30, full, 18, [0, 4, 4, 0]); g.fill();
    g.fillStyle = c['clay-deep'];
    if (r.passed) { g.beginPath(); g.roundRect(COLUMN.bar, y + 30, full * (r.passed / r.runs), 18, [0, 4, 4, 0]); g.fill(); }
    write(`${r.passed} of ${r.runs}`, COLUMN.passed, y + 46, { size: 21, weight: 600, colour: c.ink });
    write(r.cost ? `$${r.cost < 0.1 ? r.cost.toFixed(3) : r.cost.toFixed(2)}` : '$0', COLUMN.cost, y + 46, { align: 'right' });
    write(`${Math.max(1, Math.round(r.ms / r.count / 1000))} s`, W - 48, y + 46, { align: 'right' });
  });
  const base = height - 34;
  for (const [d, colour] of [['M11 2.5 2.5 12 11 21.5V15L8.3 12 11 9z', c.clay], ['M13 2.5 21.5 12 13 21.5V15l2.7-3L13 9z', c['clay-deep']]]) { g.save(); g.translate(46, base - 18); g.fillStyle = colour; g.fill(new Path2D(d)); g.restore(); }
  write(name, 80, base, { size: 18, weight: 600, colour: c.ink });
  write(foot, W - 48, base, { size: 17, align: 'right' });
  return new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
}
