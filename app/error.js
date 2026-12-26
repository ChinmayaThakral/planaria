'use client';
// Shown when the page itself fails. Everything is saved, so a fresh start brings it all back. If it is the open session
// that does not let the page start, the second button opens a new one instead, and all others are one click away.
export default function Broken({ error }) {
  const forbidden = error?.name === 'SecurityError'; // the browser is set to let no website store anything
  const anew = () => { try { sessionStorage.setItem('planaria-new', '1'); } catch { /* then it is only a reload */ } window.location.reload(); };
  return (
    <main className="broken" role="alert">
      <h1>{forbidden ? 'This browser keeps nothing for this page' : 'This page ran into a problem'}</h1>
      <p>{forbidden ? 'Planaria has its conversations, settings and keys in the browser. Allow cookies and site data for this page, then reload it.' : 'Your sessions and files are saved. Reload to carry on.'}</p>
      <p className="quiet mono">{String(error?.message || '').slice(0, 200)}</p>
      <div className="broken-ways"><button className="button primary" onClick={() => window.location.reload()}>Reload</button>{!forbidden && <button className="button" onClick={anew}>Open a new session</button>}</div>
    </main>
  );
}
