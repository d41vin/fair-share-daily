# S01b Report — Demo Seeder & Real UGC Create

**Builder:** subagent · **Reviewed/committed by:** orchestrator
**Status:** complete, server tests green, typecheck clean

## Files changed

Created:

- `src/server/services/demoSeeder.ts` — deterministic seeder, reset, sample cast, hand-authored UGC puzzles
- `src/server/services/demoSeeder.test.ts` — full seed + idempotency, reset-only-demo
- `docs/plan/briefs/S01b-report.md` — this report

Modified:

- `src/server/services/redisStore.ts` — added `purgeDemoState(demoUserIds)` (deletes `meta:demo_seeded` + sample players' profile/cache keys)
- `src/server/routes/internal.ts` — `InternalReddit.submitComment`; real `/internal/menu/seed-demo`; new `/internal/menu/reset-demo`
- `src/server/routes/ugc.ts` — real `POST /api/ugc/create` (zod body, rate limit, solver gate, post creation, Redis persistence)
- `src/server/routes/ugc.test.ts` — replaced the 501 test with the publish flow suite
- `src/server/routes/internal.test.ts` — seed-demo stub test replaced by a reset-demo no-op test; failing Reddit fake gained `submitComment`
- `src/server/index.ts` — `createUgcRouter({ store, context, reddit, now })`
- `devvit.json` — added the mod-only "Reset Demo Data (Hackathon)" menu item (brief allowed this edit; same menu-item shape as the existing entries)

Nothing was deleted. `src/client/**`, `src/shared/**`, `docs/specs/**`, `package.json` untouched.

## Tests run

- `npx vitest run src/server` → **7 files, 55 tests passed** (was 47; +7 UGC, +2 demo seeder, seed-demo stub replaced by reset test).
- `npx tsc --build tools/tsconfig.server.json --force` → clean.
- No `devvit` CLI command was run; no publish/upload.

The full seed test runs the real solver 27 times (~6 s) and is given a 120 s timeout. All other tests are fast.

## What was delivered

### `/internal/menu/seed-demo` (moderator only)

- Idempotent on `meta:demo_seeded`; a second click is a neutral toast and creates nothing.
- Seeded PRNG: `mulberry32(20261208)` from `src/shared/rng.ts`.
- `latestDay = max(dayCounter, 5)`, seeds days `latestDay-4 .. latestDay` via the injected `getDailyPack`, so five consecutive days = five distinct themes. The `meta:day_counter` is advanced to `latestDay` when it was lower, so a later real daily post continues after the demo instead of duplicating #1.
- Each daily post: real `submitCustomPost` (entry `default`, `postData` with kind/day/pack/theme), Redis post meta with `isSeededDemo: true`, `archive:daily` entry, five rounds of crowd heatmap, 10-row leaderboard. The latest day's title carries "· Today's Cut".
- 2 UGC posts from hand-authored simple specs (`The Impossible Croissant`, `Twin-Pillar Courtyard`), each first checked by `validateUgcSpec`, then posted, stored as a `UgcSpec`, heatmapped and indexed in `archive:ugc`.
- Heatmaps: 48 simulated players per round (34 aiming near solver strategies, 14 messy tail). Strategies come from the real `solveRound` (`restarts: 3`, `maxEvals: 150`, seed 20261208); cuts are Gaussian-jittered (`theta σ 0.03·spread`, `rho σ 0.04·radius·spread`) and written as exact `toHoughBin(...).key` increments through the store.
- Sample leaderboard uses clearly-labelled `u/playtest_carver_01..10` handles under `demo:` user ids (cannot collide with real Reddit ids), with sample profiles and sorted-set scores.
- One spoiler-free sample comment on the main (#latest) demo post (`runAs: 'APP'`), explicitly labelled as seeded demo data; it never mentions cuts, theta or rho.
- Failures are caught per post/round/comment and returned in `outcome.failures`; the toast reports how many items failed. `meta:demo_seeded` is marked when at least one post was created (a fully failed run stays unmarked so a plain retry works); a partial run is meant to be Reset + re-seeded.

### `/internal/menu/reset-demo` (moderator only)

- Scans both archives and calls `purgePost` only for posts whose meta has `isSeededDemo: true` (post meta, spec, heatmaps, scores, play keys, archive entries).
- Then `purgeDemoState` removes `meta:demo_seeded` and the sample players' profile/username-cache keys.
- Real posts, real profiles, day counter and daily locks are untouched.

### `POST /api/ugc/create`

- Guests: `401 { code: 'login_required' }`.
- zod body: `title` (then `sanitizeTitle`), `themeId`, `mode` (round kind), `shapes` (polygons, 3–64 points), `items` (BoardItem, max 8), `creatorCuts` (1–3 cut lines). Field-path error messages, `code: 'invalid_body'`.
- Round rebuilt from fixed templates (cut budget and targets per kind); `reddit_split` gets `priorCut = computePriorCut(...)`.
- Rate limit `ratelimit:ugc:{userId}:{ymd}` (3/day) is consumed **before** the solver so a logged-in user cannot spam solves; 429 when exhausted.
- `validateUgcSpec` is the acceptance gate (400 `invalid_puzzle`, with `solverScore` when available).
- Creator cuts become `round.parCuts`/`spec.parCut` only when they re-score ≥ 95 with no invalid cuts.
- `reddit.submitCustomPost` uses the installed signature (`subredditName`, `title`, `entry`, `postData`, `textFallback`, `runAs: 'USER'`, `userGeneratedContent`), title `[Community Cut] {title}`.
- Persists post meta, UGC spec, the creator's Hough bins for round 1, and `archive:ugc`; returns `{ postId, postUrl }`. Reddit failure → 502 `reddit_failed`; Redis failure after creation → purge best effort + 500 `server_error`.

## Decisions / notes

1. **Day counter minimum.** A fresh subreddit has counter 0; seeding days -4..0 would produce nonsense titles. Clamped to `max(counter, 5)` (the architecture spec's #1..#5) and the counter is advanced. Reset does not roll the counter back.
2. **Partial seed runs are marked.** Per-item failures are reported, but the marker is set once any post exists to avoid duplicate posts on retry; the moderator path is Reset Demo → Seed Demo. A run that created nothing stays unmarked.
3. **Sample comment cleanup.** The comment id is not stored, so Reset Demo removes Redis demo keys only; the Reddit comment itself stays in the thread.
4. **No sticky call.** The real Post has `sticky()`, but the internal Reddit boundary does not expose it; "Today's Cut" is marked in the title instead.
5. **UGC authoring.** `runAs: 'USER'` + `userGeneratedContent` follows the installed type docs; the post is authored by the submitting user.

## What remains

- `devvit playtest` end-to-end on desktop + mobile (seed/reset menus, UGC editor → publish → play).
- Optional: sticky the main demo post, delete the sample comment on reset (needs comment id + delete boundary).
- Optional: per-item resume markers so a partial seed can continue instead of Reset + reseed.
- Existing open items from S01: play-record Hash vs String(JSON) sign-off, guest heatmap spam lock, archive N+1 reads.
