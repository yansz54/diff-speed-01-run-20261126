// A fast drop-in for makefun-diff 1.0.0, written from the competition's spec
// (the header of the house baseline's index.js states the same rule).
//
// run(input) returns makefun-diff's own patch of { old, new } as one string:
// lines are cut after every "\n" (a "\r" is part of its line), a last line
// with no "\n" is a line too, and two lines are equal only when they are the
// same code units, newline or its absence included. The edit script keeps the
// common prefix, then the common suffix of what is left; between them
// Myers's greedy search from the first lines keeps, on each diagonal, the
// path reaching furthest into the old text, takes the deletion when a
// deletion and an insertion reach the same point, never moves past either
// text's end, prunes no edge diagonal, and follows every run of lines equal
// in both as far as it goes; the first path to reach both ends is the script.
//
// Speed, against the house baseline's object-per-step search: lines are
// interned once to integer ids (equality becomes an int compare), the search
// runs on Int32Arrays with one V array per depth kept for backtracking, and
// the patch is built with a single join. No code is copied from the baseline
// or from jsdiff; the recurrence below is the spec's own wording.

/** The patch's first word. */
const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const lines = new Array(parts.length);
  let n = 0;
  for (let i = 0; i < last; i++) lines[n++] = parts[i] + '\n';
  if (parts[last] !== '') lines[n++] = parts[last];
  lines.length = n;
  return lines;
}

/** The runs of the edit script of the middle region, [{ kind, count }], in order.
 *  A and B hold the interned line ids of the two texts; the region is
 *  A[a0 .. a0+n) into B[b0 .. b0+m). */
function myersRuns(A, B, a0, n, b0, m) {
  if (n === 0 && m === 0) return [];
  // snaps[d] is the furthest old-lines-consumed x on each diagonal k at
  // depth d, stored at index k + d (-1 where no path reaches that diagonal).
  const snaps = [];
  let v = new Int32Array(1);
  let x = 0;
  let y = 0;
  while (x < n && y < m && A[a0 + x] === B[b0 + y]) {
    x++;
    y++;
  }
  v[0] = x;
  snaps.push(v);
  if (x === n && y === m) return [{ kind: KEEP, count: x }];

  const maxD = n + m;
  let D = -1;
  let kF = 0;
  outer: for (let d = 1; d <= maxD; d++) {
    const prev = snaps[d - 1];
    const cur = new Int32Array(2 * d + 1);
    for (let j = 0; j <= d; j++) {
      const k = 2 * j - d;
      // The d-1 paths on the diagonals beside k: k-1 lives at index 2j-2
      // of prev (when j >= 1), k+1 at index 2j (when j < d).
      const av = j >= 1 ? prev[2 * j - 2] : -1;
      const bv = j < d ? prev[2 * j] : -1;
      // A deletion moves one old line past the k-1 path, an insertion one
      // new line past the k+1 path; a move past either text's end is no
      // candidate, and the deletion wins when both reach the same point.
      const byDel = av >= 0 && av < n ? av + 1 : -2;
      const byIns = bv >= 0 && bv - k <= m ? bv : -2;
      if (byDel === -2 && byIns === -2) {
        cur[2 * j] = -1;
        continue;
      }
      let xx = byDel >= byIns ? byDel : byIns;
      let yy = xx - k;
      while (xx < n && yy < m && A[a0 + xx] === B[b0 + yy]) {
        xx++;
        yy++;
      }
      cur[2 * j] = xx;
      if (xx === n && yy === m) {
        D = d;
        kF = k;
        break outer;
      }
    }
    snaps.push(cur);
  }
  if (D < 0) throw new Error('diff: the search ended without reaching both ends');

  // Backtrack from (n, m) at depth D. At each depth the step is recomputed
  // from the snapshot of the depth before, exactly as the search chose it,
  // so the path is the search's own first path to both ends.
  const rev = [];
  let xx = n;
  let yy = m;
  let kk = kF;
  let dd = D;
  while (dd > 0) {
    const prev = snaps[dd - 1];
    const j = (kk + dd) >> 1;
    const av = j >= 1 ? prev[2 * j - 2] : -1;
    const bv = j < dd ? prev[2 * j] : -1;
    const byDel = av >= 0 && av < n ? av + 1 : -2;
    const byIns = bv >= 0 && bv - kk <= m ? bv : -2;
    let x0;
    let y0;
    let isDel;
    if (byDel >= byIns) {
      isDel = true;
      x0 = byDel;
      y0 = x0 - kk;
    } else {
      isDel = false;
      x0 = byIns;
      y0 = x0 - kk;
    }
    const snake = xx - x0;
    if (snake > 0) rev.push({ kind: KEEP, count: snake });
    rev.push({ kind: isDel ? DELETE : INSERT, count: 1 });
    if (isDel) {
      xx = x0 - 1;
      yy = y0;
      kk = kk - 1;
    } else {
      xx = x0;
      yy = y0 - 1;
      kk = kk + 1;
    }
    dd--;
  }
  if (xx > 0) rev.push({ kind: KEEP, count: xx });

  const runs = [];
  for (let i = rev.length - 1; i >= 0; i--) {
    const r = rev[i];
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === r.kind) last.count += r.count;
    else runs.push({ kind: r.kind, count: r.count });
  }
  return runs;
}

