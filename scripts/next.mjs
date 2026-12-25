// Starts Next.js without its usage reports, in a way that every shell understands:   node scripts/next.mjs build
import { createRequire } from 'node:module';

process.env.NEXT_TELEMETRY_DISABLED = '1';
createRequire(import.meta.url)('next/dist/bin/next');
