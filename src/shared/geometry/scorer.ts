import type {
  BoardItem,
  CutLine,
  Polygon,
  RoundResult,
  RoundSpec,
  Vec2,
} from '../types';
import { applyCuts, signedDistance, type HalfPlane } from './clipper';
import { cutToHalfPlane, houghDistance } from './hough';
import { cutIntersectsCircle } from './intersections';
import { area, centroid, pointInPolygon, totalArea, vdist } from './polygon';

export type ScoreOptions = {
  /** Round 5 consensus cut; falls back to the puzzle's cold-start prior. */
  consensusCut?: CutLine;
  /** Include the hidden par solution in the returned result. */
  revealPar?: boolean;
  /** Zero-based index of this round (for the result payload). */
  roundIndex?: number;
};

export type ScoredRound = RoundResult & {
  invalidCuts: boolean;
  pieceCountPenalty: number;
  sliverCount: number;
  /** Extra human-readable constraint notes for the reveal card. */
  notes: string[];
  parCuts?: CutLine[];
};

/** Area-weighted centroid of the whole board. */
export function boardOrigin(spec: RoundSpec): Vec2 {
  let total = 0;
  let x = 0;
  let y = 0;
  for (const shape of spec.shapes) {
    const a = area(shape);
    const c = centroid(shape);
    total += a;
    x += c.x * a;
    y += c.y * a;
  }
  return total > 0 ? { x: x / total, y: y / total } : { x: 500, y: 500 };
}

export function boardRadius(spec: RoundSpec, origin: Vec2 = boardOrigin(spec)): number {
  let max = 1;
  for (const shape of spec.shapes) {
    for (const p of shape) {
      const d = vdist(p, origin);
      if (d > max) max = d;
    }
  }
  return max;
}

export function boardBounds(spec: RoundSpec): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const shape of spec.shapes) {
    for (const p of shape) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  return { minX, minY, maxX, maxY };
}

const SLIVER_FRACTION = 0.0015;

function areaCurve(error: number): number {
  return 100 * Math.max(0, 1 - 2.2 * Math.pow(Math.max(0, error), 0.85));
}

