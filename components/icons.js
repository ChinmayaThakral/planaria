// One small set of line icons, drawn for this app on a 16-unit grid.
const PATHS = {
  plus: 'M8 3v10M3 8h10', search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.8 10.8 14 14', x: 'M4 4l8 8M12 4l-8 8', check: 'M3 8.5 6.5 12 13 4.5',
  sidebar: 'M2.5 3h11v10h-11zM6 3v10', pane: 'M2.5 3h11v10h-11zM10 3v10', down: 'M4 6l4 4 4-4', right: 'M6 4l4 4-4 4', up: 'M8 13V3M4 7l4-4 4 4',
  gear: 'M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM8 1.8v1.7M8 12.5v1.7M14.2 8h-1.7M3.5 8H1.8M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2M12.4 12.4l-1.2-1.2M4.8 4.8 3.6 3.6',
  folder: 'M2 4.5V12h12V5.5H8L6.5 4H2z', box: 'M8 2l5.5 3v6L8 14l-5.5-3V5zM2.5 5 8 8l5.5-3M8 8v6', shield: 'M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4z', chip: 'M4.5 4.5h7v7h-7zM6.5 2v2.5M9.5 2v2.5M6.5 11.5V14M9.5 11.5V14M2 6.5h2.5M2 9.5h2.5M11.5 6.5H14M11.5 9.5H14',
  gauge: 'M2.5 11.5a5.8 5.8 0 1 1 11 0M8 10l2.5-4', layers: 'M8 2.5 14 5.5 8 8.5 2 5.5zM2.5 8 8 10.8 13.5 8M2.5 10.6 8 13.4l5.5-2.8', image: 'M2.5 3.5h11v9h-11zM2.5 10.5 6 7.5l2.5 2.3L10.5 8l3 2.8M10.6 6.2h.01',
  team: 'M8 6.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM3.8 13.6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12.2 13.6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 6 4.8 9.7M9 6l2.2 3.7',
  flag: 'M4 14V2.5M4 3h8l-2 2.8L12 8.6H4', file: 'M4 2h5l3 3v9H4zM9 2v3h3', terminal: 'M2.5 3.5h11v9h-11zM5 6.5 7 8.2 5 10M8.5 10H11', globe: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM2 8h12M8 2c2 2 2.6 4 2.6 6S10 12 8 14C6 12 5.4 10 5.4 8S6 4 8 2z', pencil: 'M3 13l.7-3L10.5 3.2l2.3 2.3L6 12.3zM9 4.7 11.3 7',
  trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5', pin: 'M6 2.5h4M6.8 2.5v4L5 9h6L9.2 6.5v-4M8 9v5', archive: 'M2.5 3.5h11v3h-11zM3.5 6.5v6h9v-6M6.5 9h3', dots: 'M3.5 8h.01M8 8h.01M12.5 8h.01', copy: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7', download: 'M8 2.5v7M5 7l3 3 3-3M3 13h10',
  eye: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM8 9.8a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z', refresh: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3', code: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5', ask: 'M5.8 6a2.2 2.2 0 1 1 3.3 1.9c-.7.4-1.1.8-1.1 1.6M8 12h.01', list: 'M6 4h8M6 8h8M6 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01', flag: 'M4 14V2.5h8l-2 3 2 3H4', undo: 'M3 6h6.5a3.5 3.5 0 0 1 0 7H6M3 6l3-3M3 6l3 3', open: 'M9 3h4v4M13 3 7.5 8.5M11.5 9.5V13H3V4.5h3.5', bench: 'M3 13V9M7 13V4M11 13V7M14.5 13H1.5', link: 'M6.5 9.5l3-3M7 4.8 8.6 3.2a2.8 2.8 0 0 1 4 4L11 8.8M9 11.2l-1.6 1.6a2.8 2.8 0 0 1-4-4L5 7.2',
};
export function Icon({ name, size = 16 }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

// The mark: a diamond made of two code brackets. While a model works, the halves breathe apart.
export function Mark({ size = 20, busy = false }) {
  return (
    <svg className={busy ? 'mark busy' : 'mark'} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path className="mark-left" d="M11 2.5 2.5 12 11 21.5V15L8.3 12 11 9z" />
      <path className="mark-right" d="M13 2.5 21.5 12 13 21.5V15l2.7-3L13 9z" />
    </svg>
  );
}
