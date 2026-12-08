/**
 * Fair Share puzzle-pack generator.
 *
 * Builds deterministic, solver-verified daily packs for the seven themes and
 * writes `src/shared/data/dailyPacks.json`.
 *
 * Determinism: every random draw comes from `mulberry32` seeded by
 * `hashString(baseSeed:day:round)`; the JSON is a pure function of the CLI
 * arguments. No clocks, no `Math.random`, no filesystem-dependent input.
 *
 * Usage:
 *   npx tsx tools/generate-puzzles.ts --days=21
 *   npx tsx tools/generate-puzzles.ts --days=60 --seed=123 --out=src/shared/data/dailyPacks.json
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type {
  BoardItem,
  BoardItemKind,
  CutLine,
  DailyPack,
  Polygon,
  RoundKind,
  RoundSpec,
  ThemeId,
  Vec2,
} from '../src/shared/types';
import { hashString, mulberry32, type Rng } from '../src/shared/rng';
import { isIslandGroup, pickShape } from '../src/shared/data/shapes';
import { THEME_ORDER } from '../src/shared/data/themes';
import { applyCuts, splitPolygonsByLine, type HalfPlane } from '../src/shared/geometry/clipper';
import { cutToHalfPlane, normalizeCut } from '../src/shared/geometry/hough';
import { circleInsidePolygon, distancePointToLine } from '../src/shared/geometry/intersections';
import { area, boundingBox, pointInPolygon, totalArea } from '../src/shared/geometry/polygon';
import { boardOrigin, boardRadius, scoreRound } from '../src/shared/geometry/scorer';
import { computePriorCut, solveRound, type SolveResult } from '../src/shared/geometry/solver';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ROUND_KINDS: readonly RoundKind[] = [
  'ham_sandwich',
  'pillar_split',
  'unequal_heirs',
  'master_portion',
  'reddit_split',
];

const ITEM_RADIUS: Record<BoardItemKind, number> = {
  topping: 14,
  pillar: 22,
  treasure: 10,
  garnish: 10,
  fragile: 16,
};

/** Minimum verified par score per round. R4 is allowed to sit just under 99. */
const PAR_TARGET: Record<RoundKind, number> = {
  ham_sandwich: 99,
  pillar_split: 99,
  unequal_heirs: 99,
  master_portion: 98.5,
  reddit_split: 100,
};

/** Solver early-exit target, slightly above PAR_TARGET so rounding is safe. */
const SOLVE_TARGET: Record<RoundKind, number> = {
  ham_sandwich: 99.2,
  pillar_split: 99.2,
  unequal_heirs: 99.2,
  master_portion: 98.7,
  reddit_split: 100,
};

const MAX_ATTEMPTS = 10;
const MIN_STRATEGY_SCORE = 95;
const PREFER_STRATEGY_ATTEMPTS = 4;

const TOPPING_NAMES: Record<ThemeId, readonly [string, string]> = {
  bakery: ['fig', 'rosemary'],
  blueprints: ['skylight', 'potted-tree'],
  'stained-glass': ['ruby', 'sapphire'],
  bento: ['salmon-roe', 'edamame'],
  archipelago: ['lighthouse', 'shell'],
  quilt: ['brass-button', 'embroidered-bird'],
  botanical: ['seed-pod', 'ladybug'],
};

const TREASURE_NAMES: readonly [string, string, string] = ['crown', 'compass', 'key'];

const TARGET_SETS: readonly (readonly [number, number, number])[] = [
  [0.5, 0.3, 0.2],
  [0.45, 0.3, 0.25],
  [0.4, 0.35, 0.25],
  [0.55, 0.25, 0.2],
];

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

type BuiltRound = {
  spec: RoundSpec;
  parScore: number;
  strategyCount: number;
  attempts: number;
};

type LineGuard = { line: HalfPlane; clearance: number };

type GeneratedBank = { version: 1; packs: DailyPack[] };

/** Board units are ~0.3 px on a phone: hundredths are invisible but shrink JSON. */
function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

function makeItem(
  id: string,
  kind: BoardItemKind,
  at: Vec2,
  radius: number,
  extra: { group?: string; targetPiece?: number } = {}
): BoardItem {
  const item: BoardItem = {
    id,
    kind,
    at: { x: roundCoord(at.x), y: roundCoord(at.y) },
    radius,
  };
  if (extra.group !== undefined) item.group = extra.group;
  if (extra.targetPiece !== undefined) item.targetPiece = extra.targetPiece;
  return item;
}

