# S02 Report — Editorial Visual System & Tabletop Renderer

**Builder:** subagent · **Reviewer:** orchestrator
**Status:** complete, ready for review. Nothing committed (orchestrator owns git).

## Files changed

### Design system (owned: `src/client/styles/**`, `src/client/index.css`)
- `src/client/index.css` — rewritten to `@import './styles/tokens.css'; @import './styles/base.css';`. Same entry file, same imports in the three entry points; existing classes still work.
- `src/client/styles/tokens.css` (new) — paper/ink palette, riso ink plates, semantic colors, cut-line state tokens, 4px spacing scale, sizing/radii, border + hard print shadows, type scale (display/UI/mono stacks plus sizes, leading, tracking, weights), motion, z-layers, reduced-motion overrides.
- `src/client/styles/base.css` (new) — reset, typography defaults, print primitives (`.ink-frame`, `.btn-primary`, `.btn-paper`, `.btn-quiet`, `.icon-button`, `.chip`, `.masthead`), type helpers, `.app-shell`, `.slicing-canvas` (`touch-action: none`, no select/callout), `.tabletop-frame`. All interactive primitives use the 48px `--touch-target`.

### Themes (owned: `src/client/theme/**`)
- `src/client/theme/themes.ts` (new) — `Theme` type (`paper`, `board`, `ink`, `inkMuted`, `accents`, `highlight`, `fill`, `glyph`, `particle`, per-kind `items`, `cut`) plus all 7 themes: bakery, blueprints, stained-glass, bento, archipelago, quilt, botanical. Each keeps the warm paper shell and changes only the tabletop inks. `THEMES`, `THEME_IDS`, `ITEM_KINDS`, `getTheme`.
- `src/client/theme/themes.test.ts` (new) — coverage of all 7 `ThemeId`s, unique names/paper tints, full hex palette for every theme/item kind, canonical item order.

### Canvas renderers (owned: `src/client/canvas/**`)
- `src/client/canvas/prng.ts` (new) — mulberry32 `Rng` (`next/range/int/pick`) + FNV-1a `seedFromString`. No `Math.random`.
- `src/client/canvas/color.ts` (new) — `withAlpha` (3/6/8-digit hex → rgba, clamped alpha, ink fallback) and `mixInk`.
- `src/client/canvas/transform.ts` (new) — `BOARD_SIZE`, `BoardTransform`, letterboxed `createBoardTransform(width, height, dpr, inset)`, `boardToCanvas`, `canvasToBoard`, `boardLength`; degenerate boxes clamp to scale 0 instead of NaN.
- `src/client/canvas/themeRenderer.ts` (new) — `drawPaperGrain` (deterministic stipple/fibers/flecks), `drawBoard` (hard print shadow, misregistered accent plate, base stock, clipped theme texture, crisp ink outline, then items), `drawCutLine` (`aim` dashed pencil / `valid` sage + brass diamond / `blocked` terracotta dashed + warning seal), `drawParticles` (`ParticleBurst`, deterministic fan with gravity). Seven fill textures (stipple, hatch, panes, wash, contour, weave, crosshatch) and seven particle families (flour, graphite, glass, sesame, foam, thread, pollen). Distinct item silhouettes: berry + leaf, stone block + plinth, crown + jewels, sprig, dashed fragile seal + crack. Theme glyph style is stamped as a small motif on toppings.
- `src/client/canvas/heatmapRenderer.ts` (new) — `HoughBinCount`, `HeatmapData`, `binWeight`, `binToSegment` (bin → board chord), `drawHeatmap` (three-pass cobalt ink trails, density blobs at each family's foot point, solid consensus line with paper halo + diamond, optional dashed plum optimal line).
- `src/client/canvas/scene.ts` (new) — `drawScene`: paper field, grain, board, optional heatmap, optional cut. Leaves the context in device-pixel space.
- `src/client/canvas/BoardPreview.tsx` (new) — `<BoardPreview round themeId width height? …>` canvas component. DPR-aware backing store (capped at 3), no Devvit APIs, `role="img"` + accessible label. Optional `cut`, `heatmap`, `consensus`, `optimal`, `grainSeed`, `className`, `label`.

### Tests (owned: `src/client/**/*.test.ts`, pure helpers only)
- `src/client/canvas/prng.test.ts`, `color.test.ts`, `transform.test.ts`, `heatmap.test.ts`, `src/client/theme/themes.test.ts`.

## Tests run / results

- `npx vitest run src/client/canvas src/client/theme` → **5 files, 23 tests passed** (my package).
- `npx vitest run src/client` → **8 files, 42 tests passed**. The extra files are a parallel builder's `src/client/game/*.test.ts` (+ heatmap tests) already present in the workspace; I did not touch them.
- `npx tsc --build` → **exit 0** (run as a local sanity check only; the official gate stays with the orchestrator).

## Decisions

1. **CSS split, not rewrite.** `index.css` stays the single import for the three entry points and re-exports tokens + base. Existing `.ink-frame`, `.btn-primary`, `.masthead` are preserved and extended, so `splash.tsx` / `game.tsx` / `editor.tsx` keep working untouched.
2. **Coordinate contract.** `drawBoard` works in board space and receives the explicit `BoardTransform`; `drawCutLine` and `drawParticles` are canvas-space primitives with `a/b`/`x/y` supplied by the caller (documented in the module header). This keeps the brief's exact signatures without hiding a transform.
3. **Determinism.** mulberry32 + FNV-1a; texture seeds are `"${theme.id}:fill:${shapeIndex}"`, topping speckles are seeded by item id, grain by `"${theme.id}:${round.kind}"` (overridable). No `Math.random()` anywhere in render code.
4. **Exact geometry.** The playable silhouette is never jittered. The handcrafted look comes from ink layers: hard offset print shadow, misregistered accent plate, paper grain, clipped textures, and illustrated item glyphs.
5. **Cut state colors live in the theme** (`theme.cut`) so canvas drawing never reads CSS or globals; the CSS tokens mirror the same semantics.
6. **`BoardPreview` caps DPR at 3** to bound backing-store memory on phones, and defaults to a square canvas at the requested width.
7. **Heatmap types.** I kept a local `HoughBinCount = { t; r; count }` rather than importing `HeatmapBin` from `src/shared/heatmap/cluster.ts`; the two are structurally identical, so integration is assignment-compatible without coupling my package to another builder's module.
8. **No new dependencies.** Everything uses Canvas2D, React, and existing shared geometry/type modules.

## Unresolved questions

- **Fonts:** `.woff2` subsets for Fraunces / Plus Jakarta Sans / JetBrains Mono are not bundled yet; tokens declare the local-first fallback stacks. Orchestrator said it will add them.
- **Vite build of the CSS import split:** not run here (full build gate is the orchestrator's); `@import` paths are relative and standard, but worth confirming in the final build.
- **Integration:** `BoardPreview` / `drawScene` are not wired into `splash`, `game`, or `editor` (out of my ownership). The game canvas can reuse `drawScene` with `cut` and `heatmap`.
- **Heatmap input contract:** `drawHeatmap` assumes bins are already normalized by the producer; out-of-range bins simply miss the board and are skipped rather than clamped. That matches the shared `cluster.ts` output.
- **Theme glyph motif** currently applies to toppings only (`drawMotif` on the berry). Extending it to treasures/garnishes is straightforward if art direction wants more per-theme distinction.
- No deletion candidates: no files were deleted or left orphaned.
