import type { CutLine, RoundSpec } from '../types';
import { mulberry32, type Rng } from '../rng';
import { splitPolygonsByLine } from './clipper';
import { cutToHalfPlane, houghDistance, normalizeCut } from './hough';
import { boardOrigin, boardRadius, scoreRound } from './scorer';
import { totalArea } from './polygon';

export type SolveOptions = {
  /** Number of local-search restarts for the multi-cut rounds. */
  restarts?: number;
  /** Deterministic seed. */
  seed?: number;
  /** Evaluation budget per restart. */
  maxEvals?: number;
  /** Early exit once a candidate reaches this score. */
  targetScore?: number;
};

export type SolveCandidate = { cuts: CutLine[]; score: number };

export type SolveResult = {
  best: SolveCandidate;
  /** Distinct local optima, best first (for crowd-heatmap richness checks). */
  strategies: SolveCandidate[];
};

const DEFAULTS: Required<SolveOptions> = {
  restarts: 10,
  seed: 20261208,
  maxEvals: 400,
  targetScore: 99.9,
};

function clampRho(rho: number, radius: number): number {
  return Math.max(-radius, Math.min(radius, rho));
}

function evaluate(spec: RoundSpec, cuts: CutLine[], consensus?: CutLine): number {
  return scoreRound(spec, cuts, consensus ? { consensusCut: consensus } : {}).roundScore;
}

/** Area of the positive half-plane for a single cut, as a fraction of the board. */
function positiveFraction(spec: RoundSpec, origin: { x: number; y: number }, theta: number, rho: number): number {
  const line = cutToHalfPlane({ theta, rho }, origin);
  const total = totalArea(spec.shapes);
  if (total <= 0) return 0;
  return totalArea(splitPolygonsByLine(spec.shapes, line).positive) / total;
}

