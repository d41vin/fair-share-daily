# S03 — Shape Library, Theme Data & Verified Puzzle Bank

**Owner:** builder subagent · **Reviewer:** orchestrator
**Repo root:** `C:\dev\devvit-hack`

Read first: `AGENTS.md`, `docs/specs/fair-share-game-design-spec.md` (§4–§5), `src/shared/types.ts`, `src/shared/geometry/{polygon,clipper,scorer,solver}.ts`, `docs/plan/STATUS.md`.

## Mission
Create the 7-theme shape library, theme metadata, the deterministic puzzle-pack generator, the verifier, and the shipped daily bank.

## Own these files
- `src/shared/data/shapes.ts`
- `src/shared/data/themes.ts`
- `src/shared/data/packs.ts`
- `src/shared/data/dailyPacks.json` (generated)
- `src/shared/data/*.test.ts`
- `tools/generate-puzzles.ts`
- `tools/verify-packs.ts`
- your report: `docs/plan/briefs/S03-report.md`

Do **not** touch: `src/shared/geometry/**`, `src/shared/heatmap/**`, `src/client/**`, `src/server/**`, `package.json`, `devvit.json`, `docs/specs/**`.

## Requirements
1. **Board space** is `[0, 1000] x [0, 1000]`. Shapes should live within `[100, 900]` with margin. All polygons must pass `isSimple()` and be non-degenerate.
2. **`shapes.ts`**: deterministic parametric shape generators per theme (seeded), returning `Polygon` or `Polygon[]` (islands). Cover the seven themes: bakery, blueprints, stained-glass, bento, archipelago, quilt, botanical. Include a `pickShape(themeId, rng, variant)` entry point. Prefer interesting non-convex silhouettes (L-courtyards, tarts with bites, crescents, star panels, island chains).
3. **`themes.ts`**: `ThemeId -> { id, name, weekday, blurb }` for the 7 themes (Mon–Sun). Keep it pure data.
4. **`tools/generate-puzzles.ts`**:
   - Seeded PRNG (`mulberry32` from `src/shared/rng.ts`), fully deterministic output.
   - Generates daily packs: each pack = 5 rounds with the escalating kinds (`ham_sandwich`, `pillar_split`, `unequal_heirs`, `master_portion`, `reddit_split`).
   - Item placement rules: every item inside the shape(s) with clearance (`circleInsidePolygon`); toppings in even counts; treasures bound to target shares; garnishes 4; pillars/fragiles away from the optimal cut unless intended.
   - For each objective round, run `solveRound()` and accept only if `best.score >= 99` (R4 may accept >= 98.5). For R2/R3 require at least 2 distinct strategies >= 95 when achievable, otherwise retry.
   - Store `parCuts` (and optional `altCuts`) inside the generated JSON. For `reddit_split`, store `priorCut` via `computePriorCut()` and subjective items.
   - Default: 21 packs (3 weeks) to start; make the count a CLI arg (`--days=21`) so the orchestrator can scale to 60 later. Cap generation time by retrying a bounded number of candidates per puzzle.
   - Output `src/shared/data/dailyPacks.json` as `{ version: 1, packs: [...] }`.
5. **`packs.ts`**: typed loader `getDailyPack(dayNumber: number): DailyPack` with deterministic wrap/rotation after the bank ends, plus `packCount()`.
6. **`tools/verify-packs.ts`**: read the JSON, assert every objective round's stored `parCuts` re-scores `>= 99` (R4 `>= 98.5`), every polygon is simple, targets sum to 1, item counts are valid, and no puzzle is missing. Exit non-zero on failure. This must be fast (re-score stored cuts, do not re-solve).
7. **Tests** in `src/shared/data/*.test.ts`: shape simplicity determinism, pack loader wrap-around, and a verifier smoke test over a tiny fixture (not the full bank).

## Rules
- No `any`, no type casts, named exports, strict TS.
- Deterministic output: same seed + same args => byte-identical JSON.
- Never delete files. Never run `devvit publish`/`upload`.
- Run: `npx tsx tools/generate-puzzles.ts --days=21`, `npx tsx tools/verify-packs.ts`, `npx vitest run src/shared/data`. Leave full `tsc --build` to the orchestrator.
- Write `docs/plan/briefs/S03-report.md`: files, generation stats (packs/rounds, score distribution, JSON size), tests, decisions, unresolved questions.