/** A line as the patch writes it: its op and the line, with a newline and a
 *  "%" line of its own when the line had none. Pushed as pieces so the join
 *  does the concatenating once, instead of one string per line. */
function pushLine(out, op, line) {
  if (line.endsWith('\n')) out.push(op, line);
  else out.push(op, line, '\n%\n');
}

/** makefun-diff 1.0.0's answer for one case's input: its patch of { old, new }, as one string. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;

  // Intern the lines once, old and new sharing one table, so equality in
  // the search is one integer compare.
  const ids = new Map();
  const ai = new Int32Array(n);
  const bi = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    const s = a[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = ids.size;
      ids.set(s, id);
    }
    ai[i] = id;
  }
  for (let i = 0; i < m; i++) {
    const s = b[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = ids.size;
      ids.set(s, id);
    }
    bi[i] = id;
  }

  // The common prefix, then the common suffix of what is left.
  let pre = 0;
  while (pre < n && pre < m && ai[pre] === bi[pre]) pre++;
  let suf = 0;
  while (suf < n - pre && suf < m - pre && ai[n - 1 - suf] === bi[m - 1 - suf]) suf++;

  const runs = [];
  if (pre > 0) runs.push({ kind: KEEP, count: pre });
  const mid = myersRuns(ai, bi, pre, n - pre - suf, pre, m - pre - suf);
  for (let i = 0; i < mid.length; i++) runs.push(mid[i]);
  if (suf > 0) runs.push({ kind: KEEP, count: suf });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line q.
  const changes = [];
  let o = 0;
  let q = 0;
  let deleted = 0;
  let inserted = 0;
  for (let r = 0; r < runs.length; r++) {
    const run = runs[r];
    if (run.kind === KEEP) {
      o += run.count;
      q += run.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== q) {
      c = { o, p: q, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (run.kind === DELETE) {
      c.dels += run.count;
      o += run.count;
      deleted += run.count;
    } else {
      c.ins += run.count;
      q += run.count;
      inserted += run.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i];
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (let hi = 0; hi < hunks.length; hi++) {
    const h = hunks[hi];
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (let ci = 0; ci < h.length; ci++) {
      const c = h[ci];
      for (; at < c.o; at++) pushLine(out, '=', a[at]);
      for (let i = 0; i < c.dels; i++) pushLine(out, '-', a[c.o + i]);
      for (let i = 0; i < c.ins; i++) pushLine(out, '+', b[c.p + i]);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) pushLine(out, '=', a[at]);
  }
  return out.join('');
}