/** Bisect rho so the positive side holds `targetFraction` of the board area. */
function bisectRho(
  spec: RoundSpec,
  origin: { x: number; y: number },
  theta: number,
  targetFraction: number,
  radius: number
): number {
  let lo = -radius;
  let hi = radius;
  for (let i = 0; i < 46; i++) {
    const mid = (lo + hi) / 2;
    if (positiveFraction(spec, origin, theta, mid) > targetFraction) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function dedupe(candidates: SolveCandidate[], minSeparation = 0.08): SolveCandidate[] {
  const out: SolveCandidate[] = [];
  for (const candidate of [...candidates].sort((a, b) => b.score - a.score)) {
    const distinct = out.every((existing) => {
      if (existing.cuts.length !== candidate.cuts.length) return true;
      const distances = candidate.cuts.map((cut) =>
        Math.min(...existing.cuts.map((other) => houghDistance(cut, other, 1)))
      );
      return distances.reduce((s, d) => s + d, 0) / distances.length > minSeparation;
    });
    if (distinct) out.push(candidate);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Round-specific strategies
// ---------------------------------------------------------------------------

function solveHamSandwich(spec: RoundSpec): SolveCandidate[] {
  const origin = boardOrigin(spec);
  const radius = boardRadius(spec, origin);
  const candidates: SolveCandidate[] = [];
  for (let deg = 0; deg < 180; deg += 2) {
    const theta = (deg * Math.PI) / 180;
    const rho = bisectRho(spec, origin, theta, 0.5, radius);
    const cuts = [{ theta, rho }];
    candidates.push({ cuts, score: evaluate(spec, cuts) });
  }
  return dedupe(candidates);
}

function solveParallelThirds(spec: RoundSpec, rng: Rng): SolveCandidate[] {
  const origin = boardOrigin(spec);
  const radius = boardRadius(spec, origin);
  const candidates: SolveCandidate[] = [];
  const angles: number[] = [];
  for (let deg = 0; deg < 180; deg += 6) angles.push((deg * Math.PI) / 180);
  for (let i = 0; i < 12; i++) angles.push(rng() * Math.PI);

  for (const theta of angles) {
    const rho1 = bisectRho(spec, origin, theta, 1 / 3, radius);
    const rho2 = bisectRho(spec, origin, theta, 2 / 3, radius);
    const cuts = [
      { theta, rho: rho1 },
      { theta, rho: rho2 },
    ];
    candidates.push({ cuts, score: evaluate(spec, cuts) });
  }
  return dedupe(candidates);
}

/** Coordinate pattern search with step halving. Deterministic for a given start. */
function localSearch(
  spec: RoundSpec,
  start: CutLine[],
  radius: number,
  maxEvals: number,
  targetScore: number
): SolveCandidate {
  let cuts = start.map((c) => normalizeCut({ theta: c.theta, rho: clampRho(c.rho, radius) }));
  let best: SolveCandidate = { cuts, score: evaluate(spec, cuts) };
  let stepTheta = 0.35;
  let stepRho = radius * 0.35;
  let evals = 1;

  while (evals < maxEvals && (stepTheta > 1e-3 || stepRho > 1e-3)) {
    if (best.score >= targetScore) break;
    let improved = false;
    for (let i = 0; i < cuts.length && evals < maxEvals; i++) {
      for (const delta of [
        { theta: stepTheta, rho: 0 },
        { theta: -stepTheta, rho: 0 },
        { theta: 0, rho: stepRho },
        { theta: 0, rho: -stepRho },
      ]) {
        const trial = cuts.map((c, idx) =>
          idx === i
            ? normalizeCut({
                theta: c.theta + delta.theta,
                rho: clampRho(c.rho + delta.rho, radius),
              })
            : c
        );
        const score = evaluate(spec, trial);
        evals++;
        if (score > best.score + 1e-9) {
          best = { cuts: trial, score };
          cuts = trial;
          improved = true;
        }
        if (evals >= maxEvals) break;
      }
    }
    if (!improved) {
      stepTheta /= 2;
      stepRho /= 2;
    }
  }
  return best;
}

function startsForTargets(
  spec: RoundSpec,
  origin: { x: number; y: number },
  radius: number
): CutLine[][] {
  const targets = spec.targets;
  const starts: CutLine[][] = [];
  const permutations = permutationsOf(targets.map((_, i) => i)).slice(0, 12);
  for (const perm of permutations) {
    const ordered = perm.map((i) => targets[i] ?? 0);
    // Parallel cuts along x and y at cumulative target positions.
    for (const axis of [0, 1] as const) {
      const theta = axis === 0 ? 0 : Math.PI / 2;
      const cuts: CutLine[] = [];
      let cumulative = 0;
      for (let i = 0; i < ordered.length - 1; i++) {
        cumulative += ordered[i] ?? 0;
        const rho = bisectRho(spec, origin, theta, cumulative, radius);
        cuts.push({ theta, rho });
      }
      starts.push(cuts);
    }
  }
  // A couple of crossing starts for Y/T-shaped solutions.
  if (spec.cutBudget >= 2) {
    starts.push([
      { theta: 0, rho: bisectRho(spec, origin, 0, 0.5, radius) },
      { theta: Math.PI / 2, rho: bisectRho(spec, origin, Math.PI / 2, 0.5, radius) },
    ]);
  }
  return starts;
}

function permutationsOf<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permutationsOf(rest)) out.push([items[i]!, ...tail]);
  }
  return out;
}

function padCuts(cuts: CutLine[], budget: number, radius: number): CutLine[] {
  const padded = [...cuts];
  let guard = 0;
  while (padded.length < budget && guard++ < budget) {
    // A harmless cut outside the board.
    padded.push({ theta: 0.123 * padded.length, rho: radius * 4 });
  }
  return padded;
}

// ---------------------------------------------------------------------------
// Round 5 prior: balanced by area and by item "desirability"
// ---------------------------------------------------------------------------

const ITEM_WEIGHT: Record<string, number> = {
  topping: 1,
  treasure: 3,
  garnish: 2,
  fragile: 0.5,
  pillar: 0,
};

export function computePriorCut(spec: RoundSpec): CutLine {
  const origin = boardOrigin(spec);
  const items = spec.items;

  // Weighted centroid of the items (falls back to the board origin).
  let wSum = 0;
  let cx = 0;
  let cy = 0;
  for (const item of items) {
    const w = ITEM_WEIGHT[item.kind] ?? 1;
    wSum += w;
    cx += item.at.x * w;
    cy += item.at.y * w;
  }
  const through = wSum > 0 ? { x: cx / wSum, y: cy / wSum } : origin;

  let bestTheta = 0;
  let bestImbalance = Infinity;
  for (let deg = 0; deg < 180; deg += 2) {
    const theta = (deg * Math.PI) / 180;
    const n = { x: Math.cos(theta), y: Math.sin(theta) };
    const offset = n.x * through.x + n.y * through.y;
    let pos = 0;
    let neg = 0;
    for (const item of items) {
      const w = ITEM_WEIGHT[item.kind] ?? 1;
      if (n.x * item.at.x + n.y * item.at.y - offset >= 0) pos += w;
      else neg += w;
    }
    const imbalance = Math.abs(pos - neg);
    if (imbalance < bestImbalance) {
      bestImbalance = imbalance;
      bestTheta = theta;
    }
  }

  // Convert to canonical cut relative to the board origin.
  const n = { x: Math.cos(bestTheta), y: Math.sin(bestTheta) };
  const offset = n.x * through.x + n.y * through.y;
  return normalizeCut({ theta: bestTheta, rho: offset - (origin.x * n.x + origin.y * n.y) });
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function solveRound(spec: RoundSpec, options: SolveOptions = {}): SolveResult {
  const opts = { ...DEFAULTS, ...options };
  const origin = boardOrigin(spec);
  const radius = boardRadius(spec, origin);
  const rng = mulberry32(opts.seed);

  let candidates: SolveCandidate[] = [];

  if (spec.kind === 'reddit_split') {
    const prior = spec.priorCut ?? computePriorCut(spec);
    candidates = [{ cuts: [prior], score: 100 }];
  } else if (spec.kind === 'ham_sandwich') {
    candidates = solveHamSandwich(spec);
  } else if (spec.kind === 'pillar_split') {
    candidates = solveParallelThirds(spec, rng);
  }

  // Generic multi-start refinement for every objective round.
  if (spec.kind !== 'reddit_split') {
    const starts =
      spec.kind === 'unequal_heirs' || spec.kind === 'master_portion'
        ? startsForTargets(spec, origin, radius)
        : candidates.slice(0, 3).map((c) => c.cuts);

    const seeds: CutLine[][] = [...starts];
    for (let i = 0; i < opts.restarts; i++) {
      seeds.push(
        Array.from({ length: spec.cutBudget }, () => ({
          theta: rng() * Math.PI,
          rho: (rng() * 2 - 1) * radius * 0.6,
        }))
      );
    }

    for (const start of seeds) {
      if (start.length === 0) continue;
      const padded = padCuts(start, spec.cutBudget, radius);
      const result = localSearch(spec, padded, radius, opts.maxEvals, opts.targetScore);
      candidates.push(result);
      if (result.score >= opts.targetScore) break;
    }
  }

  const strategies = dedupe(candidates);
  const best = strategies[0] ?? {
    cuts: [computePriorCut(spec)],
    score: 0,
  };
  return { best, strategies };
}

export function verifySolvable(spec: RoundSpec, minScore = 99): boolean {
  return solveRound(spec, { targetScore: minScore }).best.score >= minScore;
}
