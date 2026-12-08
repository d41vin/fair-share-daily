# S03 Report — Shape Library, Theme Data & Verified Puzzle Bank

**Status:** complete. Shipped bank is 21 packs (3 weeks); `--days=60` was generated and verified on demand. No git commit made (orchestrator reviews and commits).

## Files

New:
- `src/shared/data/shapes.ts` — 28 parametric shape families (4 per theme), `pickShape`, `isIslandGroup`, `SHAPE_BOUNDS`.
- `src/shared/data/themes.ts` — `ThemeMeta` record for the 7 themes (Mon–Sun) + `THEME_ORDER`.
- `src/shared/data/packs.ts` — narrowing JSON parser, `packCount`, `packIndexForDay`, `getDailyPack`, `validatePackBank`.
- `src/shared/data/dailyPacks.json` — generated bank (`{ version: 1, packs: [...] }`, 21 packs).
- `src/shared/data/shapes.test.ts`, `src/shared/data/packs.test.ts` — 16 tests.
- `tools/generate-puzzles.ts`, `tools/verify-packs.ts`.
- `docs/plan/briefs/S03-report.md` (this file).

Changed outside the brief's file list (please review):
- `tools/tsconfig.shared.json` — added `"../src/shared/**/*.json"` to `include`. Composite `tsc --build` rejects the `dailyPacks.json` import with TS6307 otherwise. One-line build-config change only.

Nothing deleted. No `devvit publish`/`upload` run. `docs/plan/STATUS.md` left to the orchestrator (plan docs are orchestrator-owned).

## Generation stats

`npx tsx tools/generate-puzzles.ts --days=21` (default seed 20261208):

- 21 packs / 105 rounds / 453 items / 2,678 board vertices / 3 island-group boards (all Archipelago R5).
- JSON: **125,006 bytes** raw, **28,670 gzip**, 21,873 brotli.
- Fingerprint (FNV-1a of the JSON text): `601d1621`.
- Wall time ~11 s (bounded retries: 118 total attempts).
- Par score distribution (shipped bank):
  - `ham_sandwich`: min 100.00 / mean 100.00 / max 100.00
  - `pillar_split`: 100.00 / 100.00 / 100.00
  - `unequal_heirs`: 99.30 / 99.93 / 100.00
  - `master_portion`: 100.00 / 100.00 / 100.00
  - `reddit_split`: 100.00 / 100.00 / 100.00
- Solver strategies ≥ 95 per round: R1 mean 17.8 (21/21 have 2+), R2 mean 30.4 (21/21), R3 1.00 (0/21), R4 1.00 (0/21), R5 1.00 (n/a).
- 60-pack scalability check (`--days=60`, written to a temp file only): 60 packs / 300 rounds, **356,693 bytes (79,964 gzip)**, verifier OK, ~32 s. The gzip figure is in line with the design spec's "~85 KB compressed" for 60 packs.

## Determinism

- Two independent runs of the same command produced byte-identical files (SHA256 `7EC73D1EEB99191E33AAED0BC8E6E7EAC95DB3E3FE62E649BA0E5249382DD07C`).
- All randomness comes from `mulberry32(hashString("fair-share:<seed>:<day>:<round>"))`; no clock, `Math.random`, environment or filesystem input reaches the JSON.
- Caveat: byte-identical on the same JS engine (V8 / Node 24 and Chromium). Trig-heavy shape math is the only theoretical cross-engine difference.

## Tests and gates run

| Command | Result |
| --- | --- |
| `npx vitest run src/shared/data` | 16 passed (2 files) |
| `npx tsx tools/verify-packs.ts` | OK — 21 packs, 105 rounds, version 1 |
| `npx tsc --build tools/tsconfig.shared.json --force` | clean |
| standalone strict `tsc --noEmit` on both tools scripts | clean |
| `npx tsx tools/verify-packs.ts --file=<60-pack temp bank>` | OK — 60 packs, 300 rounds |

The verifier is fast by design: it re-scores stored `parCuts` with `scoreRound` and never re-solves.

## What was built

**Shapes (`shapes.ts`)** — four families per theme using shared builders: radial blobs, bitten discs, notched rings, star panels, C-shaped ring sectors, courtyard/gallery/wing plans, pointed arches, island chains, patchwork crosses, monstera fenestrations, fern serrations. Each is fitted uniformly to a 640-unit extent, centred near (500, 500) with ±18 jitter, rounded to 0.01 board units, validated with `isSimple()` and positive winding, and guaranteed inside `[100, 900]²`. `pickShape(themeId, rng, variant)` cycles families by variant and falls through when a draw is degenerate. Sampled 300 outputs: 100% non-convex, average 27.7 vertices, areas 22.5k–353.7k.

