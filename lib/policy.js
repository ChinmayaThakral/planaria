// What the page and its frames may load, and whom they may talk to. The local server sends this in headers (proxy.js and
// next.config.mjs). The web version has no server of its own, so there it is written into the pages (scripts/web.mjs).

// Outside pictures are left out on purpose: the address of a picture is an easy way to leak text. Model servers can be
// anywhere, including your own machines.
export const page = ({ script, style = '', connect = '', frames = '' }) => [
  "default-src 'none'",
  `script-src 'self' ${script}`,
  `style-src 'self'${style}`,
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' data: blob:",
  `connect-src 'self' http: https:${connect}`,
  `frame-src 'self'${frames}`,
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

// The preview and script frames run code a model wrote. So they are cut off from the app (no shared origin, no storage)
// and, unless the person allows it, from the internet.
const preview = (net) => [
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' data: blob:${net}`,
  `style-src 'unsafe-inline' data: blob:${net}`,
  `img-src data: blob:${net}`,
  `font-src data: blob:${net}`,
  `media-src data: blob:${net}`,
  `connect-src data: blob:${net}`,
  `worker-src data: blob:${net}`,
  net ? `frame-src${net}` : "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');
export const FRAMES = {
  'preview.html': { may: 'allow-scripts allow-forms', policy: preview('') },
  'preview-online.html': { may: 'allow-scripts allow-forms', policy: preview(' https: wss:') },
  'script.html': { may: 'allow-scripts', policy: "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:" },
};
