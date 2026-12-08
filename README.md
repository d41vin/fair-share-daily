# Fair Share

A daily slicing game for Reddit, built on Devvit Web.

Slice 5 illustrated tabletop artifacts under escalating fair-division constraints (equal area, topping parity, obstacle avoidance, exact ratios, fragile pieces), then compare your cuts against a live heatmap of how all of Reddit sliced the same board.

Built for Reddit's Game of the Day Hackathon 2026.

## Playing

- Inline Reddit post card → tap to expand → 5 rounds, one session per day.
- Round 5 is the Reddit Split: cut a subjective board and get scored against the crowd consensus.

## Development

Requires Node 24.18+.

```bash
npm install
npm run build
npm test
```

Devvit commands (requires `npx devvit login`):

```bash
npm run dev        # devvit playtest against a test subreddit
npm run upload     # upload a private version
```

See `docs/specs/` for the full game design, UX, and architecture specifications, and `docs/plan/` for current build status.
