// Draws the pictures of this project as small SVG files:   node scripts/make-brand-assets.mjs
// The mascot is a flatworm, a planarian: a clay body that keeps the memory, and a head that can be changed. Change this
// script, not the files it writes. No packages needed.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.join(path.dirname(import.meta.dirname), '.github/assets');
mkdirSync(OUT, { recursive: true });
const SANS = 'system-ui, -apple-system, Segoe UI, Helvetica, Arial, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const C = { night: '#15110F', dusk: '#2A1F1A', text: '#F4EFE6', soft: '#B9AFA3', dim: '#8C8176', clay: '#D97757', deep: '#C6613F', pale: '#F0B49C', blue: '#6FA8DC', green: '#7DBE94', violet: '#A995D8', gold: '#E3B45C' };
const n = (v) => Number(v.toFixed(2));
const mix = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;

// A smooth line through points, and a body of changing width along it.
function curve(points, steps = 26) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[i - 1] || points[i], points[i], points[i + 1], points[i + 2] || points[i + 1]];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const at = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return [...out, points.at(-1)];
}
function body(line, width) {
  const sides = [[], []];
  line.forEach((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    const w = width(i / (line.length - 1)) / 2;
    sides[0].push([p[0] + nx * w, p[1] + ny * w]);
    sides[1].unshift([p[0] - nx * w, p[1] - ny * w]);
  });
  return `M${[...sides[0], ...sides[1]].map((p) => p.map(n).join(' ')).join('L')}Z`;
}
const angle = (line) => { const [a, b] = [line.at(-4), line.at(-1)]; return n((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI); };

// A head that looks along +x. The neck is at 0,0 and 40 wide. The ears and the crossed eyes are what makes it a planarian.
const head = (colour, id) => `<g id="${id}"><path d="M0 -20C10 -24 14 -40 22 -44C28 -46 32 -36 40 -29C54 -18 72 -9 78 0C72 9 54 18 40 29C32 36 28 46 22 44C14 40 10 24 0 20Z" fill="${colour}"/><path d="M3 -16C16 -22 24 -34 27 -37C36 -28 58 -16 70 -4C54 -14 40 -22 30 -22C22 -22 12 -14 3 -12Z" fill="#FFFFFF" opacity=".11"/><g fill="#FFFFFF"><ellipse cx="40" cy="-11.5" rx="8.6" ry="7.6"/><ellipse cx="40" cy="11.5" rx="8.6" ry="7.6"/></g><g fill="#1B1512"><circle cx="42" cy="-7.8" r="3.9"/><circle cx="42" cy="7.8" r="3.9"/></g></g>`;

const svg = (w, h, label, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}">\n<!-- Drawn by scripts/make-brand-assets.mjs -->\n${inner}\n</svg>\n`;
const text = (x, y, size, colour, words, more = '') => `<text x="${x}" y="${y}" font-family="${SANS}" font-size="${size}" fill="${colour}" ${more}>${words}</text>`;
const mono = (x, y, size, colour, words, more = '') => `<text x="${x}" y="${y}" font-family="${MONO}" font-size="${size}" fill="${colour}" ${more}>${words}</text>`;

// ---------- banner ----------

const HEADS = [['blue', C.blue, 'deepseek'], ['clay', C.clay, 'claude'], ['green', C.green, 'gpt']];
const TURN = 9; // seconds until every head had its go
// One head after the other sits on the neck. The rest of the time it waits beside the worm.
const turn = (i, on, off) => { const a = i / HEADS.length; const b = (i + 1) / HEADS.length; const f = 0.018; const keys = [0, Math.max(0, a - f), a + f, b - f, Math.min(1, b + f), 1]; const v = i === 0 ? [on, on, on, on, off, off] : i === HEADS.length - 1 ? [off, off, on, on, on, on] : [off, off, on, on, off, off]; return `<animate attributeName="opacity" dur="${TURN}s" repeatCount="indefinite" keyTimes="${keys.map(n).join(';')}" values="${v.join(';')}"/>`; };

function worm(points, width, scale) {
  const line = curve(points);
  const [x, y] = line.at(-1);
  const at = `translate(${n(x)} ${n(y)}) rotate(${angle(line)}) scale(${scale})`;
  const inner = curve(points.map((p, i) => (i ? p : [p[0] + (points[1][0] - p[0]) * 0.35, p[1] + (points[1][1] - p[1]) * 0.35])));
  const thread = `M${inner.map((p) => p.map(n).join(' ')).join('L')}`;
  return { line, at, shape: body(line, width), thread };
}
const memory = (thread, size = 7) => `<path d="${thread}" fill="none" stroke="#FFE9DE" stroke-width="${size}" stroke-linecap="round" stroke-dasharray=".1 ${size * 2.6}" opacity=".85"><animate attributeName="stroke-dashoffset" from="${size * 2.6}" to="0" dur="1.1s" repeatCount="indefinite"/></path>`;

function banner() {
  const w = worm([[1240, 336], [1172, 300], [1088, 312], [1000, 262], [936, 186], [868, 158]], (t) => 1.5 + 54.5 * Math.min(1, Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) ** 0.9) - (t > 0.86 ? (t - 0.86) * 90 : 0), 1.12);
  const wait = [[1010, 92], [1098, 128], [1178, 178]];
  const motes = Array.from({ length: 46 }, (_, i) => { const r = (k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); }; return `<circle cx="${n(620 + r(1) * 640)}" cy="${n(20 + r(2) * 360)}" r="${n(1 + r(3) * 2.2)}" fill="${r(4) > 0.6 ? C.pale : '#9A8E83'}" opacity="${n(0.12 + r(5) * 0.35)}"/>`; }).join('');
  return svg(1280, 400, 'Planaria. Cut off its head. It still remembers. A clay-coloured flatworm whose head keeps changing while the memory in its body flows on.', `<defs>
<linearGradient id="night" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.night}"/><stop offset="1" stop-color="${C.dusk}"/></linearGradient>
<linearGradient id="skin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.clay}"/><stop offset="1" stop-color="${C.deep}"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="${C.clay}" stop-opacity=".30"/><stop offset="1" stop-color="${C.clay}" stop-opacity="0"/></radialGradient>
${HEADS.map(([id, colour]) => head(colour, `head-${id}`)).join('\n')}
</defs>
<rect width="1280" height="400" fill="url(#night)"/>
<circle cx="1000" cy="200" r="420" fill="url(#glow)"/>
${motes}
<path d="${w.shape}" fill="url(#skin)"/>
${memory(w.thread)}
${HEADS.map(([id], i) => `<g transform="${w.at}"><use href="#head-${id}" opacity="${i ? 0 : 1}">${turn(i, 1, 0)}</use></g>`).join('\n')}
${HEADS.map(([id, colour, name], i) => `<g transform="translate(${wait[i].join(' ')})"><g opacity="${i ? 0.9 : 0.14}">${turn(i, 0.14, 0.9)}<use href="#head-${id}" transform="scale(.62) translate(-38 0)"/>${mono(1, 48, 15, mix(colour, '#FFFFFF', 0.25), name, 'text-anchor="middle"')}</g></g>`).join('\n')}
<text x="72" y="182" font-family="${SANS}" font-size="104" font-weight="800" letter-spacing="-2" fill="${C.text}">Planar<tspan fill="${C.clay}">ia</tspan></text>
${text(76, 240, 32, C.text, 'Cut off its head. It still remembers.', 'font-weight="600"')}
${text(76, 282, 25, C.soft, 'Swap the AI model in the middle of a project.')}
${text(76, 316, 25, C.soft, 'The next one knows everything, word for word.')}
${mono(77, 358, 17, C.dim, 'DeepSeek at home / Claude for the hard part / one conversation')}`);
}

