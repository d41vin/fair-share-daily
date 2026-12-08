# S01 Report — Devvit Server & Redis Layer

**Builder:** subagent · **Reviewed/committed by:** orchestrator
**Status:** complete, tests green, nothing committed (orchestrator owns git)

## Files changed

Created:

- `src/server/services/redisStore.ts` — key schema, typed record helpers, leaderboard/heatmap ops, per-post purge
- `src/server/services/flairService.ts` — tier ladder + best-effort `setUserFlair`
- `src/server/routes/game.ts` — bootstrap, submit-round, complete-daily, sync-guest-run, archive, crowd heatmap math, fallback daily pack
- `src/server/routes/social.ts` — share-comment, subscribe
- `src/server/routes/ugc.ts` — UGC create (501 until sculptor validation)
- `src/server/routes/internal.ts` — menu, triggers, scheduler (rewritten in place; not split, which the brief allowed)
- `src/server/index.ts` — route wiring
- Tests: `src/server/services/redisStore.test.ts`, `src/server/services/flairService.test.ts`, `src/server/routes/game.test.ts`, `src/server/routes/social.test.ts`, `src/server/routes/internal.test.ts`, `src/server/routes/ugc.test.ts`
- This report.

Nothing was deleted. `docs/`, `src/shared/**`, `src/client/**`, `package.json` and `devvit.json` were not touched.

## Tests run

- `npx vitest run src/server` → **6 files, 47 tests passed** (13 redisStore, 5 flairService, 15 game, 6 social, 7 internal, 1 ugc).
- `npx tsc --build tools/tsconfig.server.json` → clean for `src/server/**` when I finished the package.
- **Cross-package note:** while I was finishing, another builder added `src/shared/data/*` and `tools/*`. A later typecheck run now reports `TS6307` (`dailyPacks.json` not in the shared project file list) and `TS6133` (`checkPar` unused) in `src/shared/data/packs.ts` — not my files, and I did not touch them. Re-run the gate after that package lands.
- No `devvit` CLI command was run (no login); no publish/upload.

`@devvit/test` (`createDevvitTest`) works with no live Reddit connection: it supplies the in-memory ioredis Redis mock, Reddit plugin mocks, scheduler settings and a request context. Tests use the real Devvit Redis client and, where useful, the real Reddit client (daily post creation); flair/share use a small recording fake because the harness does not implement those Reddit endpoints.

## API delivered

Client routes:

- `GET /api/bootstrap` — post meta, all rounds with `parCuts` stripped, user state, locked-round reveals, inline heatmap summary + top 3 players.
- `POST /api/submit-round` — server re-score, 400 on malformed cuts / pillar / fragile violations, idempotent round locking, Hough `hIncrBy`, consensus/clusters/par cuts on lock.
- `POST /api/complete-daily` — 401 for guests, requires all rounds, composite + tie-break `zAdd`, play count, streak, flair best-effort, rank/top 10; idempotent on retries.
- `POST /api/sync-guest-run` — replays saved rounds through the same verifier/locker, then completes; returns `syncedRounds`.
- `GET /api/archive` — latest 14 daily + 14 UGC from the sorted-set indexes with completion state.
- `GET /api/health` (kept).

Social / UGC:

- `POST /api/share-comment` — spoiler-free card that always includes `u/username`, duplicate guard, claim released on Reddit failure.
- `POST /api/subscribe` — `subscribeToCurrentSubreddit()` + `subscribed` flag in the profile.
- `POST /api/ugc/create` — honest `501` with a clean message; no fake success.

Internal (paths match `devvit.json`):

- `/internal/triggers/on-app-install` — acknowledges.
- `/internal/triggers/on-post-delete` — full purge: post meta, UGC spec, `hm:r1..r5`, scores, play-users hash, every per-player play key, and both archive sorted sets.
- `/internal/menu/post-daily` and `/internal/scheduler/daily-post` — shared idempotent daily post creation (UTC-day lock, per-day counter, archive + post meta).
- `/internal/menu/seed-demo` — honest stub toast; leaves `meta:demo_seeded` unset.

## Decisions

1. **Play record is a Hash, not a String(JSON).** `post:{postId}:plays:{userId}` keeps every field the spec lists (`r0..r4` as JSON, `completed`, `composite`, `completedAt`, `sharedComment`) but as hash fields. Reason: the installed Devvit Redis subset has no atomic JSON operation, and `HSETNX` is what makes round locking, completion and share truly one-shot under concurrency. Same key name, same data. Easy to revert to String(JSON) + WATCH/MULTI if the orchestrator prefers exact spec typing.
2. **Two extension keys**, both documented in the store:
   - `meta:daily_locks` (Hash) — per-UTC-day `HSETNX` lock so cron and the moderator menu cannot double-create today's post.
   - `meta:demo_seeded` (String) — mentioned in spec §6 but absent from the §3.4 table.
3. **`post:{postId}:play_users` is a Hash** (`userId → "1"`) because this Redis subset exposes no Set commands; the spec explicitly allows "Set / Hash". It is what makes `onPostDelete` purge possible without `KEYS`/`SCAN`.
4. **Fallback daily pack lives in `routes/game.ts`.** M2 (`src/shared/data/dailyPacks.json`) does not exist yet, so a deterministic 5-round pack per day number is generated locally to keep posts and bootstrap in sync. Swap `fallbackDailyPack` for the shipped bank when M2 lands.
5. **Round 5 consensus is computed server-side** (weighted circular mean on doubled angle + weighted median offset, prior weight 6, "Split Verdict" when a second faction exceeds 30%). `src/shared/heatmap/consensus.ts` does not exist yet; when it does, the server should call it instead of the local math.
6. **Composite score** = mean of the five round scores rounded to 0.1. Tie-break = rounded sum of area scores (always < 1000, fits `composite * 1000 + tieBreak`).
7. **Streak**: same day is idempotent, previous day increments, a gap resets to 1; `bestStreak` is a high-water mark.
8. **Guests** submit and receive the live heatmap but are not persisted (per spec); no synthetic guest identity is stored. Logged-out users never throw.
9. **Percentile** in submit-round is the player's daily leaderboard percentile (`null` before they have a score); complete-daily reports it from the final rank.
10. **UGC create / demo seed are deliberately not faked** (501 / neutral toast) until the sculptor validation and deterministic seeder exist.

## Unresolved questions

- **M2 pack bank:** `src/shared/data/packs.ts` appeared during this package. The fallback pack in `game.ts` must be swapped for the shared loader by whoever owns that file; `ensureDailyPost` and bootstrap both need the same source.
- **Play-record type deviation** (Hash vs String JSON) needs orchestrator sign-off.
- **Demo seeder:** still to build (deterministic 5 daily + 2 UGC posts, N=48 heatmaps per round, sample leaderboard, sample comment). The endpoint currently only reports that.
- **UGC sculptor:** server-side polygon/item validation, solver gate, rate limit wiring and `submitCustomPost` publish flow remain (rate-limit helper is already implemented and tested).
- **Guest heatmap spam:** guests can resubmit and increment bins repeatedly; an optional `loid`-based guest lock is a future improvement.
- **Client contract:** the DTOs are defined in the server route files; `src/client/lib/api.ts` (M4) must mirror them.
- **Archive reads** are N+1 per entry; fine at 14+14, could be pipelined later.
- **Flair** depends on moderator permissions and is best-effort by design; failures are logged, never fatal.
