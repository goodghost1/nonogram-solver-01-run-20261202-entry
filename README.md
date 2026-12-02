[![competition](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/goodghost1/nonogram-solver-01-run-20261202-entry/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/goodghost1/nonogram-solver-01-run-20261202-entry/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)

# Nonogram Solver

A nonogram (paint-by-numbers) solver for the make.fun bounty
`nonogram-solver-01-run-20261202`. One program, `main.ts` (Node 22, no
dependencies), answers all 10 instances of a set in a single run.

## How it works

- **Exact line solving.** Each row and column is solved with a forward /
  backward dynamic program over its block clues, counting consistent
  placements (capped). A cell is forced when only one value occurs in any
  consistent placement. Lines are re-solved until a fixpoint.
- **Probing.** At the root, single-cell lookahead: a value whose propagation
  contradicts forces the other value.
- **Search.** When propagation stalls, the solver branches on a whole line
  with the fewest consistent placements (enumerated exactly), falling back
  to the most balanced single cell. The search budget is a fixed node
  count, never the wall clock, so two runs produce byte-identical output.

## Practice score

On the kit practice set: **400,000 / 1,000,000** (4 of 10 instances solved,
all 10 answered in valid format), in ~3.5 s locally. The house baseline
(line-guess 1.0.0) scores 200,000 on the same set.

## Run

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Reads `/input/<id>/puzzle.txt` (or `$MAKEFUN_INPUT_DIR`) and writes
`/output/<id>/solution.txt` (or `$MAKEFUN_OUTPUT_DIR`).

## License

MIT — see LICENSE.