function withPar(spec: RoundSpec, cuts: readonly CutLine[]): RoundSpec {
  return { ...spec, parCuts: cuts.map((cut) => normalizeCut(cut)) };
}

function strategyCount(result: SolveResult, minScore = MIN_STRATEGY_SCORE): number {
  return result.strategies.filter((candidate) => candidate.score >= minScore).length;
}

function cutLinesFor(cuts: readonly CutLine[], origin: Vec2): HalfPlane[] {
  return cuts.map((cut) => cutToHalfPlane(cut, origin));
}

/** Every obstacle keeps a margin from every par cut (fairness, not just validity). */
function obstaclesClearOfPar(
  cuts: readonly CutLine[],
  origin: Vec2,
  items: readonly BoardItem[],
  kinds: readonly BoardItemKind[],
  margin: number
): boolean {
  const lines = cutLinesFor(cuts, origin);
  return items.every(
    (item) =>
      !kinds.includes(item.kind) ||
      lines.every((line) => distancePointToLine(item.at, line) > item.radius + margin)
  );
}

/** Keep the cold-start prior on the board, roughly balancing area when it is not. */
function sensiblePrior(spec: RoundSpec, prior: CutLine): CutLine {
  const origin = boardOrigin(spec);
  const radius = boardRadius(spec, origin);
  const line = cutToHalfPlane(prior, origin);
  const total = totalArea(spec.shapes);
  const positive = totalArea(splitPolygonsByLine(spec.shapes, line).positive);
  const fraction = total > 0 ? positive / total : 0.5;
  if (fraction >= 0.2 && fraction <= 0.8) return prior;
  return bisectCut(spec.shapes, origin, radius, prior.theta, 0.5);
}

// ---------------------------------------------------------------------------
// Board selection
// ---------------------------------------------------------------------------

type BoardMode = 'single' | 'any' | 'islands';

/**
 * Pick a board for a round. Objective rounds need one connected polygon
 * (island groups would inflate the piece count); the subjective round prefers
 * island groups when the theme has them.
 */
function chooseBoard(rng: Rng, theme: ThemeId, variantBase: number, mode: BoardMode): Polygon[] {
  let fallback: Polygon[] | null = null;
  for (let i = 0; i < 32; i++) {
    const shape = pickShape(theme, rng, variantBase + i);
    const group = isIslandGroup(shape);
    const polygons = group ? shape : [shape];
    if (mode === 'single' && group) {
      fallback ??= polygons;
      continue;
    }
    if (mode === 'islands' && !group) {
      fallback ??= polygons;
      continue;
    }
    return polygons;
  }
  if (fallback) return fallback;
  throw new Error(`No usable ${mode} board for theme ${theme}`);
}

// ---------------------------------------------------------------------------
// Item placement
// ---------------------------------------------------------------------------

function randomPointInPoly(rng: Rng, poly: Polygon, attempts = 60): Vec2 | null {
  const box = boundingBox(poly);
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  if (w <= 0 || h <= 0) return null;
  for (let i = 0; i < attempts; i++) {
    const p = { x: box.minX + rng() * w, y: box.minY + rng() * h };
    if (pointInPolygon(p, poly)) return p;
  }
  return null;
}

function shapeWeighted(rng: Rng, shapes: readonly Polygon[]): Polygon {
  const total = shapes.reduce((sum, shape) => sum + area(shape), 0);
  let roll = rng() * total;
  for (const shape of shapes) {
    roll -= area(shape);
    if (roll <= 0) return shape;
  }
  return shapes[0]!;
}

function spacingOk(
  p: Vec2,
  radius: number,
  existing: readonly BoardItem[],
  gap: number
): boolean {
  return existing.every(
    (item) => Math.hypot(item.at.x - p.x, item.at.y - p.y) >= item.radius + radius + gap
  );
}

function itemOk(
  p: Vec2,
  radius: number,
  shape: Polygon,
  guards: readonly LineGuard[],
  existing: readonly BoardItem[],
  gap: number
): boolean {
  if (!circleInsidePolygon(p, radius + 2, shape)) return false;
  if (guards.some((guard) => distancePointToLine(p, guard.line) < guard.clearance + radius)) {
    return false;
  }
  return spacingOk(p, radius, existing, gap);
}

