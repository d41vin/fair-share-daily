# Fair Share — Status

> Single source of truth for resuming work. Update after every approved package.

## Now
- Milestone: **M0 — Repo & Foundation**
- Package: project scaffold + dependency install
- Started: initial setup

## Done
- Read and reviewed all 5 specification files.
- Verified Devvit docs/schema are real and current (0.15.x, CLI 0.15.7).
- Git repo initialized in this folder, `main` branch, remote `origin` set to `https://github.com/d41vin/fair-share-daily.git`.
- Docs reorganized: `docs/specs/` (4 specs), `docs/research/Qualia.md`.
- `AGENTS.md`, `CLAUDE.md`, `README.md`, `.gitignore`, plan memory files.

## Blocked
- **GitHub push**: credentials not yet verified on this machine. Commits bank locally until resolved.
- **Devvit login**: requires user browser OAuth (`npx devvit login`). Needed for playtest/upload only, not for local build/tests.
- **Demo subreddit**: `devvit playtest` auto-creates one, or user provides one (<200 subscribers, mod).

## Next Packages
1. Scaffold package.json / tsconfig / vite / devvit.json, install deps, verify build.
2. M1 geometry core (can run in parallel with scaffold work on disjoint files).
3. Fetch and bundle font subsets.

## Deletion Candidates
(none)
