# Fair Share — Decision Log

## ADR-001: Repo root is this folder
The existing folder holds the specs; initialize git here instead of a nested project dir. Docs move into `docs/` but stay in history.

## ADR-002: Docs are committed, never gitignored
Specs, research notes, and the living plan (`docs/plan/`) are the project's long-term memory. They are pushed with the code. Only build artifacts and secrets are ignored.

## ADR-003: Tech stack
- **Language:** TypeScript (strict) everywhere.
- **Client:** React 19 + Vite, custom CSS (design tokens; no Tailwind), Canvas2D for the game board and theme art. No game engine (Phaser/Three) — the game is custom 2D geometry and editorial illustration; a general engine adds weight without value.
- **Server:** Node 24 + Express (Devvit-documented default), bundled to CommonJS.
- **Validation/scoring:** one pure TS shared module used by client, server, and content tools.
- **Tests:** Vitest; `@devvit/test` for server integration where available.
- **Data:** Devvit Redis only. No external services, no external fetch at runtime.
- **Devvit CLI:** local dev dependency `devvit@0.15.x`.

## ADR-004: No timeline-driven scope cuts
The user owns deadline logistics. The build proceeds in priority order (P0 core → P1 → P2) and always stops at a shippable checkpoint. No "cut for time" decisions inside the repo.

## ADR-005: Specs are research, not truth
The 4 spec files were produced by a research agent. Platform claims are re-verified against `@devvit/web` type definitions, the official JSON schema, and developers.reddit.com docs before implementation. Known corrections so far:
- `permissions.reddit.asUser` is deprecated → use `scope: "user"`.
- `blocks` / `@devvit/public-api` are deprecated but still supported in 0.15.
- `inline` entrypoint flag is deprecated/no-op.

## ADR-006: Never delete files
Agents must not delete anything. Cleanup candidates are listed in `docs/plan/STATUS.md` for the user to action.

## ADR-007: Orchestrator + builder subagents
The main session owns plan/docs/git/review. Builders are subagents with fresh context and explicit file ownership. The orchestrator reviews every diff and runs the gates before committing. Same-file work is serialized; disjoint packages run in parallel.

## ADR-008: Play records are Redis hashes
`post:{postId}:plays:{userId}` stores fields (`r0..r4`, `completed`, `composite`, `completedAt`, `sharedComment`) as a Redis Hash rather than a JSON string. The installed Redis subset has no atomic JSON operation, and `HSETNX` gives one-shot round locking, completion, and share claims under concurrency. Same key name and data as the spec; approved from the S01 report.

