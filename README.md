# Fair Share

A daily fair-division slicing game for Reddit, built on **Devvit Web**.

Slice five illustrated tabletop artifacts under escalating constraints, then see how your cuts compare to everyone else's. One board a day, the same board for all of Reddit.

## How to play

Each day is a five-round pack, roughly 90 seconds:

1. **The Ham-Sandwich Cut** · one cut, equal halves *and* equal toppings.
2. **The Pillar Cut** · two cuts, three equal rooms, avoid the stone pillars.
3. **The Unequal Heirs** · two cuts, exact custom shares, each treasure in its assigned share.
4. **The Master Portion** · three cuts, four equal portions, one garnish each, protect the fragile centerpiece.
5. **The Reddit Split** · one cut on a subjective board, scored against the crowd's consensus.

No tutorials, no login wall. Inline Reddit card → tap to expand → slice with your thumb (a lifted sightline plus a corner loupe keep your finger off the blade). After every round, a translucent cobalt heatmap shows where Reddit placed its cuts, and the end card gives you a spoiler-free score card to share.

## Tech stack

- **TypeScript** everywhere, strict, with one pure shared module for geometry, scoring, solver, and Hough math used by client, server, and content tools.
- **Client:** React 19 + Vite 8, custom CSS design tokens (no UI framework), high-DPI **Canvas2D** tabletop renderer, procedural Web Audio foley (zero audio assets).
- **Server:** Node 24 + **Hono**, bundled to CommonJS for the Devvit runtime.
- **Platform:** Devvit Web `0.15.x` (`@devvit/web`), Devvit **Redis** for all persistence, Reddit API for comments, flair, and subreddit actions.
- **Testing:** Vitest, `@devvit/test` for server integration.
- **No external fetch at runtime:** fonts, puzzles, and art are all bundled.

## Repo layout

```
src/shared/    geometry, scoring, solver, heatmap math, types, content data
src/client/    splash (inline), game (expanded), editor (UGC sculptor), renderers
src/server/    Hono routes, Redis store, scheduler/triggers, flair
tools/         puzzle generation and verification scripts
docs/specs/    full game design, UX, architecture, and build plan
docs/plan/     living build state: STATUS, MASTER, DECISIONS, REVIEW
```

## Development

Requires Node 24.18+.

```bash
npm install
npm test          # vitest
npm run typecheck # tsc --build
npm run build     # vite build (client + CJS server)
```

Devvit commands (requires `npx devvit login`):

```bash
npm run dev       # devvit playtest (auto-creates a dev subreddit if needed)
npm run upload    # upload a private version (never publish for the hackathon)
```

## Fonts

Fraunces, Plus Jakarta Sans, and JetBrains Mono are self-hosted latin subsets, licensed under the SIL Open Font License 1.1.

## Hackathon

Built for Reddit's Game of the Day Hackathon 2026. The app stays private/unpublished; judging happens on a public demo post in a test subreddit.
