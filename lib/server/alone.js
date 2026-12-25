import fs from 'node:fs/promises';

// The app and the `planaria` command each have a server, and both keep their files in ~/.planaria. What must not happen in
// both at the same moment is done behind a mark: an empty folder, because only one of two can make the same one.
const LEFT = 15_000; // nobody renews the mark of a server that was ended in the middle, so it counts for nothing after that
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export async function alone(mark, work) {
  let mine = false;
  for (let odd = 0; !mine && odd < 60;) {
    try { await fs.mkdir(/* turbopackIgnore: true */ mark); mine = true; } catch (e) {
      if (e.code === 'ENOENT') break; // there is no folder for it yet, so there is nothing to protect either
      if (e.code !== 'EEXIST') odd++; // Windows says so while the last one goes. A disk where it stays like that has to do without
      const { mtimeMs } = await fs.stat(/* turbopackIgnore: true */ mark).catch(() => ({ mtimeMs: Date.now() }));
      if (Math.abs(Date.now() - mtimeMs) > LEFT) await fs.rmdir(/* turbopackIgnore: true */ mark).catch(() => {});
      await wait(5 + Math.random() * 20);
    }
  }
  const renew = mine && setInterval(() => fs.utimes(/* turbopackIgnore: true */ mark, new Date(), new Date()).catch(() => {}), LEFT / 3);
  try { return await work(); } finally {
    clearInterval(renew);
    if (mine) await fs.rm(/* turbopackIgnore: true */ mark, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 }).catch(() => {});
  }
}
