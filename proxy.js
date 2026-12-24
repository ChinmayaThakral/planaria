import { NextResponse } from 'next/server';

// Page-level protection. The local API does not rely on this file: it has its own guard in lib/server/local.js.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
const dev = process.env.NODE_ENV === 'development';

export function proxy(request) {
  const host = request.headers.get('host') || '';
  const { pathname } = request.nextUrl;
  if (!LOCAL_HOST.test(host)) return new NextResponse('Refused.', { status: 403 });
  if (request.method !== 'GET' && request.method !== 'HEAD') return new NextResponse('Refused.', { status: 405 });
  if (pathname === '/_next/image') return new NextResponse('Not found.', { status: 404 });
  // Browsers keep separate storage for localhost and 127.0.0.1. One address means sessions never seem to vanish.
  // Next treats the two names as the same site and would turn a redirect into a loop, so a small page does it.
  if (!/^localhost(:|$)/i.test(host)) {
    const to = `http://localhost${/:\d+$/.exec(host)?.[0] || ''}/`;
    return new NextResponse(`<!doctype html><meta http-equiv="refresh" content="0; url=${to}"><a href="${to}">Open Planaria</a>`, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Cache-Control': 'no-store' },
    });
  }

  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
  const policy = [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' data: blob:", // no outside images: a picture address is an easy way to leak text
    "font-src 'self'",
    "media-src 'self' data: blob:",
    `connect-src 'self' http: https:${dev ? ' ws:' : ''}`, // model servers can be anywhere, including your own machines
    "frame-src 'self' http://localhost:* http://127.0.0.1:* http://*.localhost:*",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');

  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export const config = { matcher: ['/((?!api/|_next/|sandbox/|icon|manifest).*)', '/_next/image'] };