**Themes (`themes.ts`)** — pure data, weekday order Monday→Sunday: bakery, blueprints, stained-glass, bento, archipelago, quilt, botanical.

**Generator (`tools/generate-puzzles.ts`)**:
- One theme per pack, five escalating rounds per pack, deterministic per-round RNG and solver seed.
- R1: area-bisecting pre-cut → topping pairs mirrored across it (even group counts) → re-solve.
- R2: equal-thirds pre-cut → 1–2 pillars placed clear of the par lines → re-solve.
- R3: exact target cuts along one axis → treasures placed inside the matching target piece and bound via `targetPiece` → re-solve.
- R4: exact quarter cuts → one garnish per piece, 1–2 fragiles clear of the par → re-solve.
- R5: subjective items on a connected or island board → `priorCut` from `computePriorCut`, area-bisected only if it leaves the [20%, 80%] area band.
- Acceptance gates: `best.score >= 99` (R4 98.5), stored-par re-score at the same threshold, no obstacle crossed by the par, R2/R3 prefer 2+ strategies ≥ 95 with bounded retries, capped attempts per round.

**Loader/validator (`packs.ts`)**:
- `parsePackBank` narrows `unknown` JSON with no `any` and no casts (throwing on malformed data).
- `validatePackBank` checks round order/budgets/target sums, simple board polygons, item clearance and per-round item rules, par re-scores (R4 ≥ 98.5), obstacle-free pars, and R5 prior validity.
- `getDailyPack(dayNumber)` is 1-based, returns a clone carrying the requested day number, wraps through the bank, and rotates to the matching weekday theme when the bank size is not a multiple of 7 (`packIndexForDay`, covered by a 10-pack fixture test). For the shipped 21-pack bank this equals plain wrap.

**Verifier (`tools/verify-packs.ts`)** — CLI over the same validator; `--file=` for alternate banks; exits non-zero with per-pack/per-round messages.

## Decisions

- **Islands only in Round 5.** Multi-island boards inflate piece counts in R1–R4 and would cap those rounds at a piece-count penalty; R5 has no piece-count scoring. R5 prefers island groups when the theme has them (Archipelago chains).
- **Par thresholds** exactly as the brief: ≥ 99 for R1–R3, ≥ 98.5 for R4; solver early-exit targets sit slightly above so rounding cannot drop a stored par below the gate.
- **R3 strategy retries are bounded.** R3 always ends with one solver strategy because treasures lock the target-to-piece assignment; retries found 2+ in 3/60 packs. The brief's "when achievable" branch is therefore taken, with the single-strategy pack kept as fallback.
- **`altCuts` omitted.** `RoundSpec` has no `altCuts` field and `src/shared/types.ts` is outside this package's ownership; `parCuts` is stored for every objective round.
- **Compact JSON + 2-decimal board coordinates.** Cuts the shipped bank from ~523 KB to ~125 KB with no gameplay-visible precision loss (0.01 board units ≪ 1 px).
- **1-based day numbers.** Day 1 is the first daily post; stored packs are 1..N.
- **Theme-aligned wrap rotation** instead of plain modulo when `packCount() % 7 !== 0`, so Monday stays Bakery after the bank ends.

## Unresolved questions

- **Multi-strategy richness for R3/R4**: the solvers return a single distinct strategy for R3 (0/21) and R4 (0/21). If "2+ strategies ≥ 95" must be a hard gate rather than a preference, the solver or the target sets need more search budget or deliberately ambiguous treasure/garnish placement.
- **Parametric vs. handcrafted art**: shapes are procedural silhouettes, not hand-illustrated artifacts. The client renderer may eventually want a stable family/shape id alongside the polygon for art hooks; `pickShape` currently returns geometry only.
- **R5 prior semantics**: `computePriorCut` is item-weighted; the generator replaces `rho` with an area bisector when the prior lands outside [20%, 80%] area. If the prior should stay purely item-weighted, remove `sensiblePrior`.
- **R3 target sets**: four fixed sets (`[.5,.3,.2]`, `[.45,.3,.25]`, `[.4,.35,.25]`, `[.55,.25,.2]`). More variety (or per-theme ratios) is a content decision.
- **Group names**: theme topping names live in the generator (`TOPPING_NAMES`); move them into shared theme data if the UI needs to label items.
- **Bank size**: default 21 per the brief. Scaling to 60 is verified but grows the JSON to ~348 KB raw / ~78 KB gzip.
