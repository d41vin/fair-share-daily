# Fair Share — Visual Direction & Mobile/Web UX Ergonomics Spec

**Purpose:** Ensure Fair Share looks unmistakably handcrafted (0% AI slop), fits cleanly inside every Reddit desktop and mobile viewport, and makes precision line-slicing effortless on 375px–414px touch screens inside Reddit's iOS/Android WebViews.

---

## 1. Anti-AI-Slop Visual Identity ("Editorial Risograph Tabletop")

### Explicitly Forbidden Patterns (Reject Immediately in Code Review)
- Dark-slate backgrounds (`#0f172a`, `#111827`) with glowing neon purple/cyan/indigo gradients.
- Generic glassmorphism Tailwind cards (`bg-white/10 backdrop-blur border-purple-500/30`).
- Emoji-stuffed button labels, multi-screen tutorials, or walls of onboarding text.
- Unstyled default `<button>` / browser scrollbars / overflowing modals.

### Fair Share Aesthetic System
Fair Share looks like a **tactile printmaker's studio and gourmet tabletop magazine** (inspired by *NYT Cooking*, Japanese stationery, *Monument Valley* warmth, and risograph ink plates):

#### Core Palette (High Contrast, WCAG AA+ Legible)
| Token | Hex | Usage |
|---|---|---|
| `--paper-bg` | `#F6F1E7` | Primary tabletop linen canvas (with subtle procedural 3% SVG paper grain) |
| `--paper-elevated` | `#FFFDF8` | Cards, result tickets, toolbars (crisp 1.5px `#1F2421` ink borders, hard offset print shadow `2px 2px 0 #1F2421`) |
| `--ink-primary` | `#1F2421` | Headlines, borders, cut knife line, primary text |
| `--ink-muted` | `#5C615B` | Secondary captions, round counters, subtle ruler ticks |
| `--terracotta` | `#D95D39` | Primary CTA, active blade highlight, warning glow on pillar collision |
| `--sage` | `#3F7D58` | Passing / Gold accuracy (`≥ 95%`), valid constraint badge |
| `--ochre` | `#D49A2A` | Silver tier (`85–94.9%`), Golden Crown/stars, streak flame |
| `--cobalt` | `#2E5B88` | **Live Crowd Cut Heatmap** ink trails & consensus median line |
| `--plum` | `#7A3E65` | Optional "Optimal Par Cut" dashed comparison line |

*(Each of the 7 daily themes adjusts only the **object fill/accent palette** inside the tabletop canvas while preserving the warm paper shell so the brand stays instantly recognizable in Reddit feeds.)*

#### Typography (Bundled Locally — Zero External Google Fonts Fetch!)
Because Devvit Web blocks unallowlisted external domains, bundle compact `.woff2` subsets directly in `src/client/public/fonts/`:
- **Display / Titles:** `Fraunces` (Variable/SemiBold, warm editorial serif) — ~28 KB subset.
- **UI & Labels:** `Plus Jakarta Sans` (Medium/Bold) — ~24 KB subset.
- **Percentages, Scores & Coordinates:** `JetBrains Mono` (Tabular numerals `font-variant-numeric: tabular-nums`) — ~18 KB subset.

---

## 2. Devvit Web View Modes & Feed-First Ergonomics

### Verified Devvit 0.15.x Platform Constraints
1. **Inline entry point (`default`, `"height": "tall"` in `devvit.json`)**:
   - Renders inside the Reddit feed at **288 px – 880 px width** and fixed tall card height (~512 px desktop, ~440–512 px mobile).
   - **Scrolling inside inline webviews is PROHIBITED** by Devvit Rules (`overflow: hidden; height: 100vh;`).
   - **No drag/swipe gestures in inline mode:** Inline mode must allow native vertical feed scrolling without scroll traps, pan, or zoom interference!
