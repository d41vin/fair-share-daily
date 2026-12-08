import type { RoundSpec } from './types';
import { circleInsidePolygon } from './geometry/intersections';
import { area, isSimple } from './geometry/polygon';
import { solveRound } from './geometry/solver';

export const UGC_MAX_ITEMS = 8;
export const UGC_MAX_TITLE = 80;
export const UGC_MIN_SOLVER_SCORE = 95;

export type UgcValidation = {
  ok: boolean;
  errors: string[];
  /** Solver score for objective puzzles. */
  solverScore?: number;
};

export function sanitizeTitle(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, UGC_MAX_TITLE);
}

/**
 * Server-side gate for community puzzles: geometry must be simple, items must
 * sit inside the board, targets must be coherent, and the solver must be able
 * to reach a fair score.
 */
export function validateUgcSpec(
  spec: RoundSpec,
  options: { minSolverScore?: number } = {}
): UgcValidation {
  const errors: string[] = [];
  const minScore = options.minSolverScore ?? UGC_MIN_SOLVER_SCORE;

  if (spec.shapes.length === 0) errors.push('Board needs at least one shape.');
  let total = 0;
  for (const shape of spec.shapes) {
    if (shape.length < 3) {
      errors.push('Every shape needs at least 3 vertices.');
      continue;
    }
    if (!isSimple(shape)) errors.push('Shape must not self-intersect.');
    const a = area(shape);
    if (!(a > 1)) errors.push('Shape is too small.');
    total += a;
  }
  if (total <= 0) errors.push('Board has no area.');

  if (spec.items.length > UGC_MAX_ITEMS) {
    errors.push(`At most ${UGC_MAX_ITEMS} items.`);
  }
  const ids = new Set<string>();
  for (const item of spec.items) {
    if (ids.has(item.id)) errors.push(`Duplicate item id ${item.id}.`);
    ids.add(item.id);
    if (item.radius <= 0) errors.push(`Item ${item.id} needs a positive radius.`);
    const inside = spec.shapes.some((shape) =>
      circleInsidePolygon(item.at, item.radius, shape)
    );
    if (!inside) errors.push(`Item ${item.id} must sit fully inside the board.`);
  }

  if (spec.kind === 'reddit_split') {
    if (spec.targets.length !== 0) errors.push('Crowd poll rounds have no targets.');
    if (spec.items.length === 0) errors.push('Crowd poll needs something to judge.');
  } else {
    if (spec.targets.length < 2) errors.push('Need at least two target pieces.');
    const sum = spec.targets.reduce((s, t) => s + t, 0);
    if (Math.abs(sum - 1) > 1e-6) errors.push('Target shares must sum to 1.');
    if (spec.targets.some((t) => t <= 0)) errors.push('Target shares must be positive.');
    if (spec.cutBudget < 1 || spec.cutBudget > 3) errors.push('Cut budget must be 1-3.');
  }

  if (errors.length > 0) return { ok: false, errors };

  if (spec.kind !== 'reddit_split') {
    const solved = solveRound(spec, { targetScore: minScore, restarts: 4, maxEvals: 250 });
    if (solved.best.score < minScore) {
      errors.push(`Puzzle is not solvable enough (best ${solved.best.score.toFixed(1)}%).`);
      return { ok: false, errors, solverScore: solved.best.score };
    }
    return { ok: true, errors, solverScore: solved.best.score };
  }

  return { ok: true, errors };
}