function clampScore(v: number): number {
  return Math.max(0, Math.min(100, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Total-variation area error with zero-padding when piece counts differ. */
function tvError(actual: number[], targets: number[]): number {
  const len = Math.max(actual.length, targets.length);
  const a = [...actual].sort((x, y) => y - x);
  const t = [...targets].sort((x, y) => y - x);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += Math.abs((a[i] ?? 0) - (t[i] ?? 0));
  }
  return sum / 2;
}

function piecesContaining(pieces: Polygon[], item: BoardItem): number[] {
  const hits: number[] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (pointInPolygon(item.at, pieces[i]!)) hits.push(i);
  }
  return hits;
}

/**
 * Exact round scorer shared by the client preview and the server's
 * authoritative validation. Pure and deterministic.
 */
export function scoreRound(
  spec: RoundSpec,
  cuts: CutLine[],
  options: ScoreOptions = {}
): ScoredRound {
  const origin = boardOrigin(spec);
  const radius = boardRadius(spec, origin);
  const totalShapeArea = totalArea(spec.shapes);
  const lines: HalfPlane[] = cuts.slice(0, spec.cutBudget).map((c) => cutToHalfPlane(c, origin));

  // All pieces, then a single sliver filter pass.
  const rawPieces = applyCuts(spec.shapes, lines);
  const kept = rawPieces.filter((p) => area(p) >= SLIVER_FRACTION * totalShapeArea);
  const keptArea = totalArea(kept);
  const fractions = kept.map((p) => (keptArea > 0 ? area(p) / keptArea : 0));

  const notes: string[] = [];

  // ---- Round 5: crowd consensus ------------------------------------------
  if (spec.kind === 'reddit_split') {
    const playerCut = cuts[0] ?? spec.priorCut ?? { theta: 0, rho: 0 };
    const consensus = options.consensusCut ?? spec.priorCut ?? playerCut;
    const d = houghDistance(playerCut, consensus, radius);
    const crowdScore = Math.max(
      0,
      Math.min(100, 100 * Math.max(0, 1 - 1.35 * Math.pow(d, 0.9)))
    );
    return {
      roundIndex: options.roundIndex ?? 4,
      areaScore: crowdScore,
      constraintScore: 100,
      roundScore: round1(crowdScore),
      pieces: kept,
      cutLines: cuts,
      pieceScores: [],
      invalidCuts: false,
      pieceCountPenalty: 0,
      sliverCount: rawPieces.length - kept.length,
      notes,
      ...(options.revealPar && spec.priorCut ? { parCuts: [spec.priorCut] } : {}),
    };
  }

  const targets = spec.targets;
  const k = targets.length;
  const m = kept.length;
  const pieceCountPenalty = 15 * Math.abs(m - k);
  if (m !== k) notes.push(`Piece count ${m} vs ${k}`);

  // ---- Area error ---------------------------------------------------------
  let areaError: number;
  if (spec.kind === 'unequal_heirs') {
    // Pair pieces to targets through their bound treasures, greedily fill rest.
    const assignment = new Map<number, number>(); // target -> piece
    const usedPieces = new Set<number>();
    const treasures = spec.items.filter((i) => i.kind === 'treasure');
    for (const item of treasures) {
      if (item.targetPiece === undefined) continue;
      const hits = piecesContaining(kept, item);
      const hit = hits[0];
      if (hit !== undefined && !usedPieces.has(hit) && !assignment.has(item.targetPiece)) {
        assignment.set(item.targetPiece, hit);
        usedPieces.add(hit);
      }
    }
    for (let t = 0; t < k; t++) {
      if (assignment.has(t)) continue;
      let best = -1;
      let bestDiff = Infinity;
      for (let p = 0; p < m; p++) {
        if (usedPieces.has(p)) continue;
        const diff = Math.abs((fractions[p] ?? 0) - (targets[t] ?? 0));
        if (diff < bestDiff) {
          bestDiff = diff;
          best = p;
        }
      }
      if (best >= 0) {
        assignment.set(t, best);
        usedPieces.add(best);
      }
    }
    let sum = 0;
    for (let t = 0; t < k; t++) {
      const p = assignment.get(t);
      sum += Math.abs((p === undefined ? 0 : fractions[p] ?? 0) - (targets[t] ?? 0));
    }
    areaError = sum / 2;
  } else {
    areaError = tvError(fractions, targets);
  }

  const areaScore = areaCurve(areaError);

  // ---- Constraint score ---------------------------------------------------
  let constraintScore = 100;
  let invalidCuts = false;

  if (spec.kind === 'ham_sandwich') {
    const line = lines[0];
    const toppings = spec.items.filter((i) => i.kind === 'topping');
    let sliced = 0;
    if (line) {
      const groups = new Map<string, { pos: number; neg: number; total: number }>();
      for (const item of toppings) {
        const group = item.group ?? item.id;
        const entry = groups.get(group) ?? { pos: 0, neg: 0, total: 0 };
        const d = signedDistance(line, item.at);
        if (Math.abs(d) < item.radius) {
          sliced++;
          entry.pos += 0.5;
          entry.neg += 0.5;
        } else if (d >= 0) {
          entry.pos += 1;
        } else {
          entry.neg += 1;
        }
        entry.total += 1;
        groups.set(group, entry);
      }
      let paritySum = 0;
      for (const entry of groups.values()) {
        if (entry.total === 0) continue;
        paritySum += (Math.abs(entry.pos - entry.neg) / entry.total) * 100;
      }
      const parity = groups.size > 0 ? paritySum / groups.size : 0;
      constraintScore = clampScore(100 - parity - 4 * sliced);
      if (sliced > 0) notes.push(`${sliced} topping${sliced === 1 ? '' : 's'} sliced`);
    } else {
      constraintScore = 0;
      notes.push('No cut made');
    }
  } else if (spec.kind === 'pillar_split') {
    const pillars = spec.items.filter((i) => i.kind === 'pillar');
    invalidCuts = lines.some((line) =>
      pillars.some((p) => cutIntersectsCircle(line, p.at, p.radius))
    );
    constraintScore = invalidCuts ? 0 : 100;
    if (invalidCuts) notes.push('Cut crosses a pillar');
  } else if (spec.kind === 'unequal_heirs') {
    const treasures = spec.items.filter((i) => i.kind === 'treasure');
    const perTreasure = 100 / Math.max(1, treasures.length);
    let penalty = 0;
    for (const item of treasures) {
      if (piecesContaining(kept, item).length !== 1) penalty += perTreasure;
    }
    for (const piece of kept) {
      const count = treasures.filter((t) => pointInPolygon(t.at, piece)).length;
      if (count !== 1) penalty += perTreasure;
    }
    constraintScore = clampScore(100 - penalty);
    if (penalty > 0) notes.push('Treasure share mismatch');
  } else if (spec.kind === 'master_portion') {
    const fragiles = spec.items.filter((i) => i.kind === 'fragile');
    invalidCuts = lines.some((line) =>
      fragiles.some((f) => cutIntersectsCircle(line, f.at, f.radius))
    );
    let garnishPenalty = 0;
    for (const piece of kept) {
      const count = spec.items.filter(
        (i) => i.kind === 'garnish' && pointInPolygon(i.at, piece)
      ).length;
      if (count !== 1) garnishPenalty += 25;
    }
    constraintScore = invalidCuts ? 0 : clampScore(100 - garnishPenalty);
    if (invalidCuts) notes.push('Cut crosses a fragile centerpiece');
    if (garnishPenalty > 0) notes.push('Garnish distribution off');
  }

  // ---- Round score --------------------------------------------------------
  const weighted = clampScore(0.7 * areaScore + 0.3 * constraintScore);
  const roundScore =
    spec.kind === 'pillar_split'
      ? round1(clampScore(areaScore - pieceCountPenalty))
      : round1(clampScore(weighted - pieceCountPenalty));

  const result: ScoredRound = {
    roundIndex: options.roundIndex ?? 0,
    areaScore: round1(areaScore),
    constraintScore: round1(constraintScore),
    roundScore,
    pieces: kept,
    cutLines: cuts,
    pieceScores: kept.map((_, i) => ({
      areaFraction: fractions[i] ?? 0,
      targetFraction: targets[i] ?? 0,
    })),
    invalidCuts,
    pieceCountPenalty,
    sliverCount: rawPieces.length - kept.length,
    notes,
  };
  if (options.revealPar && spec.parCuts) {
    result.parCuts = spec.parCuts;
  }
  return result;
}

/** Medal tier for a daily composite score. */
export function medalFor(score: number): { title: string; icon: string } {
  if (score >= 97) return { title: 'Master Carver', icon: '🏆' };
  if (score >= 92) return { title: 'Precision Artisan', icon: '🥇' };
  if (score >= 84) return { title: 'Fair Divider', icon: '🥈' };
  if (score >= 70) return { title: 'Close Enough', icon: '🥉' };
  return { title: 'Chaotic Slicer', icon: '🔪' };
}