/** Place one item anywhere in the board, clear of guards and other items. */
function placeItem(
  rng: Rng,
  shapes: readonly Polygon[],
  radius: number,
  guards: readonly LineGuard[],
  existing: readonly BoardItem[],
  gap = 12
): Vec2 | null {
  for (let attempt = 0; attempt < 500; attempt++) {
    const shape = shapeWeighted(rng, shapes);
    const p = randomPointInPoly(rng, shape, 40);
    if (!p) continue;
    if (itemOk(p, radius, shape, guards, existing, gap)) return p;
  }
  return null;
}

/** Place one item inside a specific piece, clear of the piece's cut lines. */
function placeInsidePiece(
  rng: Rng,
  piece: Polygon,
  radius: number,
  lines: readonly HalfPlane[],
  existing: readonly BoardItem[],
  gap = 10
): Vec2 | null {
  const guards: LineGuard[] = lines.map((line) => ({ line, clearance: 8 }));
  for (let attempt = 0; attempt < 400; attempt++) {
    const p = randomPointInPoly(rng, piece, 40);
    if (!p) continue;
    if (itemOk(p, radius, piece, guards, existing, gap)) return p;
  }
  return null;
}

function reflect(p: Vec2, line: HalfPlane): Vec2 {
  const d = p.x * line.normal.x + p.y * line.normal.y - line.offset;
  return { x: p.x - 2 * d * line.normal.x, y: p.y - 2 * d * line.normal.y };
}

/** Two toppings mirrored across the cut: exact parity at that line. */
function placeMirroredPair(
  rng: Rng,
  shape: Polygon,
  line: HalfPlane,
  radius: number,
  existing: readonly BoardItem[]
): [Vec2, Vec2] | null {
  for (let attempt = 0; attempt < 300; attempt++) {
    const p = randomPointInPoly(rng, shape, 30);
    if (!p) continue;
    if (!circleInsidePolygon(p, radius + 2, shape)) continue;
    if (distancePointToLine(p, line) < radius + 8) continue;
    if (!spacingOk(p, radius, existing, 10)) continue;
    const q = reflect(p, line);
    if (!circleInsidePolygon(q, radius + 2, shape)) continue;
    if (!spacingOk(q, radius, existing, 10)) continue;
    const probe = makeItem('probe', 'topping', p, radius);
    if (!spacingOk(q, radius, [...existing, probe], 10)) continue;
    return [p, q];
  }
  return null;
}

// ---------------------------------------------------------------------------
// Cut math
// ---------------------------------------------------------------------------

/** Bisect rho so the positive half-plane holds `target` of the board area. */
function bisectCut(
  shapes: readonly Polygon[],
  origin: Vec2,
  radius: number,
  theta: number,
  target: number
): CutLine {
  const total = totalArea([...shapes]);
  let lo = -radius;
  let hi = radius;
  for (let i = 0; i < 46; i++) {
    const mid = (lo + hi) / 2;
    const line = cutToHalfPlane({ theta, rho: mid }, origin);
    const fraction = total > 0 ? totalArea(splitPolygonsByLine([...shapes], line).positive) / total : 0;
    if (fraction > target) lo = mid;
    else hi = mid;
  }
  return normalizeCut({ theta, rho: (lo + hi) / 2 });
}

// ---------------------------------------------------------------------------
// Round 1 - ham sandwich (1 cut, equal area + topping parity)
// ---------------------------------------------------------------------------

