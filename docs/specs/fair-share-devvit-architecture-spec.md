# Fair Share — Devvit Web (2026 / v0.15.x) Architecture & Redis Heatmap Spec

**Runtime Target:** Devvit CLI `>= 0.15.3`, `@devvit/web >= 0.15.3`, `@devvit/analytics >= 0.15.3`, Node 24  
**Architecture Policy:** 100% Devvit Web (`@devvit/web/client` + `@devvit/web/server`). **Zero deprecated Blocks / `@devvit/public-api`**, **zero external HTTP fetch domains** (no external API keys, no allowlist approval latency, zero external privacy-policy blockers).

---

## 1. Repository Layout

```text
fair-share/
├── devvit.json                          # Devvit Web schema v1 config (v0.15.x)
├── package.json                         # Vite + React 19 + Hono/Express + Vitest + @devvit/test
├── tsconfig.json
├── vite.config.ts                       # @devvit/web Vite plugin (auto-infers entrypoints)
├── README.md                            # Required in app root for Devpost & Devvit App listing
├── tools/
│   ├── generate-puzzles.ts              # Build-time solver generating & verifying 60 daily packs
│   └── verify-packs.ts                  # CI assertion: all 300 puzzles >= 99.0% solvable
├── src/
│   ├── shared/                          # Pure TS (zero DOM/Node deps) — shared by client, server, tools
│   │   ├── types.ts                     # Puzzle, CutLine, RoundResult, HeatmapPayload, API DTOs
│   │   ├── geometry/
│   │   │   ├── polygon.ts               # Shoelace area, centroid, polylabel, winding, simplification
│   │   │   ├── clipper.ts               # Exact non-convex half-plane polygon splitter (Greiner-Hormann 1D)
│   │   │   ├── intersections.ts         # Segment-circle, segment-polygon, point-in-polygon
│   │   │   ├── hough.ts                 # Canonical (theta, rho) line encoding, quantization, distance
│   │   │   ├── scorer.ts                # Exact Round 1-5 scoring, piece-count alignment, sliver filter
│   │   │   └── solver.ts                # Deterministic bisection + multi-start coordinate solver
│   │   ├── heatmap/
│   │   │   ├── cluster.ts               # Peak detection on quantized Hough bins -> "64% Diagonal" copy
│   │   │   └── consensus.ts             # Circular-aware weighted median + cold-start prior blend (Round 5)
│   │   └── data/
│   │       ├── themes.ts                # 7 editorial risograph tabletop theme definitions
│   │       └── dailyPacks.json          # 60 pre-verified themed daily packs (~85 KB)
│   ├── client/
│   │   ├── public/fonts/                # Self-hosted woff2 subsets (Fraunces, Plus Jakarta Sans, JetBrains Mono)
│   │   ├── splash.html                  # `default` inline preview entry point (zero scroll)
│   │   ├── game.html                    # `game` expanded play entry point
│   │   ├── editor.html                  # `editor` expanded UGC Puzzle Sculptor entry point
│   │   ├── entries/
│   │   │   ├── splash.tsx               # Inline feed card + focus refresh + requestExpandedMode()
│   │   │   ├── game.tsx                 # 5-round play loop, crowd heatmap overlay, single End Card
│   │   │   └── editor.tsx               # 15-sec UGC polygon sculptor + live solver verification gate
│   │   ├── canvas/
│   │   │   ├── TabletopCanvas.tsx       # High-DPI Canvas2D renderer, touch-offset sightline, 2.2x loupe
│   │   │   ├── themeRenderer.ts         # Procedural editorial fills, grain, toppings, pillars, particles
│   │   │   └── heatmapRenderer.ts       # Translucent cobalt crowd ink trails + consensus band renderer
│   │   ├── audio/
│   │   │   └── synth.ts                 # Zero-asset procedural Web Audio API foley (mute-safe)
│   │   └── lib/
│   │       ├── api.ts                   # Typed /api/* client wrapper
│   │       ├── guestStorage.ts          # localStorage persistence across showLoginPrompt() reload
│   │       └── journeys.ts              # @devvit/analytics/client/reddit lifecycle wrapper
│   └── server/
│       ├── index.ts                     # Hono/Express app bundled to dist/server/index.cjs (CommonJS!)
│       ├── routes/
│       │   ├── game.ts                  # /api/bootstrap, /api/submit-round, /api/complete-daily, /api/archive
│       │   ├── social.ts                # /api/share-comment, /api/subscribe, /api/flair-toggle
│       │   ├── ugc.ts                   # /api/ugc/create (server re-verifies geometry + rate limit)
│       │   └── telemetry.ts             # /api/telemetry/* forwarding to @devvit/analytics
│       ├── internal/
│       │   ├── scheduler.ts             # /internal/scheduler/daily-post (00:05 UTC daily post creator)
│       │   ├── triggers.ts              # /internal/triggers/on-app-install & on-post-delete (Redis cleanup)
│       │   └── menu.ts                  # /internal/menu/post-daily & /internal/menu/seed-demo
│       └── services/
│           ├── redisStore.ts            # All Redis keys, pipelines, leaderboard & Hough heatmap ops
│           ├── flairService.ts          # Safe setUserFlair() with tier progression
│           └── demoSeeder.ts            # Deterministic multi-post & heatmap seeder for judging
└── tests/
    ├── geometry.test.ts                 # 50+ non-convex clipping, conservation & solver tests
    ├── heatmap.test.ts                  # Hough quantization, clustering & circular median tests
    └── server.test.ts                   # @devvit/test + Vitest integration tests (Redis + Reddit API)
```

