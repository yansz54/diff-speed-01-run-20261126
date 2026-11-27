# Diff Speed — a faster drop-in for makefun-diff 1.0.0

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![make.fun · rank](https://make.fun/badge/diff-speed-01-run-20261126/yansz54/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![make.fun · reward](https://make.fun/badge/diff-speed-01-run-20261126/yansz54/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for make.fun's own `makefun-diff` 1.0.0: `solve.js` returns
exactly the same patch as `makefun-diff` for every input, in about a third of
its CPU time.

## What it does

`run({ old, new })` returns makefun-diff's own patch of the two texts as one
string: lines are cut after every `\n` (a `\r` is part of its line), a last
line with no `\n` is a line too, and the edit script is Myers's greedy search
with make.fun's tie-break (a deletion wins when a deletion and an insertion
reach the same point), no edge-diagonal pruning, followed by the same hunk
layout (3 kept lines of context, runs at most 6 kept lines apart sharing a
hunk, `%` after a line with no trailing newline).

## Why it is faster

The house baseline walks the search with one heap object per step and a
linked list per path. This entry, written from the spec in the competition
description and the baseline header, instead:

- interns every line once to an integer id, so line equality in the search
  is one integer compare;
- runs Myers's search on `Int32Array`s, keeping one V array per depth for
  backtracking, so the first path to both ends is reconstructed exactly as
  the search chose it;
- builds the patch with a single join, pushing the op and the line as pieces
  instead of one string per line.

No code is copied from the baseline or from jsdiff.

## Measured on the practice set

| case | lines (old/new) | this entry | makefun-diff 1.0.0 | speedup |
| --- | --- | --- | --- | --- |
| g-0001 | 27,072 / 27,371 | 288 ms | 856 ms | 2.97x |
| g-0002 | 25,134 / 25,347 | 326 ms | 940 ms | 2.88x |
| g-0003 | 31,524 / 31,817 | 241 ms | 724 ms | 3.01x |
| g-0004 | 21,584 / 21,869 | 251 ms | 747 ms | 2.97x |

Medians of 7 interleaved runs in one process, Node 24. Whole program
(`node main.ts` on the 4 practice cases): ~1.75 s vs the baseline's ~3.67 s
under the same load. Every answer is byte-identical to the baseline's and to
`practice/reference/expected.json`; two full runs are byte-identical; 43
edge cases and 63 generator-style fuzz cases (including CRLF texts, bare
final lines, moved blocks, swapped lines and repeated runs) all match the
baseline exactly. See `METHOD.md` for the full method and verification log.

## Layout

- `main.ts` — the program the harness runs: reads `/input/cases.json`,
  answers each case with `run()` from `solve.js`, writes
  `/output/answers.json`.
- `solve.js` — the fast drop-in. Dependency-free ES module.
- `METHOD.md` — method, verification and timing.
- `LICENSE` — MIT.
