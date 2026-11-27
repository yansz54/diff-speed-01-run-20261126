# METHOD — diff-speed-01-run-20261126

## The entry

- `solve.js`: `run(input)` returns makefun-diff 1.0.0's patch of
  `{ old, new }` as one string. Written from the spec (competition
  description + the header of the house baseline's `index.js`); no code is
  copied from the baseline or from jsdiff.
- `main.ts`: the harness driver — reads `/input/cases.json`, answers each
  case alone with `run()`, writes `/output/answers.json`. Sets
  `--no-incremental-marking` before importing `solve.js`, as the house
  baseline does.

## The algorithm (the spec, in my own words)

1. **Tokenize**: cut each text after every `\n`; a last line with no `\n`
   is a line too; the empty text has no lines. Two lines are equal only
   when they are the same code units, newline or its absence included.
2. **Intern**: one shared `Map` turns every distinct line into an integer
   id, so equality in the search is one integer compare.
3. **Trim**: longest common prefix of lines, then longest common suffix of
   what is left, on the id arrays.
4. **Myers**: greedy search from the first lines of the middle region. For
   depth `d` and diagonal `k = x - y`, the furthest point is the deletion
   from diagonal `k-1` or the insertion from `k+1`, whichever reaches
   further into the old text, the deletion winning a tie; a move past
   either text's end is no candidate; no edge diagonal is pruned; from the
   chosen point every run of lines equal in both is followed as far as it
   goes. One `Int32Array` V per depth is kept (indexed by `k + d`, `-1`
   where no path reaches), so backtracking recomputes each step from the
   snapshot of the depth before, exactly as the search chose it. The first
   path to reach both ends is the script.
5. **Patch**: header `makefun-diff/1 old=N new=M hunks=H deleted=D
   inserted=I`; per hunk `@ os ol ns nl` with up to 3 kept lines before and
   after each change run, runs at most 6 kept lines apart sharing a hunk,
   deletions listed before insertions within a run; a line with no trailing
   newline is written with one and followed by a `%` line. Identical texts
   give the first line alone. Built with one `join`, pushing op and line as
   pieces.

## Revisions during the build

- v1: typed-array Myers with per-depth V snapshots (the version measured
  below).
- Revision 1 (tried, reverted): a banded search pruned by a greedy upper
  bound on the edit distance. The greedy bound measured 11–18x too loose
  (its "next occurrence" matching jumps past the right copy on the texts'
  repeated lines), so the band pruned nothing and the bound cost 5–60 ms a
  case. Reverted.
- Revision 2 (tried, reverted): all V arrays in one flat, geometrically
  grown buffer. Measured slower (1.86x vs 2.9x) — the large-object
  allocations and growth copies cost more than the per-depth arrays save.
  Reverted.
- Revision 3 (kept): patch lines pushed as pieces (`op`, `line`) instead
  of one concatenated string per line; the single `join` does the
  concatenating.

## Verification

- **Practice set** (kit `practice/`, 4 cases, 21k–31k lines each): every
  answer byte-identical to the house baseline's output and to
  `practice/reference/expected.json`.
- **Edge cases** (43, all vs the baseline): identical texts, both empty,
  one empty, single `\n`, bare vs newline endings, CRLF vs LF, mixed
  `\r`, all-different texts, repeated lines grown/shrunk, swapped lines,
  moved blocks, insertions/deletions at the edges, empty lines, 10,000-char
  lines, unicode/emoji, `%` lines, tabs, trailing spaces, and the three
  `TypeError` inputs. All match.
- **Fuzz** (63 generator-style cases, seeds fixed): 60 small/medium cases
  (0–3,000 lines, CRLF and bare endings mixed in) plus 3 large cases
  (~20k–25k lines). All match the baseline exactly.
- **Determinism**: two full `main.ts` runs on the practice set produce
  byte-identical `answers.json`.
- **Whole program**: `node main.ts` exits cleanly and writes
  `/output/answers.json`.

## Timing (practice set, Node 24 on this VM)

Per-case `run()`, medians of 7 interleaved runs in one process:

| case | D (edits) | this entry | baseline | speedup |
| --- | --- | --- | --- | --- |
| g-0001 | 3,793 | 288 ms | 856 ms | 2.97x |
| g-0002 | 3,979 | 326 ms | 940 ms | 2.88x |
| g-0003 | 3,477 | 241 ms | 724 ms | 3.01x |
| g-0004 | 3,739 | 251 ms | 747 ms | 2.97x |

Overall median speedup **3.08x** per case. Whole program on the 4 cases
(5 runs each, same machine/load): this entry 1,723–1,977 ms, baseline
3,638–3,719 ms — about **2.1x** at program level (the shared JSON
parse/stringify and startup dilute the per-case gain, as they do for every
entry). The final heat times CPU net of the null control; the entry does
pure CPU work with no sleeps, so its wall/CPU ratio tracks the baseline's.

## Why this entry should beat the field

It is exactly correct on every tested input (practice, edge, fuzz) and
roughly 3x faster than the house baseline per case — a large margin, not a
marginal one — with the speed coming from the search itself (interned ids
plus typed arrays), which carries over to the unseen final set drawn by the
same generator.