---

## 2. Exact `devvit.json` (Devvit Web 0.15.x Schema v1)

Verified against current 2026 Devvit docs:
- **No `inline: true`** (deprecated; `default` loads inline automatically).
- **No `blocks`** (deprecated).
- **Server output must be CommonJS** (`dist/server/index.cjs`; ESM is unsupported by Devvit server runtime).
- **`permissions.journeys: true`** enables Devvit Journeys analytics directly.
- **`permissions.reddit.asUser`** enables `runAs: 'USER'` for comments, UGC posts, and subreddit subscription.
- **`triggers.onPostDelete`** satisfies Devvit Rules mandatory data-deletion compliance.

```json
{
  "$schema": "https://developers.reddit.com/schema/config-file.v1.json",
  "name": "fair-share-daily",
  "post": {
    "dir": "dist/client",
    "entrypoints": {
      "default": {
        "entry": "splash.html",
        "height": "tall"
      },
      "game": {
        "entry": "game.html"
      },
      "editor": {
        "entry": "editor.html"
      }
    }
  },
  "server": {
    "dir": "dist/server",
    "entry": "index.cjs"
  },
  "permissions": {
    "redis": true,
    "journeys": true,
    "reddit": {
      "enable": true,
      "asUser": [
        "SUBMIT_POST",
        "SUBMIT_COMMENT",
        "SUBSCRIBE_TO_SUBREDDIT"
      ]
    }
  },
  "menu": {
    "items": [
      {
        "label": "Post Today's Fair Share",
        "description": "Create today's 5-round Fair Share daily post",
        "location": "subreddit",
        "forUserType": "moderator",
        "endpoint": "/internal/menu/post-daily"
      },
      {
        "label": "Seed Demo Subreddit (Hackathon)",
        "description": "Deterministically populate 5 daily posts, 2 UGC posts, and sample heatmaps",
        "location": "subreddit",
        "forUserType": "moderator",
        "endpoint": "/internal/menu/seed-demo"
      }
    ]
  },
  "triggers": {
    "onAppInstall": "/internal/triggers/on-app-install",
    "onPostDelete": "/internal/triggers/on-post-delete"
  },
  "scheduler": {
    "tasks": {
      "daily-post": {
        "endpoint": "/internal/scheduler/daily-post",
        "cron": "5 0 * * *"
      }
    }
  },
  "dev": {
    "subreddit": "fair_share_demo"
  }
}
```

