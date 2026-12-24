'use client';
// Shown when the page itself fails. Everything is saved, so a fresh start brings it all back.
export default function Broken({ error }) {
  return (
    <main className="broken" role="alert">
      <h1>This page ran into a problem</h1>
      <p>Your sessions and files are saved. Reload to carry on.</p>
      <p className="quiet mono">{String(error?.message || '').slice(0, 200)}</p>
      <button className="button primary" onClick={() => window.location.reload()}>Reload</button>
    </main>
  );
}
