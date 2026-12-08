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
- [x] Types, polygon math, polylabel, point-in-polygon, simplicity check
- [x] Obstacle intersections
- [x] Exact non-convex half-plane clipper (multi-piece output)
- [x] Canonical Hough encoding/quantization/distance
- [x] Exact round scorer (rounds 1–5, piece alignment, sliver filter)
- [x] Deterministic multi-strategy solver
- [x] Heatmap clustering + circular-median crowd consensus
- [x] Geometry + heatmap test suites incl. 250-case fuzz

## M2 — Puzzle Content
- [x] 7-theme parametric shape library (28 families)
- [x] Theme metadata
- [x] Solver-verified pack generator
- [x] Verifier CI gate
- [x] Shipped daily bank (21 packs / 105 rounds; 60-pack scale verified)
- [x] Runtime wrap + weekday-theme rotation

## M3 — Server & Redis
- [x] Redis store with full key schema, no KEYS/SCAN
- [x] Bootstrap / submit-round / complete-daily / sync-guest-run
- [x] Share-comment, subscribe, flair, archive, UGC create
- [x] Cron daily-post, onPostDelete cleanup, demo seeder + reset
- [x] `@devvit/test` integration suite

## M4 — Client Game
- [x] Design tokens + self-hosted fonts
- [x] Tabletop renderer + 7 themes + heatmap renderer
- [x] Touch slicing (offset sightline, loupe, guards, undo/reset, confirm mode)
- [x] 5-round play loop + reveal sheet + piece/scores display
- [x] Live crowd heatmap + consensus on reveal
- [x] Procedural Web Audio (mute-safe)

## M5 — Reddit Surface
- [x] Inline splash card (zero scroll)
- [x] Expanded-mode launch
- [x] Single-screen End Card (score, medal, streak, share, join, past days)
- [x] Guest flow (localStorage + login prompt + sync)
- [x] Archive drawer
- [~] Leaderboard view (server returns top 10; no dedicated drawer yet)

## M6 — UGC Sculptor
- [x] Editor entrypoint, theme/shape picker, rule selector, token placement
- [x] Live solver gate
- [x] Server publish flow + rate limit + validation
- [~] UGC post playable end-to-end (supported by the round-list shell; needs playtest)

## M7 — Demo, Polish, Submission
- [~] Demo seeder implemented; demo subreddit not yet seeded
- [!] `devvit playtest` end-to-end (blocked: app registration needs a one-time browser step)
- [ ] Mobile / logged-out / narrow-viewport audit on real Reddit
- [~] Anti-AI-slop audit (visual system in place; needs eyes on device)
- [x] README
- [x] Submission runbook
- [ ] Optional < 60s demo video
- [ ] Devpost submission (user drives)

## Backlog (P1/P2)
- [ ] Devvit Journeys instrumentation
- [ ] Practice replay
- [ ] 60 full packs
- [ ] Sticky demo post / sample-comment cleanup on reset
- [ ] Guest heatmap spam lock (loid)
