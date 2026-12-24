'use client';
// The window as layers, from the instructions at the bottom to the conversation on top.
export const LAYERS = [['instructions', 'Instructions and tools'], ['pins', 'Pinned files'], ['docs', 'Documentation'], ['sessions', 'Examples'], ['history', 'Earlier sessions'], ['git', 'Git'], ['packages', 'Packages'], ['files', 'Project files'], ['outlines', 'Outlines'], ['conversation', 'Conversation']];

export const dollars = (n) => (n < 0.01 ? 'less than 1 cent' : `$${n.toFixed(2)}`);

export function ContextBar({ use, thick = false }) {
  const parts = use.parts || { conversation: use.tokens };
  const said = LAYERS.filter(([k]) => parts[k]).map(([k, name]) => `${name} ${Math.round((parts[k] / use.window) * 100)}%`).join(', ');
  return (
    <span className={thick ? 'strata thick' : 'strata'} role="img" aria-label={`Window ${Math.round(use.full * 100)}% full. ${said}`} data-testid={thick ? 'context-bar' : 'context-strip'}>
      {LAYERS.map(([k]) => (parts[k] ? <span key={k} className={`layer layer-${k}`} style={{ width: `${Math.max(0.4, (parts[k] / use.window) * 100)}%` }} /> : null))}
    </span>
  );
}