function buildHamSandwich(theme: ThemeId, rng: Rng, seed: number): BuiltRound {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const shapes = chooseBoard(rng, theme, attempt, 'single');
    const base: RoundSpec = {
      kind: 'ham_sandwich',
      cutBudget: 1,
      targets: [0.5, 0.5],
      shapes,
      items: [],
    };
    const pre = solveRound(base, { seed, restarts: 0, maxEvals: 80, targetScore: 99.5 });
    const cut = pre.best.cuts[0];
    if (!cut) continue;
    const line = cutToHalfPlane(cut, boardOrigin(base));

    const names = TOPPING_NAMES[theme];
    const groups: { group: string; pairs: number }[] = [
      { group: names[0], pairs: 1 + Math.floor(rng() * 2) },
      { group: names[1], pairs: 1 },
    ];
    const items: BoardItem[] = [];
    let placed = true;
    for (const group of groups) {
      for (let pair = 0; pair < group.pairs; pair++) {
        const points = placeMirroredPair(rng, shapes[0]!, line, ITEM_RADIUS.topping, items);
        if (!points) {
          placed = false;
          break;
        }
        items.push(
          makeItem(`r1-${group.group}-${pair}-a`, 'topping', points[0], ITEM_RADIUS.topping, {
            group: group.group,
          })
        );
        items.push(
          makeItem(`r1-${group.group}-${pair}-b`, 'topping', points[1], ITEM_RADIUS.topping, {
            group: group.group,
          })
        );
      }
      if (!placed) break;
    }
    if (!placed) continue;

    const spec: RoundSpec = { ...base, items };
    const solved = solveRound(spec, {
      seed: seed + 1,
      restarts: 1,
      maxEvals: 120,
      targetScore: SOLVE_TARGET.ham_sandwich,
    });
    if (solved.best.score < PAR_TARGET.ham_sandwich) continue;
    const scored = scoreRound(spec, solved.best.cuts);
    if (scored.roundScore < PAR_TARGET.ham_sandwich) continue;
    if (scored.notes.some((note) => note.includes('sliced'))) continue;

    return {
      spec: withPar(spec, solved.best.cuts),
      parScore: scored.roundScore,
      strategyCount: strategyCount(solved),
      attempts: attempt + 1,
    };
  }
  throw new Error(`Could not build a solvable ham_sandwich for ${theme}`);
}

// ---------------------------------------------------------------------------
// Round 2 - pillar split (2 cuts, equal thirds, impassable pillars)
// ---------------------------------------------------------------------------

function buildPillarSplit(theme: ThemeId, rng: Rng, seed: number): BuiltRound {
  let fallback: BuiltRound | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const shapes = chooseBoard(rng, theme, attempt, 'single');
    const base: RoundSpec = {
      kind: 'pillar_split',
      cutBudget: 2,
      targets: [1 / 3, 1 / 3, 1 - 2 / 3],
      shapes,
      items: [],
    };
    const pre = solveRound(base, { seed, restarts: 0, maxEvals: 100, targetScore: 99.5 });
    const cuts = pre.best.cuts;
    if (cuts.length !== 2) continue;
    if (scoreRound(base, cuts).pieces.length !== 3) continue;

    const lines = cutLinesFor(cuts, boardOrigin(base));
    const items: BoardItem[] = [];
    const pillars = 1 + Math.floor(rng() * 2);
    let placed = true;
    for (let i = 0; i < pillars; i++) {
      const at = placeItem(
        rng,
        shapes,
        ITEM_RADIUS.pillar,
        lines.map((line) => ({ line, clearance: 16 })),
        items,
        14
      );
      if (!at) {
        placed = false;
        break;
      }
      items.push(makeItem(`r2-pillar-${i}`, 'pillar', at, ITEM_RADIUS.pillar));
    }
    if (!placed) continue;

    const spec: RoundSpec = { ...base, items };
    const solved = solveRound(spec, {
      seed: seed + 1,
      restarts: 2,
      maxEvals: 220,
      targetScore: SOLVE_TARGET.pillar_split,
    });
    if (solved.best.score < PAR_TARGET.pillar_split) continue;
    const scored = scoreRound(spec, solved.best.cuts);
    if (scored.roundScore < PAR_TARGET.pillar_split || scored.invalidCuts) continue;
    if (!obstaclesClearOfPar(solved.best.cuts, boardOrigin(spec), items, ['pillar'], 8)) continue;

    const built: BuiltRound = {
      spec: withPar(spec, solved.best.cuts),
      parScore: scored.roundScore,
      strategyCount: strategyCount(solved),
      attempts: attempt + 1,
    };
    if (built.strategyCount >= 2) return built;
    if (!fallback) fallback = built;
    if (attempt >= PREFER_STRATEGY_ATTEMPTS && fallback) return fallback;
  }
  if (fallback) return fallback;
  throw new Error(`Could not build a solvable pillar_split for ${theme}`);
}

// ---------------------------------------------------------------------------
// Round 3 - unequal heirs (2 cuts, target ratios, bound treasures)
// ---------------------------------------------------------------------------

