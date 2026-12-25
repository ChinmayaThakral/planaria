// Draws the icons of the desktop app from the mark in app/icon.svg:   node scripts/make-app-icons.mjs
// It writes desktop/icon.icns for the Mac, desktop/icon.ico for Windows, and the pictures a phone or a browser puts on its
// home screen (public/icon-*.png and app/apple-icon.png). Needs a Mac (iconutil) and Playwright, as the
// tests do. Change this script, not the files it writes.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const root = path.dirname(import.meta.dirname);
const { chromium } = createRequire(import.meta.url)('playwright');
const mark = readFileSync(path.join(root, 'app/icon.svg'), 'utf8').replace(/^<svg[^>]*>|<\/svg>\s*$/g, '');

// A Mac expects a tile with room around it and a soft shadow, Windows one that fills its place.
const tile = ({ inset, round, shadow, part = 0.66 }) => {
  const side = 1024 - 2 * inset;
  const scale = (side * part) / 24;
  const at = 512 - 12 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A2A22"/><stop offset="1" stop-color="#15110F"/></linearGradient><filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000000" flood-opacity=".3"/></filter></defs><rect x="${inset}" y="${inset}" width="${side}" height="${side}" rx="${round}" fill="url(#g)" ${shadow ? 'filter="url(#s)"' : ''}/><rect x="${inset + 3}" y="${inset + 3}" width="${side - 6}" height="${side - 6}" rx="${round - 3}" fill="none" stroke="#FFFFFF" stroke-opacity=".09" stroke-width="6"/><g transform="translate(${at} ${at}) scale(${scale})">${mark}</g></svg>`;
};
const browser = await chromium.launch();
const page = await browser.newPage();
const draw = (svg, size) => page.evaluate(async ([source, n]) => {
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(source)}`;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: n, height: n });
  const pen = canvas.getContext('2d');
  pen.drawImage(image, 0, 0, n, n);
  return { png: canvas.toDataURL('image/png').split(',')[1], pixels: [...pen.getImageData(0, 0, n, n).data] };
}, [svg, size]);

const mac = tile({ inset: 100, round: 186, shadow: true });
const temp = mkdtempSync(path.join(os.tmpdir(), 'planaria-icons-'));
const set = path.join(temp, 'icon.iconset');
mkdirSync(set);
for (const n of [16, 32, 128, 256, 512]) for (const twice of [false, true]) writeFileSync(path.join(set, `icon_${n}x${n}${twice ? '@2x' : ''}.png`), Buffer.from((await draw(mac, twice ? 2 * n : n)).png, 'base64'));
execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(root, 'desktop/icon.icns')]);
rmSync(temp, { recursive: true });

// The small sizes are kept as plain pixels from the bottom up, which every part of Windows can read, the big one as PNG.
const win = tile({ inset: 24, round: 190, shadow: false });
const parts = [];
for (const n of [16, 20, 24, 32, 40, 48, 64, 256]) {
  const { png, pixels } = await draw(win, n);
  if (n === 256) { parts.push([n, Buffer.from(png, 'base64')]); continue; }
  const head = Buffer.alloc(40);
  head.writeUInt32LE(40, 0); head.writeInt32LE(n, 4); head.writeInt32LE(2 * n, 8); head.writeUInt16LE(1, 12); head.writeUInt16LE(32, 14);
  const colours = Buffer.alloc(4 * n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const from = 4 * (y * n + x); const to = 4 * ((n - 1 - y) * n + x); [colours[to + 2], colours[to + 1], colours[to], colours[to + 3]] = pixels.slice(from, from + 4); }
  parts.push([n, Buffer.concat([head, colours, Buffer.alloc(Math.ceil(n / 32) * 4 * n)])]);
}
const index = Buffer.alloc(6 + 16 * parts.length);
index.writeUInt16LE(1, 2); index.writeUInt16LE(parts.length, 4);
let at = index.length;
parts.forEach(([n, bytes], i) => { const o = 6 + 16 * i; index[o] = n % 256; index[o + 1] = n % 256; index.writeUInt16LE(1, o + 4); index.writeUInt16LE(32, o + 6); index.writeUInt32LE(bytes.length, o + 8); index.writeUInt32LE(at, o + 12); at += bytes.length; });
writeFileSync(path.join(root, 'desktop/icon.ico'), Buffer.concat([index, ...parts.map(([, bytes]) => bytes)]));
// A phone cuts a full square into its own shape, so nothing may stand near the edge.
const full = tile({ inset: 0, round: 0, shadow: false, part: 0.52 });
for (const [file, svg, n] of [['public/icon-192.png', win, 192], ['public/icon-512.png', win, 512], ['public/icon-full-512.png', full, 512], ['app/apple-icon.png', full, 180]]) writeFileSync(path.join(root, file), Buffer.from((await draw(svg, n)).png, 'base64'));
await browser.close();
console.log('The icons in desktop/, public/ and app/ are drawn');