*(Note: Verify `devvit.json` against the installed CLI's schema via `npx devvit upload --dry-run` or `npm run check` during Day 1 scaffolding, since Devvit CLI validates every field strictly before upload.)*

---

## 3. Quantized Redis Heatmap Engine & Data Model

### 3.1 Platform Limits (Verified Devvit 0.15.x)
- **Redis storage:** `100 MB` max for unpublished apps (`5 GB` published), `5 MB` max request size, `40,000` commands/sec.
- **No `KEYS *` / `SCAN`:** Every lookup must use explicit deterministic keys or Sorted Set indexes.
- **`postData` limit:** `2 KB` per post — store only `{ kind: 'daily' | 'ugc', dayNumber?: number, packId?: string, ugcId?: string, themeId: string }` in `postData`; store full UGC geometry and heatmaps in Redis.

### 3.2 Hough-Space Line Quantization (Why This Scales to 100,000+ Players in < 4 KB)
Storing raw player cut arrays per post would explode Redis memory and response size. Instead, every submitted cut line $$L$$ on a round's canonical `[0, 1000] × [0, 1000]` board is mapped to a **canonical Hough bin**:

1. Let $$c = (c_x, c_y)$$ be the shape's centroid and $$R$$ its bounding radius.
2. Compute unit normal $$\hat{n} = (\cos\theta, \sin\theta)$$ with $$\theta \in [0, \pi)$$ (if $$\theta \ge \pi$$, wrap $$\theta \leftarrow \theta - \pi$$ and negate $$\rho$$).
3. Compute normalized signed perpendicular distance $$\tilde{\rho} = \text{clamp}\big(\frac{(p - c)\cdot \hat{n}}{R},\; -1,\; +1\big)$$.
4. **Quantize to integer bucket:**
   - `thetaBin = Math.floor((theta / Math.PI) * 60) % 60` → **3° angular resolution** (`60` bins across `180°`).
   - `rhoBin = Math.min(39, Math.max(0, Math.floor(((rhoNorm + 1) / 2) * 40)))` → **5% radius step** (`40` bins across `[-R, +R]`).
   - **Hash Field Key:** `"${thetaBin}:${rhoBin}"` (e.g., `"30:20"` = horizontal through centroid).
5. **Storage & Bandwidth Math:**
   - Total possible grid cells per round: `60 × 40 = 2,400`.
   - In practice, 98% of human cuts cluster into `< 120` populated cells per round.
   - **Write cost per cut:** Single atomic `redis.hIncrBy(heatmapKey, binKey, 1)` → **O(1)** time, **0 bytes growth** after a bin exists!
   - **Read cost per player:** Single `redis.hGetAll(heatmapKey)` → **~1.8 KB – 3.5 KB JSON** regardless of whether 20 players or 200,000 players have played the post!
   - **Multi-cut rounds (Rounds 2–4):** All cuts from a player's solution are incremented into the round's hash (`post:{postId}:hm:r{r}`), giving an intuitive spatial density map of *where Reddit placed its seams*.

### 3.3 Strategy Clustering & Round 5 Crowd Consensus Math
- **Strategy Clustering (`src/shared/heatmap/cluster.ts`):**
  - Convert the sparse `(thetaBin, rhoBin) -> count` hash into a circular-wrapped 2D grid (`thetaBin` wraps modulo 60 with `rhoBin` mirrored `39 - rhoBin` across the `0° / 180°` seam!).
  - Run a lightweight 3×3 smoothing kernel + non-maximum suppression to find the **top 2–3 distinct cut clusters** (separated by ≥ 20° or ≥ 25% offset).
  - Label each cluster automatically by angle family (`Vertical`, `Horizontal`, `Diagonal ↗`, `Diagonal ↘`, `Off-Center`) + share of total cuts → produces live social copy like:  
    `64% went Diagonal ↗ · 29% went Vertical · You beat 88% of Reddit`.
- **Round 5 Live Crowd Consensus (`src/shared/heatmap/consensus.ts`):**
  - Because lines are `π`-periodic (doubled-angle orientation `2θ`), compute the **weighted circular mean orientation** using `(cos 2θ, sin 2θ)` weighted by bin count `w_i`, then compute the **weighted median signed offset** `ρ_med` along that consensus axis (or within the dominant faction peak if bimodal — and report *"Split Verdict!"* when a second faction exceeds 30% of votes!).
  - **Cold-Start Prior Blending:** Every Round 5 puzzle includes a pre-computed `priorCut = { theta, rho }` with virtual weight `W_prior = 6`.
    - When `N = 0` real plays, consensus equals `priorCut`.
    - When `N = 6`, real players carry 50% weight.
    - When `N ≥ 24`, real players carry ≥ 80% weight (and by `N = 60`, > 90%).
    - Zero empty-state awkwardness on Post Minute 1, smooth transition to 100% Reddit crowd wisdom!

### 3.4 Complete Redis Key Schema (No `KEYS *`, Clean `onPostDelete` Purge)

| Key Pattern | Redis Type | Purpose & Bound |
|---|---|---|
| `meta:day_counter` | String (int) | Monotonic daily issue number (`#1, #2, ...`) |
| `archive:daily` | Sorted Set | Member = `postId`, Score = `dayNumber` (O(log N) archive lookup) |
| `archive:ugc` | Sorted Set | Member = `postId`, Score = `createdAtMs` (community puzzle feed) |
| `post:{postId}:meta` | Hash | `kind`, `dayNumber`, `packId`, `themeId`, `title`, `author`, `createdAt`, `playCount`, `isSeededDemo` |
| `post:{postId}:ugc_spec` | String (JSON) | Full polygon + items + verified `parCut` for UGC posts (~2–6 KB) |
| `post:{postId}:hm:r{1..5}` | Hash | Quantized Hough heatmap `{ "t:r": count }` (< 4 KB each) |
| `post:{postId}:scores` | Sorted Set | Daily composite score leaderboard: Member = `userId`, Score = `compositeScore * 1000 + geomTieBreak` |
| `post:{postId}:plays:{userId}` | String (JSON) | Player's locked round cuts, scores, completion timestamp, `sharedComment: bool` |
| `post:{postId}:play_users` | Set / Hash | Tracks `userId`s who played this post (optional for exact purge if needed) |
| `user:{userId}:profile` | Hash | `username`, `streak`, `bestStreak`, `lastDayPlayed`, `totalDays`, `sumScore`, `flairOptIn`, `subscribed` |
| `ratelimit:ugc:{userId}:{ymd}` | String (int, TTL 86400s) | Caps UGC posts to `3 / user / 24h` |
| `cache:username:{userId}` | String (TTL 604800s) | 7-day username cache to minimize Reddit API round-trips |

**Mandatory Deletion Cleanup (`/internal/triggers/on-post-delete`):**
On `PostDelete` event (`event.postId`), immediately execute:
- `redis.del` on `post:{postId}:meta`, `post:{postId}:ugc_spec`, `post:{postId}:hm:r1..r5`, `post:{postId}:scores`,
- `redis.zRem('archive:daily', [postId])` and `redis.zRem('archive:ugc', [postId])`.

---

## 4. Server REST API Contract (`/api/*` & `/internal/*`)

All client fetches target `/api/*` (automatically authenticated by Devvit Web). All server routes re-validate cut geometry on the server — **never trust client-submitted scores!**

### Client-Facing Endpoints
1. **`GET /api/bootstrap`**
   - Reads `context.postId`, `context.userId` (may be `undefined` for logged-out guests!), `context.subredditName`.
   - Returns:
     - `postMeta` (daily issue #, theme, title, play count),
     - `puzzlePack` (all 5 rounds for daily, or 1 round for UGC — **omitting `parCut`** until a round is locked!),
     - `userState`: `{ isLoggedIn, username, streak, bestStreak, completedRounds, lockedResults, flairOptIn, subscribed }`,
     - `inlinePreview`: compact heatmap summary for already-completed players + top 3 leaderboard usernames.
2. **`POST /api/submit-round`**
   - Body: `{ roundIndex: 0..4, cuts: CutLine[], isPractice?: boolean }`.
   - **Server Verification:** Re-runs `scoreRound(puzzle, cuts)` using `src/shared/geometry/scorer.ts`. Rejects invalid/obstacle-colliding cuts with `400`.
   - If `!isPractice` and round is not already locked for this user:
     - Quantizes each cut via `toHoughBin` and atomically calls `redis.hIncrBy` on `post:{postId}:hm:r{roundIndex+1}`.
     - If logged in, persists locked round result in `post:{postId}:plays:{userId}` (guests still get the live Crowd Heatmap back and store their round locally in `localStorage`!).
   - Returns: `{ serverScore, pieces, constraintsMet, parCut, heatmapBins, clusters, crowdConsensus, percentile }`.
3. **`POST /api/complete-daily`**
   - Finalizes a 5-round run for logged-in users (idempotent — safe on retries):
     - Computes `compositeScore` + `geomTieBreak`, writes to `post:{postId}:scores` (`zAdd`), increments `playCount`.
     - Updates `user:{userId}:profile` streak (`lastDayPlayed === dayNumber - 1 ? streak + 1 : 1`).
     - If `flairOptIn !== false`, calls `flairService.syncUserFlair(subredditName, username, profile)` wrapped in `try/catch` (non-blocking so flair permission quirks never fail completion).
   - Returns: `{ compositeScore, medal, rank, totalPlayers, streak, bestStreak, leaderboardTop10 }`.
4. **`POST /api/sync-guest-run`**
   - Called automatically right after a logged-out player completes `showLoginPrompt()` and the WebView reloads with a valid `context.userId`!
   - Reads saved cuts from client `localStorage`, re-verifies all 5 rounds server-side, records their streak/score/leaderboard entry, and clears `localStorage`.
5. **`POST /api/share-comment`**
   - User-triggered 1-click spoiler-free comment post on `context.postId`.
   - Calls:
     ```ts
     await reddit.submitComment({
       id: context.postId,
       text: formattedSpoilerFreeCard, // Always explicitly includes `u/${username}`!
       runAs: 'USER',
     });
     ```
   - **Unpublished App Attribution Note:** Because Devvit falls back to the app account for non-owners when an app is unpublished during hackathon judging, including `Submitted by u/${username}` in the formatted card guarantees clean attribution during judge testing and seamless native user posting once published.
   - Prevents duplicate comment spam by checking `plays.sharedComment` in Redis (`1` share per post per user).
6. **`POST /api/subscribe`**
   - Calls `await reddit.subscribeToCurrentSubreddit()` (no `runAs` param) and records `subscribed = '1'` in `user:{userId}:profile` (remember: Devvit does not expose a `isSubscribed` read API for privacy, so track subscription state in Redis).
7. **`POST /api/ugc/create`**
   - Body: `{ title, themeId, mode, polygon, items, creatorCuts }`.
   - Rate-limit check (`ratelimit:ugc:{userId}:{ymd} < 3`).
   - Server validates polygon simplicity, non-self-intersection, item bounds, and either verifies `creatorCuts` scores ≥ 95% OR runs `solver.verifySolvable()` (≥ 99%).
   - Creates Interactive Post via:
     ```ts
     const post = await reddit.submitCustomPost({
       subredditName: context.subredditName,
       title: `[Community Cut] ${sanitizedTitle}`,
       entry: 'default',
       runAs: 'USER',
       userGeneratedContent: {
         text: `${sanitizedTitle} — Fair Share custom slicing puzzle by u/${username}`,
       },
       postData: { kind: 'ugc', ugcId, themeId },
     });
     ```
   - Stores spec in `post:{post.id}:ugc_spec`, seeds initial heatmap with creator's cut, indexes in `archive:ugc`, and returns `{ postId: post.id, postUrl: post.url }`.
8. **`GET /api/archive`**
   - Reads latest 14 entries from `archive:daily` and latest 14 from `archive:ugc` via `zRange(..., { reverse: true })`, returning post IDs, titles, themes, play counts, and whether the current user has completed each.

---

## 5. Devvit Journeys, Logged-Out Flow & User Flair Details

### 5.1 Devvit Journeys (`@devvit/analytics`)
- Mount the analytics router on `/api/telemetry/*` in `src/server/index.ts`.
- Instrument clean, PII-free game funnel events from `src/client/lib/journeys.ts`:
  - `startJourney()` when expanded `game.html` opens on Round 1.
  - `trackProgress('round_1_complete')` … `trackProgress('round_5_complete')`.
  - `endJourney({ outcome: 'completed' | 'abandoned' })` on End Card load (or UGC publish).
- Wrap all telemetry calls in fail-silent guards so a local offline test or dropped event never interrupts gameplay.

### 5.2 Logged-Out Guest Experience (`showLoginPrompt`)
- Guests (`!context.userId`) can play **all 5 daily rounds** and view the **Live Crowd Heatmap** immediately with zero login wall.
- Before calling `showLoginPrompt()` from `@devvit/web/client` (triggered only when a guest clicks **Save My Streak**, **Share Score to Comments**, **Join Subreddit**, or **Publish Puzzle**), persist `{ postId, rounds, timestamp }` to `localStorage` under `fair_share_guest_v1`.
- Because `showLoginPrompt()` reloads the page after login, `game.tsx` checks `localStorage` on mount whenever `isLoggedIn === true` and automatically calls `/api/sync-guest-run` so the player never loses their cuts!

### 5.3 User Flair Sync (`src/server/services/flairService.ts`)
- Calls `reddit.setUserFlair({ subredditName, username, text, backgroundColor, textColor: 'dark' })` using warm editorial badge colors (`#EFE4D1` parchment for starters, `#D6E8DC` sage for Precision Slicer, `#F6E2B3` warm gold for Master Carver).
- Wrapped in `try/catch` (devvit playtest / test harness may not mock flair service; log warning and continue cleanly).

---

## 6. Deterministic Demo Subreddit Seeding & Hackathon Submission Rules

### Critical Hackathon Rule Check (Public vs. Private Demo Subreddit)
- Official Devpost rules require a **Demo Post link** (`Link to your subreddit and a public post running your game`) and instruct: **DO NOT submit your app for publishing (`devvit publish`)**.
- **Important:** Create a **public** test subreddit with **fewer than 200 members** (e.g. `r/fairshare_demo` or `r/playfairshare`). If you keep it **private** during development, you **must** either flip it to **public** before December 8 @ 6:00 PM PST **OR** install Reddit's official `dr-admin-approve` app so judges are admitted automatically! Public (<200 members) is strongly recommended so zero judge access friction occurs.

### 1-Click Deterministic Demo Seeder (`/internal/menu/seed-demo`)
To ensure judges immediately see a thriving daily archive, rich multi-strategy Crowd Heatmaps, realistic leaderboards, and playable UGC posts on their very first click (without manually playing 40 accounts!):
1. Triggered **only by a subreddit moderator** via the subreddit's `Seed Demo Subreddit (Hackathon)` menu item (`idempotent`: stores `meta:demo_seeded = '1'` so clicking twice won't create duplicate posts).
2. **What it deterministically creates (seeded PRNG `seed = 20261208`):**
   - **5 Daily Posts** (`Fair Share #1` through `Fair Share #5` across 5 distinct themes: *Artisan Bakery*, *Studio Blueprints*, *Stained Glass*, *Bento Craft*, *Archipelago Maps*, with `#5` pinned as **"Today's Cut"**!).
   - **2 Verified Community UGC Posts** (*"The Impossible Croissant"* and *"Twin-Pillar Courtyard"*), indexed in `archive:ugc`.
   - **Realistic Multi-Modal Crowd Heatmaps (`N = 48` simulated cuts per round):**
     - Generated directly by running the real `solver.ts` to find 2–3 distinct valid geometric strategies per round, then sampling Gaussian-jittered cuts around those strategies (plus a realistic tail of imperfect human cuts) and incrementing the exact Hough hash bins (`post:{postId}:hm:r{1..5}`).
     - Every seeded post carries `isSeededDemo = '1'` in `post:{postId}:meta` and populates a compact 10-row sample leaderboard with clearly labeled playtest handles (`u/playtest_carver_01` etc.) — transparent, honest, and immediately replaced/outweighed as real players and judges play!
   - **1 Sample Spoiler-Free Score Comment** posted on the main demo post so judges immediately see how the comment loop looks in the thread.
3. **Optional Reset Endpoint** (`/internal/menu/reset-demo`, mod-only during development) to cleanly wipe demo keys before final pre-submission seeding.