2. **Expanded mode (`game` and `editor` entry points)**:
   - Opened **synchronously** inside a user click/tap handler via:
     ```ts
     import { requestExpandedMode } from '@devvit/web/client';
     // Must be called synchronously inside onClick — never after an await!
     const handlePlay = (e: React.MouseEvent) => {
       void requestExpandedMode(e.nativeEvent, 'game');
     };
     ```
   - Opens fullscreen on Reddit iOS/Android mobile apps and a centered large modal on Reddit Desktop web.
   - **Refresh on return:** `addWebViewModeListener()` is deprecated in Devvit 0.15. Instead, in `splash.html`, listen for `window.addEventListener('focus', refreshInlineSummary)` and check `getWebViewMode() === 'inline'` so returning from Expanded Mode immediately updates the inline card with the player's new score, streak, and updated crowd count.
   - **iOS Fallback Safety:** Wrap `requestExpandedMode` in `try/catch`; if a legacy client ever rejects expansion, display a single clean inline toast prompting a tap retry rather than failing silently.

### Inline Card Layout (`default` Entry Point — Zero Scroll, Instant Intrigue)
Designed to stop a Redditor mid-scroll in **1.5 seconds**:
- **Top strip (36px):** Crisp editorial masthead `FAIR SHARE · #14` (left) + Theme pill `Artisan Bakery` + live player counter `1,428 sliced today` (right).
- **Center stage (flexible, ~280px):** A live animated SVG/Canvas preview of **Round 1's actual tabletop artifact** slowly gently breathing, with a subtle ghosted chalk cut line sweeping across it (and if the user already played today, shows **their actual final score ticket + mini Crowd Heatmap preview**!).
- **Bottom action bar (72px):**
  - Primary high-contrast ink-bordered button: **`Play Today's 5 Cuts`** (or `View My Results & Crowd Map` if already completed).
  - Compact secondary icon/text buttons: **`Create`** (opens `editor` entry point) and **`Archive`** (opens `game` in archive view or switches entry point).

---

## 3. Touch-First Slicing Ergonomics (375px–414px Mobile & Desktop)

Slicing a precise geometric line with a human thumb on a `375×667` or `390×844` iOS/Android WebView has four notorious UX pitfalls. Fair Share solves all four explicitly:

### 3.1 Zero Accidental Feed Swipes, Back-Gestures, or Text Selection
Apply these rules strictly on the Expanded Mode (`game` & `editor`) canvas container:
```css
html, body, #root {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  overscroll-behavior: none;
  background: #F6F1E7;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}

.slicing-canvas {
  touch-action: none; /* Prevents pinch-zoom, double-tap zoom, and vertical/horizontal scroll traps */
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
```
- **Edge-Swipe Safe Margin:** Keep the interactive tabletop object inside a **24px horizontal safe inset** from the left/right edges of the phone screen (`x ∈ [24px, width - 24px]`) so starting a cut near the edge never accidentally triggers iOS Safari/Reddit App's left-edge "swipe back" navigation!
- **Pointer Events with Capture:** Use unified Pointer Events (`onPointerDown`, `onPointerMove`, `onPointerUp`, `onPointerCancel`) and call `canvas.setPointerCapture(e.pointerId)` on down. Ignore secondary simultaneous touches (`if (activePointerId !== e.pointerId) return;`) so palm/two-finger touches never corrupt an active line.

### 3.2 Thumb-Offset Precision Sightline + Floating Corner Loupe (Never Obscured!)
On touch input (`e.pointerType === 'touch'`), a thumb tip covers ~44×44 CSS px right where the player needs millimeter precision.
1. **Adaptive Perpendicular Offset (`52px`):**
   - While dragging on touch (`pointerType === 'touch'`), the **actual active cut endpoint** is projected **`52px` vertically above** the finger contact point (automatically flipping below if the finger approaches within `72px` of the top canvas edge!).
   - A faint dotted tether line connects the finger halo to the crisp brass crosshair at the true cut point, so the player's thumb **never hides the blade line, the toppings, or the polygon edge**.
   - On mouse/pen (`pointerType === 'mouse' | 'pen'`), offset is `0px` (1:1 cursor precision).
