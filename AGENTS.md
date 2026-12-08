# Fair Share — Agent Rules

Applies to every agent (orchestrator, builder, reviewer) working in this repo.

## Working Style

1. **No timeline thinking.** Do not plan around hours, deadlines, or "what fits today". Work in priority order and keep building until the work is done or the user stops it. Deadline logistics belong to the user.
2. **Facts over assumptions.** Never trust a platform claim from a spec file or memory. Verify against, in order: `node_modules/@devvit/*` type definitions, `https://developers.reddit.com/schema/config-file.v1.json`, `https://developers.reddit.com/docs`, or the installed CLI (`npx devvit --help`).
3. **Server-authoritative.** Never trust client-submitted scores, cuts, or geometry. Recompute everything on the server.
4. **One work package at a time, per file set.** A subagent owns the files listed in its brief. If two packages touch the same file, serialize them.
5. **Builder never grades its own work.** The orchestrator reviews every diff and runs the gates before a commit. Big gates may get a second independent reviewer subagent.
6. **Commit after every approved package, push after every commit.** Small, green, reversible commits. If push fails, keep committing locally and note it in `docs/plan/STATUS.md`.
7. **Checkpoint memory on disk, not in chat.** Update `docs/plan/STATUS.md` after every package. A fresh session must be able to resume from `AGENTS.md` + `docs/plan/STATUS.md` alone.

## File Safety

8. **Never delete a file.** Not docs, not source, not scratch. If something should be removed, record it in `docs/plan/STATUS.md` under "Deletion candidates" and leave it in place for the user to decide.
9. **Docs are part of the repo.** `docs/` is committed and pushed like source code. Never gitignore it.
10. **Never commit secrets.** No tokens, cookies, `.devvit/` auth state, or `.env` files.

## Devvit Platform Rules (verified against 0.15.x docs/schema)

11. Target **Devvit Web 0.15.x**: `@devvit/web/client`, `@devvit/web/server`, `devvit.json` schema v1. `@devvit/public-api` / `blocks` are legacy-deprecated; do not build on them.
12. **Server bundle must be CommonJS** (e.g. `dist/server/index.cjs`). ESM is not supported by the Devvit server runtime.
13. `post.entrypoints` must include `default`; `inline` is deprecated and has no effect. Inline mode gets taps only: no scroll traps, no drag gestures. All slicing happens in expanded mode via `requestExpandedMode(event, 'game')` called synchronously in the click handler.
14. For Reddit API calls as the user, set `permissions.reddit.scope` to `"user"`. `permissions.reddit.asUser` is deprecated.
15. Every trigger endpoint must start with `/internal/`. Include `onPostDelete` cleanup for all per-post Redis keys (Devvit Rules / data deletion).
16. **Zero external fetch at runtime.** No CDN fonts, no external APIs, no image hosts. Bundle fonts and all content in the app.
17. **Never run `devvit publish`.** Hackathon builds stay private: `devvit playtest` / `devvit upload` only.
18. Use `context.postId`, `context.userId`, `context.subredditName` on the server; handle logged-out users (`userId` may be undefined) with local guest play.

## Visual Rules

19. Follow `docs/specs/fair-share-ux-and-visual-spec.md`: warm editorial risograph tabletop identity. No dark-slate + neon-purple gradients, no glassmorphism, no emoji-stuffed buttons, no walls of onboarding text.
20. Mobile first: 375px–414px viewports, `touch-action: none` on the slicing canvas, 24px horizontal safe inset, 48px minimum touch targets, zero scrolling during active play.