// ---------- mascot ----------

function mascot(colour = C.clay) {
  const w = worm([[18, 116], [44, 104], [66, 112], [92, 92], [108, 66]], (t) => 4 + 25 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.5), 0.66);
  return svg(170, 140, 'A small clay-coloured flatworm with a diamond head and crossed eyes', `<defs>${head(colour, 'h')}</defs>
<path d="${w.shape}" fill="${mix(colour, '#000000', 0.08)}"/>
${memory(w.thread, 3.6)}
<use href="#h" transform="${w.at}"/>`);
}

// ---------- diagrams ----------

const card = (x, y, w, h, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#231A16" stroke="#4A3A31" ${more}/>`;
const page = (w, h, label, defs, inner) => svg(w, h, label, `<defs><linearGradient id="night" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.night}"/><stop offset="1" stop-color="${C.dusk}"/></linearGradient>${defs}</defs><rect width="${w}" height="${h}" rx="18" fill="url(#night)"/>${inner}`);
const flow = (d, colour = C.dim, dur = 1.4) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="2" stroke-dasharray="6 7"><animate attributeName="stroke-dashoffset" from="13" to="0" dur="${dur}s" repeatCount="indefinite"/></path>`;

function howItWorks() {
  const w = worm([[352, 238], [424, 222], [504, 240], [586, 222], [664, 238], [738, 232]], (t) => 10 + 62 * Math.min(1, Math.sin(Math.min(1, t * 1.9) * Math.PI * 0.5)), 1);
  const minds = [
    ['clay', C.clay, 'The plans you pay for', ['Claude Code, Codex, Grok, Copilot,', 'Cursor, Kimi, ChatGPT and more'], 46],
    ['blue', C.blue, 'Your own machines', ['DeepSeek, Qwen and more on Ollama,', 'LM Studio or vLLM, near or far'], 190],
    ['green', C.green, 'Any API', ['OpenRouter and all that speaks the', 'OpenAI format, abliterated ones too'], 334],
  ];
  const left = [['You', 'say what you want, once', 60], ['Loaded for you', 'project, git, docs, old sessions', 202], ['Hands', 'files, shell, preview, web', 344]];
  return page(1280, 480, 'How Planaria works. You, your project and the tools feed one conversation, drawn as the body of a flatworm. Any model can be its head: agents on the plans you pay for, models on your own machines, or any API.', HEADS.map(([id, colour]) => head(colour, `head-${id}`)).join(''), `
${left.map(([a, b, y]) => `${card(36, y, 262, 84)}${text(58, y + 36, 21, C.text, a, 'font-weight="700"')}${text(58, y + 63, 15.5, C.soft, b)}`).join('')}
${flow('M300 102C340 110 340 200 366 222')}${flow('M300 244H350')}${flow('M300 386C340 378 340 268 366 248')}
<path d="${w.shape}" fill="${C.deep}"/>${memory(w.thread, 9)}
${HEADS.map(([id], i) => `<g transform="${w.at}"><use href="#head-${id}" transform="scale(1.42)" opacity="${i ? 0 : 1}">${turn(i, 1, 0)}</use></g>`).join('')}
${text(560, 306, 23, C.text, 'One conversation', 'text-anchor="middle" font-weight="700"')}
${text(560, 334, 16.5, C.soft, 'every message, step, result and file,', 'text-anchor="middle"')}
${text(560, 357, 16.5, C.soft, 'word for word, kept on your computer', 'text-anchor="middle"')}
${text(560, 150, 16.5, C.soft, 'the body remembers', 'text-anchor="middle" font-style="italic"')}
${minds.map(([id, colour, title, lines, y]) => `${flow(`M860 232C882 232 868 ${y + 54} 902 ${y + 54}`, colour, 1)}${card(906, y, 340, 108)}<use href="#head-${id}" transform="translate(926 ${y + 54}) scale(.6)"/>${text(986, y + 40, 20, C.text, title, 'font-weight="700"')}${lines.map((l, i) => text(986, y + 65 + i * 21, 13.8, C.soft, l)).join('')}`).join('')}`);
}

// The finding this app is built on. The numbers are from Table 1 and the restart baseline of The Handoff Tax,
// arXiv 2608.24358: SWE-bench Verified, means over seven switch points.
function direction() {
  const panel = (x, title, sub, from, to, rows) => {
    const full = 220;
    return `${card(x, 92, 588, 312)}
<use href="#head-${from}" transform="translate(${x + 26} 134) scale(.46)"/>${text(x + 72, 141, 22, C.dim, '&gt;')}<use href="#head-${to}" transform="translate(${x + 94} 134) scale(.62)"/>
${text(x + 158, 131, 21, C.text, title, 'font-weight="700"')}${text(x + 158, 156, 15.5, C.soft, sub)}
${rows.map(([name, value, cost, best], i) => { const y = 206 + i * 56; return `${text(x + 26, y + 15, 17, best ? C.text : C.soft, name, best ? 'font-weight="700"' : '')}<rect x="${x + 196}" y="${y}" width="${full}" height="20" rx="4" fill="#3A2C25"/><path d="M${x + 196} ${y}h${n((full * value) / 100 - 4)}q4 0 4 4v12q0 4 -4 4h-${n((full * value) / 100 - 4)}z" fill="${best ? C.clay : '#7A675B'}"/>${text(x + 436, y + 16, 18, best ? C.text : C.soft, `${value}%`, 'font-weight="700"')}${text(x + 512, y + 16, 15, C.dim, cost)}`; }).join('')}`;
  };
  return page(1280, 470, 'Which way you switch matters. When a strong model takes over from a small one, every step gives 69.2 percent solved, steps left out 72.4 percent, starting over 79.2 percent. When a small model takes over from a strong one, every step gives 65.6 percent and steps left out 60.9 percent.', HEADS.map(([id, colour]) => head(colour, `head-${id}`)).join(''), `
${text(40, 58, 29, C.text, 'Which way you switch matters', 'font-weight="700"')}${text(1240, 58, 16, C.soft, 'tasks solved, and the cost per task', 'text-anchor="end"')}
${panel(36, 'A strong model takes over', 'from a small one that is stuck', 'blue', 'clay', [['Every step', 69.2, '$1.61'], ['Steps left out', 72.4, '$0.81'], ['Starts over', 79.2, '$0.90', true]])}
${panel(656, 'A small model takes over', 'from a strong one, to save money', 'clay', 'blue', [['Every step', 65.6, '$0.51', true], ['Steps left out', 60.9, '$0.59']])}
${text(40, 440, 14.5, C.dim, 'Claude Haiku 4.5 and Opus 4.7 on SWE-bench Verified. Source: The Handoff Tax, arXiv 2608.24358. Not measured with Planaria.')}`);
}

// ---------- the picture that chat apps and search results show for a link, 1280 by 640 ----------

function social() {
  const w = worm([[1262, 560], [1186, 500], [1092, 524], [1000, 462], [934, 372], [866, 330]], (t) => 2 + 74 * Math.min(1, Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) ** 0.9) - (t > 0.86 ? (t - 0.86) * 120 : 0), 1.55);
  const wait = [['clay', 1030, 196], ['green', 1150, 280]];
  return svg(1280, 640, 'Planaria. Cut off its head. It still remembers.', `<defs>
<linearGradient id="night" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.night}"/><stop offset="1" stop-color="${C.dusk}"/></linearGradient>
<linearGradient id="skin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.clay}"/><stop offset="1" stop-color="${C.deep}"/></linearGradient>
${HEADS.map(([id, colour]) => head(colour, `head-${id}`)).join('\n')}
</defs>
<rect width="1280" height="640" fill="url(#night)"/>
<path d="${w.shape}" fill="url(#skin)"/>${memory(w.thread, 9)}
<use href="#head-blue" transform="${w.at}"/>
${wait.map(([id, x, y]) => `<use href="#head-${id}" transform="translate(${x} ${y}) scale(.9) translate(-38 0)"/>`).join('')}
<text x="80" y="186" font-family="${SANS}" font-size="124" font-weight="800" letter-spacing="-3" fill="${C.text}">Planar<tspan fill="${C.clay}">ia</tspan></text>
${text(84, 270, 47, C.text, 'Cut off its head.', 'font-weight="600"')}${text(84, 326, 47, C.text, 'It still remembers.', 'font-weight="600"')}
${text(84, 402, 32, C.soft, 'Switch AI models in the middle of a')}${text(84, 444, 32, C.soft, 'project. The next one already knows')}${text(84, 486, 32, C.soft, 'everything.')}
${mono(85, 566, 23, C.dim, 'DeepSeek / Qwen / Claude / GPT / Ollama')}`);
}

const files = { 'social-preview.svg': social(), 'banner.svg': banner(), 'mascot.svg': mascot(), 'how-it-works.svg': howItWorks(), 'direction.svg': direction() };
for (const [name, content] of Object.entries(files)) writeFileSync(path.join(OUT, name), content);
console.log(Object.entries(files).map(([name, content]) => `${name} ${(content.length / 1024).toFixed(1)} KB`).join('\n'));
