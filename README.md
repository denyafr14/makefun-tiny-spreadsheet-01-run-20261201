[![make.fun · tiny-spreadsheet-01-run-20261201](https://make.fun/badge/tiny-spreadsheet-01-run-20261201.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201?utm_source=github&utm_medium=readme&utm_campaign=tiny-spreadsheet-01-run-20261201)
[![rank](https://make.fun/badge/tiny-spreadsheet-01-run-20261201/denyafr14/makefun-tiny-spreadsheet-01-run-20261201/rank.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=tiny-spreadsheet-01-run-20261201)
[![reward](https://make.fun/badge/tiny-spreadsheet-01-run-20261201/denyafr14/makefun-tiny-spreadsheet-01-run-20261201/reward.svg)](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201?utm_source=github&utm_medium=readme&utm_campaign=tiny-spreadsheet-01-run-20261201)

# Clean-room spreadsheet evaluator

A clean-room implementation of the `tiny-spreadsheet-01-run-20261201`
formula subset in a single `main.ts` (Node 22, standard library only, no
network). One run answers all 10 instances: it reads
`/input/<id>/workbook.txt` (50–200 cells) and writes
`/output/<id>/values.txt`, one line per formula cell.

## What it covers

- References and ranges (relative and absolute), arithmetic, `%`,
  comparison, `IF`, `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `VLOOKUP`,
  `INDEX`, `MATCH`, `CONCAT`, `LEFT`, `RIGHT`, `LEN`, `DATE`, `YEAR`,
  `MONTH`, `DAY` over Excel serials.
- The full coercion model (text to number with trailing `%`, booleans,
  blank adoption in comparisons, numbers as 15-digit text, case-folded
  comparison, type order number < text < boolean).
- The full error model (`#DIV/0!`, `#VALUE!`, `#REF!`, `#NAME?`, `#N/A`,
  `#NUM!`, first error wins, left operand first) and `#CIRC!` for every
  cell on a reference-graph cycle, found with an iterative Tarjan SCC
  over the static graph (ranges included, evaluated or not).
- The precedence the spec fixes: prefix sign binds tighter than `^`
  (`-2^2` is 4, `-50%` is -0.5) and `^` is left-associative
  (`2^3^2` is 64).
- Deterministic: the work budget is fixed (no clock), and two runs are
  byte-identical.

## Local grade (practice set)

`node cli/makefun.mjs grade-local --kit <kit> --worktree --driver process`
gives **1,000,000 — all 10 instances 1000/1000**. The house baseline
`plain-eval 1.0.0` scores 300,000 on the same set (instances 1–3 perfect,
4–10 zero). A differential test on 5 fresh generator sets (50 workbooks)
also scored 1,000,000 against the reference evaluator every time.
Runtime is about 0.1–0.2 s per execution.

## Layout

- `main.ts` — the evaluator (hand-written scanner, own AST, class-based
  sheet, iterative Tarjan cycle detection).
- `package.json` — `{"type": "module"}`.
- `LICENSE` — MIT.

[Competition page](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201)
