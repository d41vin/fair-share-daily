# Fair Share — Master Plan

Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked

No dates, no timeboxes. Work top to bottom, keep every milestone shippable.

## M0 — Repo & Foundation
- [x] Git repo initialized, remote `origin` → github.com/d41vin/fair-share-daily
- [x] Docs reorganized under `docs/`
- [x] `AGENTS.md` / `CLAUDE.md` rules
- [x] Plan memory files
- [x] Project scaffold (package.json, tsconfig, vite, devvit.json, server/client split)
- [x] Dependencies installed, build green
- [x] First push to origin

## M1 — Geometry Core (pure TS, fully tested)
- [ ] `types.ts` canonical types (Vec2, Polygon, CutLine, Puzzle, RoundResult…)
- [x] `polygon.ts` shoelace area, centroid, winding, point-in-polygon, polylabel
- [x] `intersections.ts` segment-segment, segment-circle, segment-polygon
- [x] `clipper.ts` exact non-convex half-plane polygon split (multi-piece output)
- [x] `hough.ts` canonical (θ, ρ) encode/quantize/distance
- [x] `scorer.ts` rounds 1–5 exact scoring, piece alignment, sliver filter
- [x] `solver.ts` deterministic solvers per round type
- [x] `cluster.ts` / `consensus.ts` heatmap clustering + circular median consensus
- [x] `tests/geometry.test.ts` 50+ cases, area conservation `< 1e-6`
- [x] `tests/heatmap.test.ts`

## M2 — Puzzle Content
- [ ] Shape library (7 themes, non-convex silhouettes)
- [ ] `tools/generate-puzzles.ts` solver-verified pack generator
- [ ] `tools/verify-packs.ts` CI gate (all rounds solvable ≥ target, multi-strategy rounds)
- [ ] `dailyPacks.json` shipped bank (60 packs target, minimum 14)
- [ ] Runtime fallback pack rotation

## M3 — Server & Redis
- [ ] `redisStore.ts` key schema, pipelines, leaderboard, Hough heatmap ops
- [ ] Bootstrap / submit-round / complete-daily / sync-guest-run
- [ ] Share-comment, subscribe, flair, archive, UGC routes
- [ ] Cron daily-post, onPostDelete cleanup, demo seeder
- [ ] `@devvit/test` integration suite

## M4 — Client Game
- [ ] App shell + design tokens + fonts
- [ ] TabletopCanvas renderer (high-DPI, themes, toppings, pillars, fragiles)
- [ ] Touch slicing ergonomics (offset sightline, loupe, undo/reset, guards)
- [ ] 5-round play loop, piece-separation animation, score reveals
- [ ] Heatmap overlay + strategy copy
- [ ] Procedural Web Audio (mute-safe)

## M5 — Reddit Surface
- [ ] Inline splash card (`default` entrypoint, zero scroll)
- [ ] Expanded-mode launch (`requestExpandedMode`)
- [ ] Single-screen End Card (score, medal, streak, share, join, archive)
- [ ] Guest flow (localStorage + showLoginPrompt + sync)
- [ ] Archive drawer

## M6 — UGC Sculptor
- [ ] Editor entrypoint, polygon sculptor, token placement
- [ ] Live solver gate, publish flow, rate limits
- [ ] UGC post playable end-to-end

## M7 — Demo, Polish, Submission
- [ ] Demo subreddit seeded (5 daily + 2 UGC posts + heatmaps)
- [ ] Mobile / logged-out / narrow-viewport audit
- [ ] Anti-AI-slop audit
- [ ] README, submission assets, optional demo video
- [ ] Devpost submission checklist (user drives final submit)

## Backlog (P1/P2, after core)
- [ ] Devvit Journeys instrumentation
- [ ] Flair progression sync
- [ ] Leaderboard drawer
- [ ] Practice replay
- [ ] "Show Optimal Cut" reveal
- [ ] Mod reset-demo endpoint
- [ ] 60 full packs (if shipped bank smaller at first)