function buildUnequalHeirs(theme: ThemeId, rng: Rng, seed: number): BuiltRound {
  let fallback: BuiltRound | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const shapes = chooseBoard(rng, theme, attempt, 'single');
    const targetSet = TARGET_SETS[Math.floor(rng() * TARGET_SETS.length)]!;
    const targets = [...targetSet];
    const base: RoundSpec = {
      kind: 'unequal_heirs',
      cutBudget: 2,
      targets,
      shapes,
      items: [],
    };
    const origin = boardOrigin(base);
    const radius = boardRadius(base, origin);
    const theta = rng() < 0.5 ? 0 : Math.PI / 2;
    const cuts = [
      bisectCut(shapes, origin, radius, theta, targets[0]!),
      bisectCut(shapes, origin, radius, theta, targets[0]! + targets[1]!),
    ];
    const lines = cutLinesFor(cuts, origin);
    const pieces = applyCuts(shapes, lines);
    if (pieces.length !== 3) continue;
    const total = totalArea(pieces);
    if (total <= 0) continue;
    const fractions = pieces.map((piece) => area(piece) / total);

    const used = new Set<number>();
    const items: BoardItem[] = [];
    let placed = true;
    for (let target = 0; target < targets.length; target++) {
      let bestPiece = -1;
      let bestDiff = Infinity;
      for (let p = 0; p < pieces.length; p++) {
        if (used.has(p)) continue;
        const diff = Math.abs(fractions[p]! - targets[target]!);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestPiece = p;
        }
      }
      if (bestPiece < 0) {
        placed = false;
        break;
      }
      used.add(bestPiece);
      const at = placeInsidePiece(
        rng,
        pieces[bestPiece]!,
        ITEM_RADIUS.treasure,
        lines,
        items
      );
      if (!at) {
        placed = false;
        break;
      }
      items.push(
        makeItem(`r3-${TREASURE_NAMES[target] ?? `heir-${target}`}`, 'treasure', at, ITEM_RADIUS.treasure, {
          targetPiece: target,
        })
      );
    }
    if (!placed) continue;

    const spec: RoundSpec = { ...base, items };
    const solved = solveRound(spec, {
      seed: seed + 1,
      restarts: 2,
      maxEvals: 220,
      targetScore: SOLVE_TARGET.unequal_heirs,
    });
    if (solved.best.score < PAR_TARGET.unequal_heirs) continue;
    const scored = scoreRound(spec, solved.best.cuts);
    if (scored.roundScore < PAR_TARGET.unequal_heirs) continue;
    if (scored.constraintScore < 99.9) continue;

    const built: BuiltRound = {
      spec: withPar(spec, solved.best.cuts),
      parScore: scored.roundScore,
      strategyCount: strategyCount(solved),
      attempts: attempt + 1,
    };
    if (built.strategyCount >= 2) return built;
    if (!fallback) fallback = built;
    if (attempt >= 2 && fallback) return fallback;
  }
  if (fallback) return fallback;
  throw new Error(`Could not build a solvable unequal_heirs for ${theme}`);
}

// ---------------------------------------------------------------------------
// Round 4 - master portion (3 cuts, quarters, 4 garnishes, fragile pieces)
// ---------------------------------------------------------------------------

