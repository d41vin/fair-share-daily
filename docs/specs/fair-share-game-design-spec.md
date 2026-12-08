# Fair Share — Game Design & Geometry Specification

**Target Event:** Reddit's Game of the Day Hackathon (Deadline: December 8, 2026 @ 6:00 PM PST / December 9, 2026 @ 10:00 AM GMT+8)  
**Target Prize:** Best Daily Game ($15,000)  
**Platform:** Reddit Devvit Web (0.15.x) Interactive Posts  
**One-Line Pitch:** Slice 5 daily illustrated tabletop artifacts under escalating fair-division constraints, then watch your cuts overlay against a live heatmap of how all of Reddit solved today's post.

---

## 1. Competitive Validation & Anti-Clone Differentiation

### What Already Exists (Verified Late 2026)
A wave of single-cut 50/50 slicing daily games launched across late 2026:
- **Halfsies** (`halfsies.dev`, `halfsies.jejestudios.com`, `bircube.com/products/halfsies`): 3 to 5 daily objects; draw 1 line to split an object 50/50 by area or weight; scored purely on a solo accuracy scale.
- **Slice in Half 3D** (`r/SideProject`, Oct 2026): 3D single-cut daily estimation game with occasional target ratios (25%, 33%, 50%).
- **Mobile Cut-It / Perfect Slice variants:** Solo geometry slicing with no social layer, no community consensus, and no user-generated post loop.
- **Existing Reddit Devvit Daily Games (Do Not Overlap):** `r/hotandcold` (semantic word proximity), `r/colorpuzzlegame` (tube liquid sort), `r/syllo` (syllable crossword), `r/pocketgrids` (mini crossword), `r/bridgedit` (3D bridge physics), `r/pixelary` (pixel drawing), `r/bunnytrials` (binary polls), `r/honk` (flappy UGC), `r/Stonefall` (block stacking), and `Trendline` (chart-line prediction).

### Why Fair Share Cleanly Avoids the "Common Ideas / Clone" Penalty
Fair Share **never** opens with a plain "cut this shape 50/50" eyeball test. Its core identity is **constraint-based fair division (cake-cutting & Ham-Sandwich topology) combined with live asynchronous crowd intelligence**:

| Dimension | Halfsies & Classic Slicers | Fair Share (Devvit Web) |
|---|---|---|
| **Round 1 Hook** | Bare 50/50 area/weight eyeball | **Ham-Sandwich Cut:** Equal area *and* equal scattered toppings in 1 swipe |
| **Core Skill** | Visual midpoint estimation | Spatial reasoning across toppings, impassable pillars, unequal ratios, fragile items, and crowd psychology |
| **Cut Topology** | Always 1 straight cut | Escalates from 1 cut → 2 obstacle-avoiding cuts → 2 ratio/treasure cuts → 3-cut 4-way split → 1 crowd-consensus cut |
| **Social / Reddit Layer** | Solo score + static share text | **Live Reddit Crowd Cut Heatmap** overlaid directly on your board after every round + **Round 5 Crowd Consensus Cut** + strategy clustering (`64% Diagonal vs. 29% Vertical`) |
| **Content Flywheel** | Dev-authored only | Automated daily Cron posts + **15-second Solver-Verified UGC Sculptor** where players publish custom sliceable puzzles as new Reddit posts |
| **Visual Identity** | Minimalist 3D scale or flat neon UI | Warm editorial risograph / tabletop craft across 7 rotating daily themes (Bakery, Blueprints, Stained Glass, Bento, Archipelago, Heirloom Quilt, Botanical Press) |

---

## 2. Core Daily Loop & 5-Round Escalation

Each day at `00:05 UTC`, the Devvit Cron Scheduler publishes a new Interactive Post titled:  
`Fair Share #N — [Theme Name] ([Date])` (e.g., `Fair Share #14 — Sunday Bakery`).

Every player in the subreddit receives the **exact same 5-round pack** (~90 seconds total play time). All 5 rounds share the day's tactile visual theme (rotating Mon–Sun so Monday's Bakery looks and feels unmistakably distinct from Tuesday's Architectural Blueprints).

### The 5 Escalating Rounds

