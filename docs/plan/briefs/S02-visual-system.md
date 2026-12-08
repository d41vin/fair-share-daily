# S02 — Editorial Visual System & Tabletop Renderer

**Owner:** builder subagent · **Reviewer:** orchestrator
**Repo root:** `C:\dev\devvit-hack`

Read first: `AGENTS.md`, `docs/specs/fair-share-ux-and-visual-spec.md`, `docs/specs/fair-share-game-design-spec.md` §5, `src/shared/types.ts`, `docs/plan/STATUS.md`.

## Mission
Build the warm editorial-risograph design system and the Canvas2D tabletop renderer for Fair Share. It must look handcrafted, not AI-generated: warm linen paper, crisp ink, hard print shadows, no neon gradients.

## Coordinate system
Board space is `[0, 1000] x [0, 1000]`, y down. Shapes are `Polygon` (simple, no repeated closing vertex), items carry `at` + `radius` in board units. Renderers receive an explicit transform mapping board space into the canvas box (letterboxed, devicePixelRatio-aware).

## Own these files
- `src/client/styles/**` (design tokens, base CSS; you may split `src/client/index.css` into imports while keeping it working)
- `src/client/theme/**` (7 theme definitions)
- `src/client/canvas/**` (renderer modules + preview component)
- `src/client/**/*.test.ts` for pure helpers only
- your report: `docs/plan/briefs/S02-report.md`

Do **not** touch: `src/client/splash.tsx`, `game.tsx`, `editor.tsx` entry logic (the orchestrator integrates), `src/shared/**`, `src/server/**`, `package.json` (report any needed dependency), `devvit.json`.

## Deliverables
1. **tokens.css**: the palette, spacing, cut-line states, shadows, and typography scale from the UX spec as CSS variables. Use fallback font stacks (`Fraunces`/`Plus Jakarta Sans`/`JetBrains Mono` first) — the orchestrator bundles the actual `.woff2` files later. Do not fetch fonts.
2. **themes.ts**: `ThemeId -> Theme` with palette, ink, paper tint, item glyph style, and particle style for all 7 themes (bakery, blueprints, stained-glass, bento, archipelago, quilt, botanical).
3. **themeRenderer.ts** (pure Canvas2D functions, no globals):
   - `drawPaperGrain(ctx, w, h, seed)` deterministic.
   - `drawBoard(ctx, shapes, items, theme, transform)` with crisp ink outlines, fills/hatches per theme, and distinct glyphs for topping / pillar / treasure / garnish / fragile.
   - `drawCutLine(ctx, a, b, state: 'aim' | 'valid' | 'blocked', theme)`.
   - `drawParticles(ctx, burst, theme)`.
   - Use a small seeded PRNG helper, never `Math.random()` inside draw functions.
4. **heatmapRenderer.ts**: translucent cobalt ink trails from quantized Hough bins plus the consensus line. Take `{ t: number; r: number; count: number }[]` + radius + origin and draw density blobs.
5. **`<BoardPreview>`** React component (Canvas) that renders a `RoundSpec` + theme at a given size. No Devvit APIs needed.
6. **Unit tests** for pure helpers (transform math, seeded PRNG determinism, theme lookup, bin→segment conversion) in node environment. No jsdom dependency.

## Rules
- No Tailwind. No external fonts/images at runtime. No emoji as primary iconography.
- Minimum 48px touch targets for any interactive element you add.
- No `any`, no type casts, named exports, strict TS.
- Never delete files. Splitting `index.css` is fine via edit, but the existing classes must keep working.
- Run only your tests: `npx vitest run src/client`. Leave the full `tsc --build` gate to the orchestrator.
- Write `docs/plan/briefs/S02-report.md`: files changed, tests run/results, decisions, unresolved questions.