function buildMasterPortion(theme: ThemeId, rng: Rng, seed: number): BuiltRound {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const shapes = chooseBoard(rng, theme, attempt, 'single');
    const base: RoundSpec = {
      kind: 'master_portion',
      cutBudget: 3,
      targets: [0.25, 0.25, 0.25, 0.25],
      shapes,
      items: [],
    };
    const origin = boardOrigin(base);
    const radius = boardRadius(base, origin);
    const theta = rng() < 0.5 ? 0 : Math.PI / 2;
    const cuts = [
      bisectCut(shapes, origin, radius, theta, 0.25),
      bisectCut(shapes, origin, radius, theta, 0.5),
      bisectCut(shapes, origin, radius, theta, 0.75),
    ];
    const lines = cutLinesFor(cuts, origin);
    const pieces = applyCuts(shapes, lines);
    if (pieces.length !== 4) continue;

    const items: BoardItem[] = [];
    let placed = true;
    for (let p = 0; p < pieces.length; p++) {
      const at = placeInsidePiece(rng, pieces[p]!, ITEM_RADIUS.garnish, lines, items);
      if (!at) {
        placed = false;
        break;
      }
      items.push(makeItem(`r4-garnish-${p}`, 'garnish', at, ITEM_RADIUS.garnish));
    }
    if (!placed) continue;

    const fragiles = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < fragiles; i++) {
      const at = placeItem(
        rng,
        shapes,
        ITEM_RADIUS.fragile,
        lines.map((line) => ({ line, clearance: 18 })),
        items,
        16
      );
      if (!at) {
        placed = false;
        break;
      }
      items.push(makeItem(`r4-fragile-${i}`, 'fragile', at, ITEM_RADIUS.fragile));
    }
    if (!placed) continue;

    const spec: RoundSpec = { ...base, items };
    const solved = solveRound(spec, {
      seed: seed + 1,
      restarts: 2,
      maxEvals: 260,
      targetScore: SOLVE_TARGET.master_portion,
    });
    if (solved.best.score < PAR_TARGET.master_portion) continue;
    const scored = scoreRound(spec, solved.best.cuts);
    if (scored.roundScore < PAR_TARGET.master_portion) continue;
    if (scored.invalidCuts || scored.constraintScore < 99.9) continue;
    if (!obstaclesClearOfPar(solved.best.cuts, boardOrigin(spec), items, ['fragile'], 8)) continue;

    return {
      spec: withPar(spec, solved.best.cuts),
      parScore: scored.roundScore,
      strategyCount: strategyCount(solved),
      attempts: attempt + 1,
    };
  }
  throw new Error(`Could not build a solvable master_portion for ${theme}`);
}

// ---------------------------------------------------------------------------
// Round 5 - reddit split (1 subjective cut, cold-start prior)
// ---------------------------------------------------------------------------

function buildRedditSplit(theme: ThemeId, rng: Rng, _seed: number): BuiltRound {
  const shapes = chooseBoard(rng, theme, 5, 'islands');
  const items: BoardItem[] = [];
  const names = TOPPING_NAMES[theme];

  const toppingCount = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < toppingCount; i++) {
    const at = placeItem(rng, shapes, ITEM_RADIUS.topping, [], items, 10);
    if (!at) continue;
    items.push(
      makeItem(`r5-topping-${i}`, 'topping', at, ITEM_RADIUS.topping, {
        group: names[i % 2]!,
      })
    );
  }

  const treasureCount = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < treasureCount; i++) {
    const at = placeItem(rng, shapes, ITEM_RADIUS.treasure, [], items, 10);
    if (!at) continue;
    items.push(
      makeItem(`r5-treasure-${i}`, 'treasure', at, ITEM_RADIUS.treasure, {
        group: i === 0 ? 'heirloom' : 'relic',
      })
    );
  }

  const garnishCount = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < garnishCount; i++) {
    const at = placeItem(rng, shapes, ITEM_RADIUS.garnish, [], items, 10);
    if (!at) continue;
    items.push(makeItem(`r5-garnish-${i}`, 'garnish', at, ITEM_RADIUS.garnish));
  }

  if (rng() < 0.6) {
    const at = placeItem(rng, shapes, ITEM_RADIUS.fragile, [], items, 12);
    if (at) items.push(makeItem('r5-fragile-0', 'fragile', at, ITEM_RADIUS.fragile));
  }

  const base: RoundSpec = {
    kind: 'reddit_split',
    cutBudget: 1,
    targets: [],
    shapes,
    items,
  };
  const priorCut = normalizeCut(sensiblePrior(base, computePriorCut(base)));
  return {
    spec: { ...base, priorCut },
    parScore: 100,
    strategyCount: 1,
    attempts: 1,
  };
}

// ---------------------------------------------------------------------------
// Pack assembly
// ---------------------------------------------------------------------------

const ROUND_BUILDERS: readonly ((
  theme: ThemeId,
  rng: Rng,
  seed: number
) => BuiltRound)[] = [
  buildHamSandwich,
  buildPillarSplit,
  buildUnequalHeirs,
  buildMasterPortion,
  buildRedditSplit,
];