#### Round 1 — **The Ham-Sandwich Cut** *(1 Cut · Instant Identity Hook)*
- **Objective:** Divide an irregular illustrated object (e.g., a rustic berry galette or botanical leaf dish) with **1 straight cut** into **2 equal-area halves (50% / 50%)** while splitting **2 distinct topping types evenly** (e.g., 2 figs and 2 rosemary sprigs on each half).
- **Onboarding role:** Teaches both the swipe gesture and Fair Share's signature twist in under 3 seconds. No tutorial modal: a subtle animated chalk ghost line demonstrates the swipe once on first-ever visit and vanishes the instant the player touches the canvas.
- **Pass / Score:** Area precision (70% weight) + topping parity (30% weight). Cutting directly through a topping gives a gentle visual squelch and flags that topping as split (counts 0.5 to each side, or deducts a small neatness penalty — see exact rules in Section 3).

#### Round 2 — **The Pillar Cut** *(2 Cuts · Obstacle Topology)*
- **Objective:** Divide a non-convex shape (e.g., an L-shaped courtyard, mosaic frame, or bento tray) containing **1–2 impassable Stone Pillars / Holes** into **3 equal-area regions (33.3% each)** using **2 straight cuts**.
- **Hard Constraint:** Neither cut segment may intersect an impassable pillar (live red-dashed warning flashes while aiming so players never waste a cut unintentionally).
- **Strategic depth:** Often has 2+ distinct valid geometric families (e.g., two parallel cuts vs. a Y-junction / T-split), creating rich divergence in the post-round **Crowd Cut Heatmap**.

#### Round 3 — **The Unequal Heirs** *(2 Cuts · Custom Ratios + Assigned Treasures)*
- **Objective:** Divide an artifact (e.g., an archipelago map or heirloom quilt) using **2 straight cuts** into **3 pieces matching exact target shares** (e.g., **50% / 30% / 20%**), where:
  - The **50% piece** must contain the **Gold Crown**,
  - The **30% piece** must contain the **Compass**,
  - The **20% piece** must contain the **Silver Key**.
- **Scoring:** Optimal permutation matching is **not** free here because treasures lock which region claims which target share — making the puzzle clean, unambiguous, and mathematically sharp.

#### Round 4 — **The Master Portion** *(3 Cuts · Multi-Constraint Climax)*
- **Objective:** Divide a complex asymmetric object using **3 straight cuts** into **4 equal-area portions (25% each)** where:
  - Each portion contains **exactly 1 Signature Garnish** (4 total garnishes on the board), AND
  - No cut may slice through **1–2 Fragile Centerpieces** (e.g., a whole soft-boiled egg in a bento, a central ruby in stained glass).
- **Why Round 4 shines:** Easy to get ~85–90% on a first attempt; hitting 97%+ requires genuine geometric insight (often discovering a clever off-center 3-cut arrangement that avoids the fragile zone while isolating all 4 garnishes).

#### Round 5 — **The Reddit Split** *(1 Cut · Live Crowd Consensus Finale)*
- **Objective:** Every player sees the exact same quirky, asymmetric, value-loaded tabletop scene with **subjective trade-offs** — for example:
  - *Bakery:* An oddly shaped artisan pizza with 1 giant black truffle on the left, 5 crispy pepperonis along the bottom, a charred bubble on the top-right, and extra melted burrata in the center.
  - *Archipelago:* A tiny island chain with a sunny beach cove, a volcano with buried gold, a lighthouse, and a giant sea monster.
  - *Bento:* 2 pieces of otoro sashimi, 1 crispy tempura shrimp, a huge mound of rice, and 1 mochi dessert.
