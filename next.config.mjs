// The preview and script frames get their own rules. They run code a model wrote, so they are cut off
// from the app (no shared origin, no storage) and, unless the person allows it, from the internet.
const frame = (net) => [
  'sandbox allow-scripts allow-forms',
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
  "frame-ancestors 'self'",
].join('; ');

const always = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-DNS-Prefetch-Control': 'off',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=()',
};
const list = (headers) => Object.entries(headers).map(([key, value]) => ({ key, value }));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Only for `npm run package`: a build that runs without node_modules.
  ...(process.env.PLANARIA_PACKAGE && {
    output: 'standalone',
    distDir: '.next-package',
    outputFileTracingExcludes: { '*': ['.git/**', 'release/**', ...['@img', 'sharp', '@next/swc*', 'typescript', 'caniuse-lite'].map((name) => `node_modules/${name}/**`)] },
  }),
  reactStrictMode: true,
  poweredByHeader: false,
  compress: false, // local only, and compression would hold back live command output
  devIndicators: false,
  images: { unoptimized: true },
  // Next.js would otherwise write instructions for coding agents into an AGENTS.md here, and pause builds with
  // upgrade reminders. Run `npm audit` now and then instead.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      { source: '/:path*', headers: list(always) },
      { source: '/sandbox/preview.html', headers: list({ 'Content-Security-Policy': frame(''), 'Cache-Control': 'no-store' }) },
      { source: '/sandbox/preview-online.html', headers: list({ 'Content-Security-Policy': frame(' https: wss:'), 'Cache-Control': 'no-store' }) },
      { source: '/sandbox/script.html', headers: list({ 'Content-Security-Policy': "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; frame-ancestors 'self'", 'Cache-Control': 'no-store' }) },
    ];
  },
};

export default nextConfig;