function buildPack(dayIndex: number, baseSeed: number): { pack: DailyPack; built: BuiltRound[] } {
  const themeId = THEME_ORDER[dayIndex % THEME_ORDER.length]!;
  const built: BuiltRound[] = [];
  for (let roundIndex = 0; roundIndex < ROUND_BUILDERS.length; roundIndex++) {
    const rng = mulberry32(hashString(`fair-share:${baseSeed}:${dayIndex}:${roundIndex}`));
    const seed = hashString(`fair-share-solve:${baseSeed}:${dayIndex}:${roundIndex}`);
    built.push(ROUND_BUILDERS[roundIndex]!(themeId, rng, seed));
  }
  const rounds = built.map((b) => b.spec);
  const pack: DailyPack = {
    dayNumber: dayIndex + 1,
    themeId,
    rounds: [rounds[0]!, rounds[1]!, rounds[2]!, rounds[3]!, rounds[4]!],
  };
  return { pack, built };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

type CliOptions = { days: number; out: string; seed: number };

function parseCli(argv: readonly string[]): CliOptions {
  const options: CliOptions = {
    days: 21,
    out: resolve(process.cwd(), 'src/shared/data/dailyPacks.json'),
    seed: 20261208,
  };
  for (const arg of argv) {
    const eq = arg.indexOf('=');
    if (eq < 0) continue;
    const key = arg.slice(0, eq);
    const value = arg.slice(eq + 1);
    if (key === '--days') {
      const days = Number(value);
      if (Number.isFinite(days)) options.days = Math.max(1, Math.min(365, Math.floor(days)));
    } else if (key === '--seed') {
      const seed = Number(value);
      if (Number.isFinite(seed)) options.seed = Math.floor(seed);
    } else if (key === '--out') {
      options.out = resolve(process.cwd(), value);
    }
  }
  return options;
}

function summarizeScores(entries: readonly { kind: RoundKind; score: number }[]): void {
  for (const kind of ROUND_KINDS) {
    const scores = entries.filter((entry) => entry.kind === kind).map((entry) => entry.score);
    if (scores.length === 0) continue;
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    console.log(
      `  ${kind.padEnd(15)} n=${String(scores.length).padStart(3)}  min=${min.toFixed(2)}  mean=${mean.toFixed(2)}  max=${max.toFixed(2)}`
    );
  }
}

function summarizeStrategies(entries: readonly { kind: RoundKind; count: number }[]): void {
  for (const kind of ROUND_KINDS) {
    const counts = entries.filter((entry) => entry.kind === kind).map((entry) => entry.count);
    if (counts.length === 0) continue;
    const twoPlus = counts.filter((count) => count >= 2).length;
    const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
    console.log(`  ${kind.padEnd(15)} mean=${mean.toFixed(2)}  2+=${twoPlus}/${counts.length}`);
  }
}

function main(): void {
  const options = parseCli(process.argv.slice(2));
  const started = Date.now();
  const packs: DailyPack[] = [];
  const entries: { kind: RoundKind; score: number }[] = [];
  const strategyEntries: { kind: RoundKind; count: number }[] = [];
  let totalAttempts = 0;

  for (let day = 0; day < options.days; day++) {
    const { pack, built } = buildPack(day, options.seed);
    packs.push(pack);
    for (const round of built) {
      entries.push({ kind: round.spec.kind, score: round.parScore });
      strategyEntries.push({ kind: round.spec.kind, count: round.strategyCount });
      totalAttempts += round.attempts;
    }
    console.log(`pack ${day + 1}/${options.days} (${pack.themeId}) built`);
  }

  const bank: GeneratedBank = { version: 1, packs };
  const json = `${JSON.stringify(bank)}\n`;
  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, json, 'utf8');

  const twoPlus = strategyEntries.filter((entry) => entry.count >= 2).length;
  console.log('');
  console.log(`wrote ${options.out}`);
  console.log(`  packs: ${packs.length}  rounds: ${entries.length}  bytes: ${Buffer.byteLength(json, 'utf8')}`);
  console.log(`  fingerprint: ${hashString(json).toString(16).padStart(8, '0')}`);
  console.log(`  attempts: ${totalAttempts}  rounds with 2+ strategies: ${twoPlus}/${strategyEntries.length}`);
  console.log('  par score distribution:');
  summarizeScores(entries);
  console.log('  strategy families:');
  summarizeStrategies(strategyEntries);
  console.log(`  elapsed: ${Date.now() - started} ms`);
}

main();
