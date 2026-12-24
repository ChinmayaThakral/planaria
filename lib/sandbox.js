// Runs a snippet in a hidden frame that has no access to the app, its storage or the network.
export function runInSandbox(code, { signal, files = {}, timeout = 10_000, check = false } = {}) {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.hidden = true;
    frame.title = 'Script sandbox';
    frame.src = '/sandbox/script.html';
    const finish = (result) => {
      clearTimeout(timer);
      window.removeEventListener('message', hear);
      signal?.removeEventListener('abort', stopped);
      frame.remove(); // also ends a script that is still running
      resolve({ lines: [], value: null, error: null, idle: false, ...result });
    };
    const stopped = () => finish({ error: 'Stopped.' });
    const hear = (e) => {
      if (e.source !== frame.contentWindow) return;
      if (e.data?.planaria === 'ready') frame.contentWindow.postMessage({ planaria: 'run', code, files, check }, '*'); // the frame has no origin to name
      if (e.data?.planaria === 'result') finish({ lines: (Array.isArray(e.data.lines) ? e.data.lines : []).map(String), value: e.data.value == null ? null : String(e.data.value), error: e.data.error == null ? null : String(e.data.error), idle: e.data.idle === true });
    };
    const timer = setTimeout(() => finish({ error: `The script ran longer than ${timeout / 1000} seconds and was stopped.` }), timeout);
    window.addEventListener('message', hear);
    signal?.addEventListener('abort', stopped, { once: true });
    document.body.append(frame);
  });
}

const badJson = (text) => { try { JSON.parse(text); return ''; } catch (e) { return e.message; } };
const badScript = async (text, signal) => { const [, line, what] = /^(\d+):([\s\S]*)$/.exec((await runInSandbox(text, { signal, timeout: 3000, check: true })).value || '') || []; return what && !/import|export/i.test(what) ? `line ${line}, ${what}` : ''; };

// Says what is wrong with a file that a change just broke. It stays silent unless it is sure: a file that did not
// parse before either may simply use something this check does not know, such as JSX.
export async function syntaxProblem(path, before, after, signal) {
  const check = /\.(js|mjs|cjs)$/i.test(path) ? badScript : /\.json$/i.test(path) && !/(^|\/)([jt]sconfig[^/]*|\.[^/]*|settings|launch|tasks|extensions)\.json$/i.test(path) ? badJson : null;
  if (!check || !after.trim() || after.length > 400_000) return '';
  const now = await check(after, signal);
  if (!now) return '';
  if (before?.trim() ? await check(before, signal) : check === badScript && /<\/?[A-Za-z][^<>]*>|<>|import\.meta/.test(after)) return '';
  return now;
}
