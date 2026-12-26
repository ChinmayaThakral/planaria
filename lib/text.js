// Text helpers shared by the browser and the local server.

// In the desktop app, desktop/preload.cjs gives the page a few things that a browser tab cannot have.
export const desktop = globalThis.planariaApp;
export const HERE = desktop ? 'app' : 'browser';
// The web version is the same app as a plain page, with no server on this computer behind it. So it has no folders,
// commands, plans or copies on disk. `npm run web` makes it.
export const WEB = process.env.NEXT_PUBLIC_PLANARIA_WEB === '1';

// A finger instead of a mouse. Then the keyboard is on the screen and covers half of it, so it only comes when you tap into
// a field, and its Return key makes a new line, because there is no other way to get one.
export const isTouch = () => matchMedia('(pointer: coarse)').matches;

// Characters that are invisible or reorder text. They hide things from the person reading.
const INVISIBLE = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
const label = (c) => `⟦U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}⟧`;

export const stripInvisible = (s) => String(s).replace(INVISIBLE, '');
// For approval cards: nothing in a command may be hidden from the person approving it.
export const showInvisible = (s) => String(s).replace(/\r\n/g, '\n').replace(INVISIBLE, label).replace(CONTROL, label);

// Removes terminal colours and collapses progress bars that redraw a line with \r.
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b(?:\[[0-9;?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|[@-Z\\-_])/g;
export function cleanOutput(s) {
  return String(s).replace(ANSI, '').replace(/\r+\n/g, '\n').replace(/[^\n]*\r(?!\n)/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}

// Stands for pictures that the reader cannot be shown. What was said about them earlier counts as much as before.
export const pictureNote = (n) => { const them = n === 1 ? 'it' : 'them'; return `[${n === 1 ? 'A picture was' : `${n} pictures were`} attached here. You cannot look at ${them} in this window, but what was said about ${them} still counts. If you need to know more about ${them}, ask.]`; };

// Keeps the start and the end of long text, which is where the useful parts usually are.
export function clipMiddle(text, max) {
  const s = String(text);
  if (s.length <= max) return s;
  const head = Math.floor(max * 0.65);
  const tail = max - head;
  return `${s.slice(0, head)}\n\n[… ${(s.length - max).toLocaleString('en-US')} characters left out …]\n\n${s.slice(-tail)}`;
}
