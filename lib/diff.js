// Line diff for the approval cards and the Changes tab.

const MAX_CELLS = 6_000_000;

// Returns { add, del, lines: [{ k: ' ' | '+' | '-', a, b, s }] } where a and b are line numbers.
export function diffLines(before, after) {
  const split = (t) => (t === '' || t == null ? [] : t.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n'));
  const A = split(before);
  const B = split(after);
  let start = 0;
  while (start < A.length && start < B.length && A[start] === B[start]) start++;
  let endA = A.length;
  let endB = B.length;
  while (endA > start && endB > start && A[endA - 1] === B[endB - 1]) { endA--; endB--; }

  const lines = [];
  for (let i = 0; i < start; i++) lines.push({ k: ' ', a: i + 1, b: i + 1, s: A[i] });
  const n = endA - start;
  const m = endB - start;
  if (n && m && (n + 1) * (m + 1) <= MAX_CELLS) {
    // Longest common subsequence over the part that differs.
    const w = m + 1;
    const table = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i * w + j] = A[start + i] === B[start + j] ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[start + i] === B[start + j]) { lines.push({ k: ' ', a: start + i + 1, b: start + j + 1, s: A[start + i] }); i++; j++; }
      else if (i < n && (j === m || table[(i + 1) * w + j] >= table[i * w + j + 1])) { lines.push({ k: '-', a: start + i + 1, b: null, s: A[start + i] }); i++; }
      else { lines.push({ k: '+', a: null, b: start + j + 1, s: B[start + j] }); j++; }
    }
  } else {
    for (let i = start; i < endA; i++) lines.push({ k: '-', a: i + 1, b: null, s: A[i] });
    for (let j = start; j < endB; j++) lines.push({ k: '+', a: null, b: j + 1, s: B[j] });
  }
  for (let i = endA, j = endB; i < A.length; i++, j++) lines.push({ k: ' ', a: i + 1, b: j + 1, s: A[i] });
  return { add: lines.filter((l) => l.k === '+').length, del: lines.filter((l) => l.k === '-').length, lines };
}

// Keeps a few unchanged lines around each change and marks the gaps with { k: '…', n }.
export function compactDiff(lines, context = 3) {
  const near = new Uint8Array(lines.length);
  lines.forEach((l, i) => { if (l.k !== ' ') near.fill(1, Math.max(0, i - context), i + context + 1); });
  const out = [];
  let gap = 0;
  lines.forEach((l, i) => {
    if (near[i]) { if (gap) out.push({ k: '…', n: gap }); gap = 0; out.push(l); } else gap++;
  });
  if (gap && out.length) out.push({ k: '…', n: gap });
  return out;
}
