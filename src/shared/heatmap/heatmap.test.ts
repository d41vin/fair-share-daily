import { describe, expect, it } from 'vitest';
import type { Polygon, RoundSpec } from '../types';
import { computePriorCut, solveRound, verifySolvable } from '../geometry/solver';
import { clusterCuts } from './cluster';
import { crowdConsensus } from './consensus';

const square: Polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

describe('solver', () => {
  it('finds a near-perfect ham-sandwich cut', () => {
    const spec: RoundSpec = {
      kind: 'ham_sandwich',
      cutBudget: 1,
      targets: [0.5, 0.5],
      shapes: [square],
      items: [
        { id: 'f1', kind: 'topping', at: { x: 2, y: 2 }, radius: 0.4, group: 'fig' },
        { id: 'f2', kind: 'topping', at: { x: 8, y: 8 }, radius: 0.4, group: 'fig' },
        { id: 'r1', kind: 'topping', at: { x: 2, y: 8 }, radius: 0.4, group: 'rosemary' },
        { id: 'r2', kind: 'topping', at: { x: 8, y: 2 }, radius: 0.4, group: 'rosemary' },
      ],
    };
    const result = solveRound(spec, { seed: 1 });
    expect(result.best.score).toBeGreaterThan(99);
  });

  it('finds equal thirds for a pillar split', () => {
    const spec: RoundSpec = {
      kind: 'pillar_split',
      cutBudget: 2,
      targets: [1 / 3, 1 / 3, 1 / 3],
      shapes: [square],
      items: [{ id: 'p', kind: 'pillar', at: { x: 5, y: 5 }, radius: 0.5 }],
    };
    const result = solveRound(spec, { seed: 2, restarts: 4 });
    expect(result.best.score).toBeGreaterThan(90);
    expect(verifySolvable(spec, 90)).toBe(true);
  });

  it('finds a treasure-consistent 50/30/20 split', () => {
    const spec: RoundSpec = {
      kind: 'unequal_heirs',
      cutBudget: 2,
      targets: [0.5, 0.3, 0.2],
      shapes: [square],
      items: [
        { id: 'crown', kind: 'treasure', at: { x: 2, y: 5 }, radius: 0.3, targetPiece: 0 },
        { id: 'compass', kind: 'treasure', at: { x: 6.5, y: 5 }, radius: 0.3, targetPiece: 1 },
        { id: 'key', kind: 'treasure', at: { x: 9, y: 5 }, radius: 0.3, targetPiece: 2 },
      ],
    };
    const result = solveRound(spec, { seed: 3, restarts: 2, maxEvals: 150 });
    expect(result.best.score).toBeGreaterThan(95);
  });

  it('finds four balanced garnish portions', () => {
    const spec: RoundSpec = {
      kind: 'master_portion',
      cutBudget: 3,
      targets: [0.25, 0.25, 0.25, 0.25],
      shapes: [square],
      items: [
        { id: 'g1', kind: 'garnish', at: { x: 2, y: 2 }, radius: 0.3 },
        { id: 'g2', kind: 'garnish', at: { x: 8, y: 2 }, radius: 0.3 },
        { id: 'g3', kind: 'garnish', at: { x: 2, y: 8 }, radius: 0.3 },
        { id: 'g4', kind: 'garnish', at: { x: 8, y: 8 }, radius: 0.3 },
      ],
    };
    const result = solveRound(spec, { seed: 4, restarts: 3, maxEvals: 200 });
    expect(result.best.score).toBeGreaterThan(90);
  });

  it('computes a deterministic prior cut for the Reddit Split', () => {
    const spec: RoundSpec = {
      kind: 'reddit_split',
      cutBudget: 1,
      targets: [],
      shapes: [square],
      items: [
        { id: 'a', kind: 'topping', at: { x: 1, y: 5 }, radius: 0.5 },
        { id: 'b', kind: 'topping', at: { x: 9, y: 5 }, radius: 0.5 },
      ],
    };
    const a = computePriorCut(spec);
    const b = computePriorCut(spec);
    expect(a).toEqual(b);
    expect(a.theta).toBeGreaterThanOrEqual(0);
    expect(a.theta).toBeLessThan(Math.PI);
    const result = solveRound(spec);
    expect(result.best.cuts).toHaveLength(1);
  });
});

describe('heatmap clustering', () => {
  it('returns no clusters for an empty heatmap', () => {
    expect(clusterCuts([], 100)).toEqual([]);
  });

  it('groups all cuts in one bin into a single cluster', () => {
    const clusters = clusterCuts([{ t: 10, r: 20, count: 50 }], 100);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]!.share).toBeCloseTo(1, 6);
  });

  it('separates two distant strategies', () => {
    const clusters = clusterCuts(
      [
        { t: 0, r: 10, count: 30 },
        { t: 30, r: 10, count: 25 },
      ],
      100
    );
    expect(clusters.length).toBeGreaterThanOrEqual(2);
  });

  it('treats lines mirrored across the origin as distinct strategies', () => {
    const clusters = clusterCuts(
      [
        { t: 5, r: 12, count: 20 },
        { t: 5, r: 27, count: 20 },
      ],
      100
    );
    expect(clusters).toHaveLength(2);
  });
});

describe('crowd consensus', () => {
  const prior = { theta: 0.4, rho: 3 };

  it('falls back to the prior with no plays', () => {
    const result = crowdConsensus([], 100, prior);
    expect(result.realPlays).toBe(0);
    expect(result.cut.theta).toBeCloseTo(prior.theta, 9);
    expect(result.cut.rho).toBeCloseTo(prior.rho, 9);
  });

  it('moves toward the crowd when there are many plays', () => {
    const bins = Array.from({ length: 40 }, () => ({ t: 45, r: 20, count: 5 }));
    const result = crowdConsensus(bins, 100, prior);
    expect(result.realPlays).toBe(200);
    expect(Math.abs(result.cut.theta - prior.theta)).toBeGreaterThan(0.3);
  });

  it('pulls the offset toward the dominant crowd bin as plays grow', () => {
    const few = crowdConsensus([{ t: 8, r: 10, count: 3 }], 100, prior);
    const many = crowdConsensus([{ t: 8, r: 10, count: 300 }], 100, prior);
    const crowdRho = (((10.5 / 40) * 2 - 1) * 100);
    expect(Math.abs(many.cut.rho - crowdRho)).toBeLessThan(Math.abs(few.cut.rho - crowdRho));
  });

  it('flags a split verdict when two factions are both large', () => {
    const bins = [
      { t: 0, r: 10, count: 40 },
      { t: 0, r: 30, count: 40 },
    ];
    const result = crowdConsensus(bins, 100, prior);
    expect(result.splitVerdict).toBe(true);
  });
});