2. **Extended Infinite Sightline Preview (Zero Cheating):**
   - As soon as the player drags > `18px`, draw:
     - The full crisp cut segment across the shape,
     - Subtle infinite dashed extension hairlines to the board border (with exact angle ticks `e.g. 42°` near the margin),
     - **Real-time validity cues ONLY** (never show area % while dragging!):
       - If the line crosses an **impassable pillar or fragile centerpiece**, the line pulses terracotta red (`#D95D39`) with a tiny `✕ Blocked` badge at the obstacle.
       - If the line grazes directly through a **topping**, that topping jiggles gently as a tactile warning.
       - If the line starts/ends cleanly outside the shape boundary, the two entry/exit edge notches glow warm brass (`#C89B3C`).
3. **Auto-Positioned Corner Precision Loupe (2.2× Zoom):**
   - On touch devices, while dragging, a crisp circular **`84px` magnifying loupe** appears in the **opposite top corner** of the canvas (top-left if finger is on the right half; top-right if finger is on the left half), zoomed `2.2×` on the active crosshair point so players can thread cuts cleanly between two berries or past a stone pillar!

### 3.3 Fat-Finger Forgiveness: Guardrails + 1-Tap Undo / Reset
- **Minimum Stroke & Boundary-Crossing Guard:**
  - If a player taps accidentally (`dragDistance < 28px`) OR releases a cut that does not enter and exit the polygon cleanly, the stroke cancels silently with a tiny puff animation — **zero cut consumed, zero penalty**.
  - If a cut hits an impassable pillar/fragile item, releasing it triggers a gentle tactile bounce-back ("Blocked by Pillar") — **zero cut consumed**.
- **Commit-Mode Ergonomics (2-Step Precision Option vs. Instant Slice):**
  - **Default ("Aim & Release"):** Drag to place line (using the 52px offset sightline + corner loupe). If you don't like your aim before lifting, simply drag your finger into the top/bottom **"Cancel Cut" gutter** (turns soft gray: *"Release to cancel"*) OR press `Esc` on desktop!
  - **Multi-Cut Rounds (Rounds 2, 3, 4 — 2 to 3 cuts):**
    - After Cut 1 (and Cut 2 in Round 4), the shape visually splits with a subtle score-free hairline seam while the remaining cuts are still pending.
    - A prominent, thumb-reachable **1-Tap `Undo Cut` button** (bottom-left of the HUD, `48×48px` hit target) and **`Reset Round` button** sit right below the board so if a player fat-fingers Cut 1 of a 3-cut puzzle, they can undo it immediately **before** executing the final cut of the round!
    - **Fairness Lock:** Once the **final cut** of the round is executed (e.g., Cut 1 of 1 in Round 1, Cut 2 of 2 in Round 2, Cut 3 of 3 in Round 4), the round **locks and scores** with the physical piece-separation animation and Live Crowd Heatmap reveal. (For Round 1 & Round 5 — single-cut rounds — players can optionally toggle a compact **"Confirm Before Slicing"** lock icon in the HUD if they prefer placing draggable endpoints and tapping `SLICE!`, making fat-finger misses literally impossible!)

---

## 4. Expanded Mode Screen Budget & Layout Hierarchy

All Expanded Mode screens must fit 100% inside **`375×640` mobile** AND **`760×600` desktop modal** with **zero vertical scrolling during active play**:

### 4.1 Active Play Viewport (Mobile `375×640` Budget)
```text
┌─────────────────────────────────────┐  48px  Top Bar:
│ [R2/5]  PILLAR CUT · 2 Cuts Left 🔊 │        Round dots + compact rule pill + mute/confirm icons
├─────────────────────────────────────┤  40px  Objective Strip (1 line, iconographic):
│ [3 equal rooms]  [🚫 Avoid 2 pillars]│        Zero prose paragraphs!
├─────────────────────────────────────┤ ~420px Square-ish Tabletop Canvas (1:1, max-fit):
│                                     │        • Paper grain & crisp illustrated polygon
│        [ Illustrated Artifact ]     │        • 24px horizontal safe margin
│        [  + Toppings/Pillars  ]     │        • Live sightline + auto-corner loupe on touch
│                                     │
├─────────────────────────────────────┤  68px  Thumb Action Bar (Bottom Safe Area):
│  [ ↩ Undo Cut ]  [ ↺ Reset ]  [ ? ] │        48px min touch targets, high contrast
└─────────────────────────────────────┘
```

