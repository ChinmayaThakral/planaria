import { FRAMES } from './lib/policy.js';

const always = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-DNS-Prefetch-Control': 'off',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=()',
};
const list = (all) => Object.entries(all).map(([key, value]) => ({ key, value }));
const headers = async () => [
  { source: '/:path*', headers: list(always) },
  ...Object.entries(FRAMES).map(([name, { may, policy }]) => ({ source: `/sandbox/${name}`, headers: list({ 'Content-Security-Policy': `sandbox ${may}; ${policy}; frame-ancestors 'self'`, 'Cache-Control': 'no-store' }) })),
];

// Only for `npm run web`: plain files without a server, to be served at this path. What the headers say is written into the
// pages there.
const web = process.env.PLANARIA_WEB;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Only for `npm run package`: a build that runs without node_modules.
  ...(process.env.PLANARIA_PACKAGE && {
    output: 'standalone',
    distDir: '.next-package',
    outputFileTracingExcludes: { '*': ['.git/**', 'release/**', ...['@img', 'sharp', '@next/swc*', 'typescript', 'caniuse-lite'].map((name) => `node_modules/${name}/**`)] },
  }),
  ...(web === undefined ? { headers } : { output: 'export', basePath: web, env: { NEXT_PUBLIC_PLANARIA_WEB: '1' } }),
  reactStrictMode: true,
  poweredByHeader: false,
  compress: false, // local only, and compression would hold back live command output
  devIndicators: false,
  images: { unoptimized: true },
  // Next.js would otherwise write instructions for coding agents into an AGENTS.md here, and pause builds with
  // upgrade reminders. Run `npm audit` now and then instead.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
