// The same conversation can be open in two windows of a browser. If both worked in it at once, each would go on without
// knowing what the other one does. So a window claims it for as long as it works, and the others look on meanwhile. The
// claim is a lock of the browser itself, which gives it back when that window closes or crashes.
const NAME = 'planaria:work:';
const locks = typeof navigator === 'undefined' ? null : navigator.locks;
const held = new Map(); // session → how often this window has claimed it, and how to let go

export async function claim(id) {
  // Somebody who waits for it gets it for an instant when it is free, so it is asked for a few times. There is no time
  // limit on an answer: on a busy computer that would be over before this page hears that it has the claim.
  for (let n = 0; locks && n < 10; n++) {
    const mine = held.get(id);
    if (mine) { mine.times++; return true; }
    const got = await new Promise((resolve) => {
      const hold = (lock) => lock && new Promise((letGo) => { held.set(id, { times: 1, letGo }); resolve(true); });
      locks.request(NAME + id, { ifAvailable: true }, (lock) => hold(lock) || resolve(false)).catch(() => resolve(false));
    });
    if (got) return true;
    await new Promise((r) => { setTimeout(r, 40); });
  }
  return !locks;
}
export function release(id) {
  const mine = held.get(id);
  if (!mine || --mine.times > 0) return;
  held.delete(id);
  mine.letGo();
}
export async function isClaimed(id) {
  if (!locks || held.has(id)) return false;
  const now = await locks.query().catch(() => ({}));
  return Boolean(now.held?.some((x) => x.name === NAME + id && x.mode === 'exclusive'));
}
// Several windows start at the same moment when a browser brings back its tabs. What the copies on disk have to add is
// brought in by one after the other, or the same version would be there twice.
export function oneAfterTheOther(work) {
  let begun = false;
  const run = () => { begun = true; return work(); };
  if (!locks) return run();
  return locks.request('planaria:copies', { signal: AbortSignal.timeout(3000) }, run).catch((e) => { if (begun) throw e; return run(); });
}
// Comes back when no other window works in it any more.
export const whenFree = (id) => (locks ? locks.request(NAME + id, { mode: 'shared' }, () => {}).catch(() => {}) : Promise.resolve());
