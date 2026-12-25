// A second server next to the first, as when the app and the command both run. Started by rules.mjs, which tells it what
// to do and gets back what came of it.
import { chatgpt } from '../lib/server/chatgpt.js';
import { copies } from '../lib/server/copies.js';

const DO = { copies: (args) => copies(args, { guarded: true }), chatgpt: (args) => chatgpt(args, { guarded: true }) };
process.on('message', async ({ n, op, ...args }) => {
  const got = await DO[op](args).catch((e) => ({ error: e.code || e.message }));
  process.send({ n, got: got instanceof Response ? { status: got.status } : got });
});
process.send({ ready: true });
