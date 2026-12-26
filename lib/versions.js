// Which of two versions of a conversation holds the other one? The time of a save cannot tell: the app and a browser may
// both have gone on from the same point. So every place that keeps conversations counts its own changes to one, and a
// version carries the counts of all places in `seen`. Whoever has every count of the other, and more, has all of its words.
//   'newer'  a holds everything of b, and more       'apart'  each has something that the other one lacks
//   'older'  the other way round                     'same'   nothing is different
export function compareVersions(a, b) {
  const [x, y] = [a.seen || {}, b.seen || {}];
  const gaps = [...new Set([...Object.keys(x), ...Object.keys(y)])].map((place) => (x[place] || 0) - (y[place] || 0));
  const [more, less] = [gaps.some((d) => d > 0), gaps.some((d) => d < 0)];
  if (more && less) return 'apart';
  if (more || less) return more ? 'newer' : 'older';
  // The same words. Then the later save counts, which may have a new title or another model.
  const [p, q] = [a.saved || 0, b.saved || 0];
  return p === q ? 'same' : p > q ? 'newer' : 'older';
}

// The second of two versions gets a name that no other conversation has: "Shop (2)".
export function otherName(title, taken) {
  const name = title.replace(/ \(\d+\)$/, '');
  let n = 2;
  while (taken.includes(`${name} (${n})`)) n++;
  return `${name} (${n})`;
}
