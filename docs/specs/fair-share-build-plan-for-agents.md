# Fair Share — 6-Day Agentic Build Plan (Claude Code & Codex)

**Deadline:** December 8, 2026 @ 6:00 PM PST (December 9, 2026 @ 10:00 AM GMT+8)  
**Spec Inputs (Hand All 4 Files to Claude Code / Codex):**
1. `fair-share-game-design-spec.md` (Mechanics, 5-round escalation, exact scoring math, solver rules)
2. `fair-share-ux-and-visual-spec.md` (Editorial risograph palette, mobile 375px–414px ergonomics, sightline/loupe, Web Audio)
3. `fair-share-devvit-architecture-spec.md` (Devvit Web 0.15.x `devvit.json`, Redis Hough heatmaps, REST API, demo seeder)
4. `fair-share-build-plan-for-agents.md` (This file: phased execution order, agent guardrails, verification gates)

---

## 1. Non-Negotiable Agent Guardrails (Copy into `CLAUDE.md` / `AGENTS.md`)

Paste this block into the root `CLAUDE.md` (and/or `AGENTS.md`) before starting code generation:

```markdown
# Fair Share Engineering Rules
1. DEVVIT 0.15.x ONLY: Use `@devvit/web/client`, `@devvit/web/server`, `@devvit/analytics`, and `devvit.json` schema v1. NEVER import `@devvit/public-api` or use deprecated `Blocks`, `inline: true`, `useWebView`, or `addWebViewModeListener`.
2. CJS SERVER OUTPUT: Bundle `src/server/index.ts` to CommonJS (`dist/server/index.cjs`). Never emit ESM for the Devvit server runtime.
3. ZERO EXTERNAL FETCH: Do not call any external HTTP APIs, CDN fonts, or image hosts. Bundle `.woff2` fonts in `src/client/public/fonts/` and all 60 daily packs in `src/shared/data/dailyPacks.json`.
4. ANTI-AI-SLOP UI: Strictly follow `fair-share-ux-and-visual-spec.md`. Warm linen `#F6F1E7`, crisp `#1F2421` ink borders, hard print shadows, Fraunces + Plus Jakarta Sans + JetBrains Mono. NO dark-slate `#0f172a` backgrounds, NO purple/cyan neon gradients, NO walls of text.
5. ZERO INLINE SCROLL TRAPS: `splash.html` (`default` entry point) must have `overflow: hidden`, zero drag/swipe listeners, and open expanded mode synchronously inside `onClick` via `requestExpandedMode(e.nativeEvent, 'game')`.
6. EXACT NON-CONVEX GEOMETRY: Never use convex-only Sutherland-Hodgman for polygon splitting. Implement exact non-convex half-plane polygon splitting in `src/shared/geometry/clipper.ts` and verify area conservation (`< 1e-6`) across all tests.
7. SERVER-AUTHORITATIVE SCORING: Never trust client-submitted scores. Recompute all round scores on the server before updating Redis heatmaps, streaks, or leaderboards.
8. NEVER RUN `devvit publish`: Hackathon apps must stay uploaded/private and installed on a public test subreddit (<200 members).
```

---

## 2. Phased 6-Day Execution Plan (Parallelizable Across Codex & Claude Code)

### Phase 1 (Day 1) — Scaffold + Pure Geometry Engine + Solver *(Core Foundation)*
- **Track A (Scaffold):** Initialize fresh Devvit Web 0.15.3+ TypeScript + Vite + React 19 project (`npm create devvit@latest`), wire `devvit.json`, CJS server build (`esbuild` / `vite`), local fonts, and confirm `npm run dev` (`devvit playtest`) boots cleanly in a test subreddit.
- **Track B (Pure TS Geometry & Solver — ideal for Codex):**
  - Implement `src/shared/geometry/{polygon,clipper,intersections,hough,scorer,solver}.ts`.
  - Implement `src/shared/heatmap/{cluster,consensus}.ts`.
  - Write `tests/geometry.test.ts` (50+ tests: concave U-shapes splitting into 3 pieces, vertex-grazing cuts, 3-cut area conservation, pillar collision rejection, topping parity, Round 3 treasure matching, Round 5 `π`-periodic Hough distance & circular median).
- **Gate 1:** `npx vitest run tests/geometry.test.ts tests/heatmap.test.ts` passes 100% with `< 1e-6` area error.

### Phase 2 (Day 2) — 60-Day Verified Puzzle Bank + Server & Redis Layer
- **Track A (Content Generator):** Write `tools/generate-puzzles.ts` producing **60 handcrafted/procedural themed daily packs (300 puzzles across all 7 themes)** with distinct silhouettes, toppings, pillars, treasures, fragile items, and quirky Round 5 subjective boards. Run `tools/verify-packs.ts` proving every Rounds 1–4 puzzle has a verified solution `≥ 99.0%` AND Rounds 2–3 have `≥ 2` distinct geometric strategies.
- **Track B (Devvit Server + Redis):**
  - Implement `src/server/services/{redisStore,flairService,demoSeeder}.ts`.
  - Implement all `/api/*` and `/internal/*` routes including `daily-post` cron, `on-post-delete` Redis purge, `seed-demo` mod menu, and `/api/telemetry/*` Devvit Journeys forwarding.
  - Write `tests/server.test.ts` using `@devvit/test` + Vitest covering bootstrap, round lock idempotency, Hough heatmap accumulation, guest sync, UGC rate limiting, and `onPostDelete` cleanup.
- **Gate 2:** `tools/verify-packs.ts` passes 300/300 puzzles; `@devvit/test` suite passes 100%; Redis heatmap payload verified `< 4 KB` after simulating 5,000 cuts.

### Phase 3 (Day 3) — Tactile Tabletop Canvas, Mobile Ergonomics & Procedural Audio
- **Build `TabletopCanvas.tsx` + `themeRenderer.ts` + `heatmapRenderer.ts` + `synth.ts`:**
  - High-DPI (`devicePixelRatio`) Canvas2D rendering of all 7 editorial tabletop themes (subtle SVG paper texture, rich custom-drawn toppings, shaded pillars, glowing fragile centerpieces, theme-specific cut particles).
  - Full mobile touch ergonomics: `touch-action: none`, 24px horizontal safe inset, pointer capture, **52px thumb-offset precision sightline** (touch-only, auto-flip near top edge), **auto-corner 2.2× precision loupe**, short-stroke (`< 28px`) & exterior-crossing guard, pillar bounce-back, **1-tap `Undo Cut` / `Reset Round`**, optional `Confirm Before Slicing` lock toggle.
  - Critically damped spring piece-separation animation, `polylabel` percentage stamps, translucent cobalt **Live Crowd Cut Heatmap** overlay, and `Crowd Map` / `Optimal Cut` toggle pills.
  - Procedural Web Audio synth with mute toggle and 100% muted-play visual parity.
- **Gate 3:** Playtest all 5 rounds on desktop Chrome AND real iPhone/Android viewport (`375×667` / `390×844` via Reddit Mobile App playtest) — confirm zero scroll traps, zero thumb occlusion, crisp 60fps animation.

### Phase 4 (Day 4) — Inline Splash Card, Single-Screen End Card & UGC Sculptor
- **Build `splash.tsx` (`default` entry point):**
  - Zero-scroll tall inline card showing today's rendered Round 1 artifact, theme badge, live player count, streak/score preview for returning players, and synchronous `requestExpandedMode(e.nativeEvent, 'game')` / `'editor'`.
  - `window.focus` + `getWebViewMode()` refresh when closing expanded mode.
- **Build Single-Screen End Card & Archive Drawer:**
  - Daily Score, Medal, Streak, Percentile, interactive 5-round mini heatmap review strip, Round 5 Faction insight, 1-tap **Share Score to Comments**, **Join Subreddit**, **Build a Puzzle**, and **Leaderboard / Past Days** drawer.
  - Guest flow: `localStorage` persistence + `showLoginPrompt()` + automatic `/api/sync-guest-run` on reload.
- **Build `editor.tsx` (`editor` entry point — 15-Second UGC Puzzle Sculptor):**
  - Theme selector, polygon vertex sculptor (or preset silhouettes), token placement, live `< 400ms` solver verification badge (`Solvable 99.4% ✓`), and 1-tap publish as a new Interactive Post.
- **Gate 4:** Complete full end-to-end loop in `devvit playtest`: inline card → play 5 rounds → share comment → flair updates → create & publish a UGC puzzle → play that UGC post as a second account/logged-out guest.

### Phase 5 (Day 5) — Polish Pass, Stress Testing & Anti-AI-Slop Audit
Run a ruthless launch-readiness audit on desktop web AND Reddit mobile app:
- [ ] **3-Second First Impression:** Hand the demo post link to a friend (or test cold in incognito) — can they complete Round 1 in < 20 seconds without reading a single paragraph?
- [ ] **Zero Viewport Overflow:** Test `288px` narrow inline, `375×667` iPhone SE, `390×844` iPhone 15, `760×600` desktop modal, and fullscreen desktop. Zero scrollbars anywhere in inline or active play.
- [ ] **Logged-Out Test:** Open demo post in an incognito browser (logged out), complete all 5 rounds, click **Save Streak**, verify `showLoginPrompt()` triggers and state survives reload.
- [ ] **Error Resilience:** Disconnect/throttle network during submit → verify clean retry button with zero lost cuts.
- [ ] **Devvit Logs Clean:** Run `npx devvit logs r/<demo_sub> --since=1h` — confirm zero uncaught exceptions, zero dropped/malformed Journeys schema errors, and verified `onPostDelete` cleanup.

### Phase 6 (Day 6 — Buffer Day Before Dec 8, 6:00 PM PST) — Demo Seeding & Submission
1. Create a **public** demo subreddit with `< 200` members (e.g., `r/fairshare_demo`). *(If kept private, install `dr-admin-approve` so judges are admitted automatically.)*
2. Run `npx devvit upload` (do **NOT** run `devvit publish`).
3. Install the uploaded app on the demo subreddit via Developer Portal / CLI.
4. Click the moderator menu item **`Seed Demo Subreddit (Hackathon)`** once:
   - Verify 5 themed daily posts + 2 UGC posts appear,
   - Pin today's daily post (`Fair Share #5`) to the top of the subreddit,
   - Play through today's post yourself on your real account and share your score comment so the thread looks crisp and organic.
5. Write a concise, crystal-clear root **`README.md`** (game overview, how to play, controls, architecture, zero external fetch domains).
6. Record an optional **< 60-second screen-capture demo video** (inline card tap → 1-swipe Ham-Sandwich cut → piece separation + live Crowd Heatmap → Round 5 Reddit Split → 1-click comment share → UGC post creation).
7. Submit on Devpost (`redditgameofday2026.devpost.com`) **at least 6 hours before** December 8, 2026 @ 6:00 PM PST:
   - App listing URL (`developers.reddit.com/apps/fair-share-daily`),
   - Public demo subreddit + pinned Demo Post URL,
   - Clear feature summary + optional <1 min video,
   - Complete the optional **Developer Platform Feedback Survey** (eligible for 5 × $200 Feedback Awards).
