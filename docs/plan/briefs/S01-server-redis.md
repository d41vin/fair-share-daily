# S01 — Devvit Server & Redis Layer

**Owner:** builder subagent · **Reviewer:** orchestrator
**Repo root:** `C:\dev\devvit-hack`

Read first, in this order: `AGENTS.md`, `docs/specs/fair-share-devvit-architecture-spec.md`, `src/shared/types.ts`, `src/shared/geometry/scorer.ts`, `docs/plan/STATUS.md`.

## Mission
Implement the server-side data layer and HTTP API for Fair Share on Devvit Web 0.15.x.

## Ground truth
- `@devvit/web`, `@devvit/start`, `devvit` are installed at **0.15.7**. Read the real type definitions in `node_modules/@devvit/web` before using an API. Where the spec file conflicts with installed types or https://developers.reddit.com/docs, the types/docs win.
- `devvit.json` is already configured (entrypoints, triggers, scheduler, menu). Keep endpoint paths in sync with it.
- The shared scorer is already implemented and tested: use `scoreRound()` from `src/shared/geometry/scorer.ts` for authoritative validation. Never trust client scores.

## Own these files
- `src/server/services/redisStore.ts`
- `src/server/services/flairService.ts`
- `src/server/routes/game.ts`, `social.ts`, `ugc.ts`, and split `internal.ts` into `menu.ts` / `triggers.ts` / `scheduler.ts` if you prefer
- `src/server/index.ts` (wire routes)
- `src/server/**/*.test.ts`
- your report: `docs/plan/briefs/S01-report.md`

Do **not** touch: `src/shared/**`, `src/client/**`, `docs/specs/**`, `package.json` (if you believe a dependency is needed, report it instead), `devvit.json` unless an endpoint path genuinely must change (report it in your report).

## Deliverables
1. **redisStore**: every key from the architecture spec §3.4 with typed helpers, no `KEYS`/`SCAN`, pipelines where useful, and a per-post cleanup helper used by `onPostDelete`.
2. **Client API routes**:
   - `GET /api/bootstrap` (post meta, today's pack without hidden par, user state, inline preview data)
   - `POST /api/submit-round` (re-score server-side, reject pillar/fragile violations, `hIncrBy` Hough bins, idempotent round locking)
   - `POST /api/complete-daily` (composite score, streak, leaderboard, flair best-effort)
   - `POST /api/sync-guest-run`
   - `POST /api/share-comment` (spoiler-free card, includes `u/username`, duplicate guard)
   - `POST /api/subscribe`
   - `POST /api/ugc/create` (return `501` with a clean message until the sculptor's validation is wired; do not fake success)
   - `GET /api/archive`
3. **Internal endpoints**: `on-app-install`, `on-post-delete` (full Redis cleanup), `menu/post-daily` (idempotent daily post creation), `menu/seed-demo` (stub that returns a toast is acceptable; report what remains), `scheduler/daily-post`.
4. **Flair service**: best effort, wrapped in try/catch, never fails the main flow.
5. **Tests**: unit tests for pure store logic and route handlers with mocked Redis/Reddit where possible. Read `@devvit/test` types and use it only if it works without a live Reddit connection.

## Rules
- No `any`, no type casts, named exports, strict TS.
- Guests (`context.userId === undefined`) must be handled without throwing.
- Never delete files. Never run `devvit publish` or `devvit upload`.
- Run only your tests: `npx vitest run src/server`. Leave the full `tsc --build` gate to the orchestrator.
- Write `docs/plan/briefs/S01-report.md`: files changed, tests run/results, decisions, unresolved questions.