- **Prompt (6 words max):** *"Cut into two equally desirable halves."* (One swipe.)
- **How Scoring Works (No Arbitrary Dev Answer!):**
  - Your cut is scored against the **Live Reddit Crowd Consensus Cut** (the circular-weighted median line `(θ_med, ρ_med)` of all real players on today's post, blended with a pre-computed geometric-balance prior during cold start — see `fair-share-devvit-architecture-spec.md` §5.3).
  - You immediately see:
    1. Your **Crowd Match %** (e.g., `94.2% Aligned with Reddit`),
    2. The **Full Translucent Heatmap** of every Redditor's cut lines,
    3. **Top Community Factions** (e.g., *"58% split Truffle vs. Pepperoni · 31% cut straight through the Truffle!"*),
    4. A 1-tap **"Debate in Comments"** prompt with your spoiler-free summary.
- **Why Round 5 wins the hackathon:** It turns a pure geometry game into a **daily Reddit watercooler argument** that *only works on Reddit*.

---

## 3. Exact Scoring Math & Grade Calibration

All geometry operates in a normalized canonical board coordinate space: **`[0, 1000] × [0, 1000]`** (origin top-left; shape centered within `[100, 900] × [100, 900]`). Every calculation is pure, deterministic IEEE-754 arithmetic shared identically between client preview/feedback and server validation.

### 3.1 Area Accuracy Score (`S_area ∈ [0, 100]`)
Suppose a round requires $$k$$ pieces with target area fractions $$t_1, \dots, t_k$$ (where $$\sum_{i=1}^k t_i = 1$$), and the player's cuts produce $$m$$ pieces with actual area fractions $$a_1, \dots, a_m$$ ($$\sum_{j=1}^m a_j = 1$$):

1. **Piece-Count Alignment:**
   - **Exact piece count (`m === k`):**
     - If pieces are **unlabeled** (Rounds 1, 2, 4): sort both $$t$$ and $$a$$ descending and compute Total Variation Error:
       $$E_{\text{area}} = \frac{1}{2} \sum_{i=1}^{k} |a_{(i)} - t_{(i)}|$$
       *(Note: for a 2-way 50/50 split producing 49.8% / 50.2%, $$E_{\text{area}} = 0.002$$.)*
     - If pieces are **treasure-bound** (Round 3): match each piece to the target share whose assigned treasure lies inside it (if a piece holds multiple treasures or zero treasures, assign greedily to minimize error and apply the constraint penalty below).
   - **Wrong piece count (`m !== k`):**
     - Pad the shorter vector with `0`s (or merge excess tiny slivers `< 0.5%` area into their adjacent parent polygon? **No:** never silently merge slivers > `0.2%`; instead compute padded $$E_{\text{area}}$$ and apply a clear piece-count penalty `P_count = 15 * |m - k|`).
     - **Tiny corner sliver tolerance:** Any stray polygon fragment `< 0.15%` of total area caused by a grazing vertex clip is discarded before counting pieces so micro-floating-point dust never ruins a great cut.

2. **Piecewise-Smooth Calibration Curve (feels rewarding yet sharp at 99%+):**
   $$S_{\text{area}} = 100 \cdot \max\Big(0,\; 1 - 2.2 \cdot E_{\text{area}}^{0.85}\Big)$$
   Let's sanity-check this curve on a 50/50 split:
   - `50.0% / 50.0%` (`E = 0.000`): **100.0%**
   - `49.8% / 50.2%` (`E = 0.002`): **98.9%** (Gold / Surgeon)
   - `49.0% / 51.0%` (`E = 0.010`): **95.6%** (Gold)
   - `47.5% / 52.5%` (`E = 0.025`): **90.4%** (Silver)
   - `45.0% / 55.0%` (`E = 0.050`): **82.8%** (Bronze)
   - `40.0% / 60.0%` (`E = 0.100`): **68.9%**
   - `30.0% / 70.0%` (`E = 0.200`): **44.0%**

### 3.2 Constraint Score (`S_constraint ∈ [0, 100]`)
- **Round 1 (Toppings Parity):** Each topping type $$c$$ has total count $$N_c$$ (always even: 2, 4, or 6). Let $$n_{c,1}, n_{c,2}$$ be the counts on each side. A topping whose center is within `r_item` (radius 14 units) of the cut line is flagged **sliced** (counts as 0.5 to each side and incurs a small `4`-point neatness penalty per sliced topping).
  $$P_{\text{parity}} = \frac{1}{C} \sum_{c=1}^{C} \frac{|n_{c,1} - n_{c,2}|}{N_c} \cdot 100, \qquad S_{\text{constraint}} = \max(0, 100 - P_{\text{parity}} - 4 \cdot n_{\text{sliced}})$$
- **Round 2 (Obstacle Pillars):** Client blocks committing a cut that passes through a pillar (shows pulsing terracotta warning + haptic shake + auto-cancels that cut with zero penalty!). Thus valid submitted cuts always satisfy obstacle avoidance (`S_constraint = 100`), with a piece-count check (`m === 3`).
- **Round 3 (Treasure Assignment):** Each of the 3 treasures must sit alone inside its designated target-ratio piece (100% if all 3 match; `-33.3` per misplaced or co-located treasure).
- **Round 4 (Garnish Parity + Fragile Centerpieces):** Fragile centerpieces behave like pillars (auto-blocked while aiming with clear visual indicator). Garnishes require 1 per piece (`100%` if all 4 pieces have 1 garnish each; `-25` per piece deviating from 1).
- **Combined Round 1–4 Score:**
  - Rounds 1, 3, 4: `RoundScore = round(0.70 * S_area + 0.30 * S_constraint, 1)` (clamped `[0, 100]`, minus `P_count`).
  - Round 2: `RoundScore = round(max(0, S_area - P_count), 1)`.

### 3.3 Round 5 Score — **The Reddit Split** (`S_crowd ∈ [0, 100]`)
Every straight cut line on the `[0, 1000]` board is parameterized uniquely in **canonical Hough form** relative to the shape's centroid $$(c_x, c_y)$$:
- Angle $$\theta \in [0, \pi)$$ (direction of the cut's unit normal $$\hat{n} = (\cos\theta, \sin\theta)$$),
- Signed perpendicular offset $$\rho = (p - c) \cdot \hat{n} \in [-R, +R]$$, where $$R$$ is the shape's bounding radius.
- **Line distance metric** between a player's cut $$(\theta, \rho)$$ and the crowd consensus cut $$(\theta^*, \rho^*)$$ (accounting for $$\pi$$-periodicity where $$(\theta + \pi, -\rho)$$ represents the exact same line!):
  1. Compute minimal angular delta $$\Delta\theta \in [0, \pi/2]$$ and flipped sign $$s \in \{+1, -1\}$$ if wrapping across $$\pi$$.
  2. Compute normalized offset delta $$\Delta\rho = |\rho - s \cdot \rho^*| / R$$.
  3. Combined dissimilarity:
     $$d = 0.60 \cdot \frac{\Delta\theta}{\pi/2} + 0.40 \cdot \min(1, \Delta\rho)$$
  4. **Crowd Alignment Score:**
     $$S_{\text{crowd}} = \text{round}\!\Big(100 \cdot \max\big(0,\; 1 - 1.35 \cdot d^{0.9}\big),\; 1\Big)$$
- **Important Fairness Rule:** Round 5 counts toward the **Daily Composite Score** (`average of Rounds 1–5`) AND tracks an independent **"Crowd Whisperer"** badge, while leaderboard ties break on **Rounds 1–4 Pure Geometry Precision** so early-morning players aren't unfairly penalized if crowd consensus drifts slightly later in the day. Even better: when a player revisits the post later in the day, their Round 5 card shows *"Your cut vs. Final Crowd Consensus"* live!

### 3.4 Daily Medal Tiers & Shareable Verdict
- **97.0%+** → **Master Carver** (`🏆`)
- **92.0% – 96.9%** → **Precision Artisan** (`🥇`)
- **84.0% – 91.9%** → **Fair Divider** (`🥈`)
- **70.0% – 83.9%** → **Close Enough** (`🥉`)
- **< 70.0%** → **Chaotic Slicer** (`🔪`)

---

## 4. Computational Geometry Engine & Automated Solvability Verifier

All geometry lives in a **zero-dependency pure TypeScript module** (`src/shared/geometry/`) used identically by:
1. The client Canvas renderer & instant post-cut animation,
2. The build-time puzzle generator & verifier script (`tools/generate-puzzles.ts`),
3. The Devvit server validation endpoints (`/api/submit-round` and `/api/ugc/create`).

### 4.1 Core Algorithms (Exact, Deterministic, Fast)
1. **Polygon Representation:** Simple 2D polygons as arrays of `Vec2 = { x: number; y: number }` in counter-clockwise (CCW) winding order. Non-convex shapes (L-shapes, crescents, stars, archipelago silhouettes, tarts with bites) are fully supported.
2. **Exact Half-Plane Polygon Splitting (Robust Non-Convex Clipper):**
   - **CRITICAL:** Classic Sutherland-Hodgman clips a polygon cleanly *only* when the subject polygon is convex! Because Fair Share features rich **non-convex silhouettes** (croissants, L-courtyards, islands, bento boxes), a single straight line can slice a non-convex polygon into **3 or more disconnected polygons**!
   - **Required Algorithm (`splitPolygonByLine`):**
     1. Compute all edge-line intersections along the polygon boundary (snapping vertices within `ε = 1e-6` to avoid degenerate tangency).
     2. Insert intersection vertices into the polygon's cyclic vertex ring and tag each intersection as `entry` or `exit` relative to the half-plane normal $$\hat{n}$$.
     3. Sort intersections along the cut line by parameter $$t = p \cdot \hat{t}$$ and pair consecutive `(entry, exit)` chords (the Greiner-Hormann / Weiler-Atherton 1D-line specialization).
     4. Walk boundary + chord loops to emit **exact, manifold, simple polygons** for both the positive (`+`) and negative (`-`) half-planes!
     5. For multi-cut rounds (Rounds 2–4), apply `splitPolygonByLine` sequentially to every active piece intersected by Cut $$i$$.
     6. Discard any degenerate fragment with `area < 0.0015 * totalArea`.
   - **Unit Test Requirement:** Must pass 50+ Vitest geometry stress tests including concave U-shapes (1 cut → 3 pieces), star shapes, cuts passing directly through vertices, collinear boundary edges, and 3 sequential cuts conserving total area to `< 1e-6` relative error (`Σ area_i === originalArea`).
3. **Exact Area & Centroid:** Standard signed Shoelace formula:
   $$A = \frac{1}{2} \sum_{i=0}^{n-1} (x_i y_{i+1} - x_{i+1} y_i)$$
4. **Point-in-Polygon (Toppings & Treasures):** Winding-number or ray-casting test with explicit boundary-distance check (`distToCutLine < item.radius`) to detect sliced toppings.
5. **Obstacle / Fragile Zone Intersection:** Exact circle-vs-line-segment and polygon-vs-line-segment intersection test on every obstacle pillar and fragile centerpiece.

### 4.2 Automated Puzzle Solver & Guaranteed-Solvable Daily Bank
**Rule:** Zero unsolvable or unfair puzzles ever ship.
- **Bundled Daily Bank (`src/shared/data/dailyPacks.json`):** Pre-generate and ship **60 complete themed daily packs (300 puzzles)** inside the app bundle (compressed JSON ~85 KB total — zero external API calls!). After Day 60, deterministic PRNG + runtime fallback smoothly wraps with shuffled theme pairings.
- **Build-Time Verification Pipeline (`tools/generate-puzzles.ts`):**
  - For every candidate puzzle (Rounds 1–4), run a fast **Deterministic Multi-Start Nelder-Mead / Coordinate-Descent + Angle-Sweep Solver** over the cut parameter space $$(\theta_1, \rho_1, \dots, \theta_k, \rho_k)$$:
    - **Round 1 (1 cut):** Exact 1D bisection for $$\rho(\theta)$$ at 180 angles (`1°` step) → guarantees exact 50.00% area at every angle, then selects angles with exact topping parity! Takes `< 2 ms`.
    - **Rounds 2–3 (2 cuts):** Coarse grid search over `(θ₁, θ₂)` × exact area bisection + local refinement → verifies a solution scoring **≥ 99.5%** exists AND checks that at least **2 distinct geometric strategies** score ≥ 95% (making the Crowd Heatmap interesting!).
    - **Round 4 (3 cuts):** Beam search + coordinate refinement verifying a **≥ 99.2%** obstacle-free, garnish-balanced solution exists.
    - **Round 5 (Crowd Split):** Pre-computes a sensible **Prior Balance Cut** (weighted centroid bisector using hidden designer item weights) solely as the cold-start prior for the first ~10 players; once `N ≥ 10` real players submit, the live crowd median takes over seamlessly.
- **Verification Artifact:** Every puzzle stores its verified `parCut` (hidden from players until after submission, optionally toggleable as *"Show Optimal Cut"* on the post-round reveal!).

---

## 5. Seven Rotating Daily Themes (Calibrated Weekly Variety)

Each day of the week features a distinct handcrafted tabletop palette, silhouette family, and constraint flavor:

| Day | Theme | Visual Artifacts | Toppings / Obstacles / Fragiles |
|---|---|---|---|
| **Mon** | **Artisan Bakery** | Sourdough boule, berry galette, pretzel, almond croissant, rustic pizza | Figs, rosemary sprigs / ceramic ramekins / poached pear |
| **Tue** | **Studio Blueprints** | Architectural floor plans, courtyards, gallery wings, lofts | Skylights, potted trees / load-bearing columns / spiral staircase |
| **Wed** | **Stained Glass** | Cathedral rose panels, geometric lanterns, sun-catchers | Ruby & sapphire jewels / lead medallions / central prism |
| **Thu** | **Bento Craft** | Lacquered lunchboxes, sushi platters, onigiri trays | Salmon roe, edamame / bamboo dividers / soft-boiled egg |
| **Fri** | **Archipelago Maps** | Vintage nautical islands, atolls, harbors, coves | Lighthouses, treasure chests / volcanic craters / coral reef |
| **Sat** | **Heirloom Quilt** | Patchwork star blocks, crazy quilts, woven tapestries | Brass buttons, embroidered birds / stitched patches / velvet rose |
| **Sun** | **Botanical Press** | Pressed monstera leaves, wildflowers, herbarium specimens | Seed pods, ladybugs / dried branches / orchid bloom |

---

## 6. UGC "Puzzle Sculptor" & Community Flywheel

Accessible via the inline card's **"Create"** button or the post-game **"Build Your Own Puzzle"** CTA (opens the `editor` entry point in Expanded Mode):

1. **Step 1 — Pick Style & Shape (5 seconds):** Choose one of the 7 themes and either select a base silhouette or tap/drag 5–12 polygon vertices on a clean snap-grid (auto-prevents self-intersecting polygons).
2. **Step 2 — Pick Rule & Drop Tokens (5 seconds):** Choose `1-Cut Ham-Sandwich`, `2-Cut Pillar Split`, `2-Cut Custom Ratio`, or `1-Cut Crowd Poll (Reddit Split)`. Tap to drop toppings, pillars, or treasures (max 8 items).
3. **Step 3 — Instant Solver Gate (2 seconds):**
   - For objective puzzles, the in-browser geometry solver runs in `< 400 ms` and confirms **Solvable (≥ 99.0%)** — or players can playtest and beat `95%+` themselves!
   - For `Crowd Poll` puzzles, the creator makes their own initial cut to seed the board.
4. **Step 4 — Publish as Interactive Post:** Calls `/api/ugc/create`, which creates a brand-new playable Interactive Post in the subreddit (`[Community Cut] "Try splitting my cursed croissant!" by u/player`), rate-limited to **3 UGC posts per user per 24h** via Redis TTL, and immediately navigable.

---

## 7. Reddit-Native Social Loops (Comments, Flair, Streaks, Archive)

1. **1-Click Spoiler-Free Comment Share:**
   On the single-screen End Card, tapping **"Share Score to Comments"** posts a crisp, visually clean text summary directly onto today's post (zero spoilers on cut angles!):
   ```text
   Fair Share #14 — Artisan Bakery · 96.4% 🏆 (Master Carver)
   R1 🟩 99.2% | R2 🟩 96.8% | R3 🟨 93.5% | R4 🟩 97.1% | R5 🤝 95.4% with Reddit
   🔥 5-day streak · Submitted by u/playername
   ```
2. **Automatic User Flair Progression (Synced via `reddit.setUserFlair`):**
   - Day 1 completed: `🔪 Fair Divider · 🔥1`
   - 3+ day streak: `✂️ Precision Slicer · 🔥3`
   - 7+ day streak OR ≥ 96% lifetime avg: `🏆 96% Master Carver · 🔥7`
   - Published a UGC post with 5+ plays: `🎨 Master Sculptor`
   - Players can toggle flair sync on/off in the compact Settings drawer.
3. **Subreddit Subscribe Prompt:** Clean inline button on the End Card (`Join r/<subreddit> for tomorrow's cut`) using `reddit.subscribeToCurrentSubreddit()` (or `showLoginPrompt()` for logged-out guests).
4. **Archive Drawer:** Lets players (and hackathon judges!) immediately jump to any of the last 7 daily posts or top community UGC posts without losing their place.