### 4.2 Post-Round Reveal (In-Place Overlay — No Jarring Page Jump!)
The moment the final cut of a round completes:
1. **0–350ms (Tactile Separation):** Cut line flashes white-gold; polygon pieces smoothly slide `14px` apart along their outward normals using critically damped spring physics; subtle theme-matched micro-particles burst along the cut (flour dust for Bakery, glass glints for Stained Glass, sea foam for Archipelago).
2. **350–650ms (Exact Area Readout):** Crisp monospace percentage stamps (`49.8%`, `50.2%`) pop onto each piece's visual centroid (`polylabel` / pole of inaccessibility so labels never fall outside non-convex pieces!), alongside green checkmarks on satisfied topping/treasure constraints.
3. **650–1000ms (The "Reddit-y" Reveal):** Translucent cobalt ink lines (**Live Reddit Crowd Heatmap**) fade directly over the board showing every Redditor's cut density, accompanied by a compact 1-line crowd insight pill:
   - e.g., `Crowd Split: 64% Diagonal · 29% Vertical · You beat 88% of Reddit!`
4. **Compact Bottom Sheet (does not obscure the artwork):**
   - Displays Round Score (`98.4%`), toggle pills (`[Crowd Map ●]` `[Optimal Cut ○]`), and a single bold CTA: **`Next Round (3/5) →`** (or **`See Daily Verdict →`** after Round 5).

### 4.3 Single-Screen End Card (Clear End State & Re-engagement Loop)
Matches the hackathon's explicit guidance (*"Don't overwhelm players with multiple end screens"*):
- **Header:** Medal icon + **Daily Score (`96.4%`)** + Rank Title (`Master Carver`) + Current Streak (`🔥 5 days`) + Percentile (`Top 8% of 1,428 players`).
- **5-Round Mini Strip:** Compact visual row of all 5 round scores (tapping any chip peeks back at that round's Crowd Heatmap!).
- **Round 5 Faction Highlight:** One-line teaser of today's Reddit Split debate (`58% split Truffle vs. Pepperoni`).
- **3 Clear Actions (no clutter):**
  1. Primary: **`Share Score to Comments`** (1-tap spoiler-free comment post; swaps to `Shared ✓` after click).
  2. Secondary row: **`Join Subreddit`** (auto-hides once joined) + **`Build a Puzzle`** (opens UGC Sculptor).
  3. Subtle footer link: **`Leaderboard & Past Days`** (slide-over drawer, never a separate mandatory screen) + **`Practice Replay`** (replay unranked for fun).

---

## 5. Procedural Web Audio Foley (Muted-First Parity)

Because >60% of Reddit mobile users browse muted, **every audio cue has an exact visual twin** (particle puff, spring recoil, badge pop). Audio is synthesized in ~150 lines of zero-asset **Web Audio API** (`src/client/audio/synth.ts`), unlocked lazily on the first pointer interaction, with a persistent mute toggle in the top bar:
- **Blade Drag Tick:** Ultra-soft filtered noise brush when passing 15° increments.
- **Clean Slice:** Crisp band-passed noise swoosh + warm woody thock (duration 110ms).
- **Blocked Pillar / Fragile Warning:** Muted low marimba double-thud (180Hz → 140Hz).
- **Piece Reveal:** Pentatonic harmonic chime scaled to accuracy (higher/brighter chord for ≥ 95%, celebratory 3-note arpeggio for ≥ 98%).
- **Daily Complete:** Warm acoustic stamp + brass bell flourish.
