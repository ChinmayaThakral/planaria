import { handle, refuse } from '../../../lib/server/local.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle;

// Every other method is refused. OPTIONS matters most: answering it would let other websites in.
export const GET = refuse;
export const HEAD = refuse;
export const PUT = refuse;
export const PATCH = refuse;
export const DELETE = refuse;
export const OPTIONS = refuse;
