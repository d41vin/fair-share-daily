import { describe, expect, it } from 'vitest';
import type { BoardItem, CutLine, Polygon, RoundSpec } from '../types';
import { cutFromPoints } from './hough';
import { boardOrigin, medalFor, scoreRound } from './scorer';

const square: Polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

const origin = boardOrigin({ kind: 'ham_sandwich', cutBudget: 1, targets: [0.5, 0.5], shapes: [square], items: [] });

function cut(a: { x: number; y: number }, b: { x: number; y: number }): CutLine {
  return cutFromPoints(a, b, origin);
}

function topping(id: string, x: number, y: number, group: string, radius = 0.4): BoardItem {
  return { id, kind: 'topping', at: { x, y }, radius, group };
}

describe('scoreRound · round 1 ham sandwich', () => {
  const spec: RoundSpec = {
    kind: 'ham_sandwich',
    cutBudget: 1,
    targets: [0.5, 0.5],
    shapes: [square],
    items: [
      topping('f1', 2, 2, 'fig'),
      topping('f2', 8, 8, 'fig'),
      topping('r1', 2, 8, 'rosemary'),
      topping('r2', 8, 2, 'rosemary'),
    ],
  };

  it('scores a perfect center cut at 100', () => {
    const result = scoreRound(spec, [cut({ x: 5, y: 0 }, { x: 5, y: 10 })]);
    expect(result.areaScore).toBeCloseTo(100, 6);
    expect(result.constraintScore).toBeCloseTo(100, 6);
    expect(result.roundScore).toBeCloseTo(100, 6);
    expect(result.pieces).toHaveLength(2);
    expect(result.notes).toHaveLength(0);
  });

  it('drops area and parity for an off-center cut', () => {
    const result = scoreRound(spec, [cut({ x: 2, y: 0 }, { x: 2, y: 10 })]);
    expect(result.areaScore).toBeLessThan(70);
    expect(result.constraintScore).toBeLessThan(70);
    expect(result.roundScore).toBeLessThan(60);
  });

  it('penalizes slicing through toppings', () => {
    const result = scoreRound(spec, [cut({ x: 2, y: 0 }, { x: 2, y: 10 })]);
    const center = scoreRound(spec, [cut({ x: 5, y: 0 }, { x: 5, y: 10 })]);
    expect(center.constraintScore).toBeGreaterThan(result.constraintScore);
    const sliced = scoreRound(spec, [cut({ x: 2, y: 4.9 }, { x: 2, y: 5.1 })]);
    expect(sliced.notes.join(' ')).toContain('sliced');
  });

  it('applies a piece-count penalty when the cut makes 3 pieces', () => {
    // A U-shaped board cut across both arms.
    const u: Polygon = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 7, y: 10 },
      { x: 7, y: 3 },
      { x: 3, y: 3 },
      { x: 3, y: 10 },
      { x: 0, y: 10 },
    ];
    const uOrigin = { x: 5, y: 5 };
    const specU: RoundSpec = {
      kind: 'ham_sandwich',
      cutBudget: 1,
      targets: [0.5, 0.5],
      shapes: [u],
      items: [],
    };
    const c = cutFromPoints({ x: 0, y: 5 }, { x: 10, y: 5 }, uOrigin);
    const result = scoreRound(specU, [c]);
    expect(result.pieces).toHaveLength(3);
    expect(result.pieceCountPenalty).toBe(15);
    expect(result.roundScore).toBeLessThanOrEqual(85);
  });

  it('filters sub-0.15% slivers instead of counting them as pieces', () => {
    const result = scoreRound(spec, [cut({ x: 0.0001, y: 0 }, { x: 0.0001, y: 10 })]);
    expect(result.sliverCount).toBe(1);
    expect(result.pieces).toHaveLength(1);
  });
});

describe('scoreRound · round 2 pillar split', () => {
  const pillar: BoardItem = {
    id: 'p1',
    kind: 'pillar',
    at: { x: 5, y: 5 },
    radius: 0.6,
  };
  const spec: RoundSpec = {
    kind: 'pillar_split',
    cutBudget: 2,
    targets: [1 / 3, 1 / 3, 1 / 3],
    shapes: [square],
    items: [pillar],
  };

  it('scores two cuts into equal thirds', () => {
    const result = scoreRound(spec, [
      cut({ x: 0, y: 3 }, { x: 10, y: 3 }),
      cut({ x: 0, y: 6.5 }, { x: 10, y: 6.5 }),
    ]);
    expect(result.invalidCuts).toBe(false);
    expect(result.pieces).toHaveLength(3);
    expect(result.areaScore).toBeGreaterThan(50);
    expect(result.roundScore).toBeGreaterThan(50);
  });

  it('flags a cut through the pillar', () => {
    const result = scoreRound(spec, [
      cut({ x: 0, y: 5 }, { x: 10, y: 5 }),
      cut({ x: 0, y: 2 }, { x: 10, y: 2 }),
    ]);
    expect(result.invalidCuts).toBe(true);
    expect(result.constraintScore).toBe(0);
  });
});

describe('scoreRound · round 3 unequal heirs', () => {
  const treasures: BoardItem[] = [
    { id: 'crown', kind: 'treasure', at: { x: 2, y: 5 }, radius: 0.3, targetPiece: 0 },
    { id: 'compass', kind: 'treasure', at: { x: 6.5, y: 5 }, radius: 0.3, targetPiece: 1 },
    { id: 'key', kind: 'treasure', at: { x: 9, y: 5 }, radius: 0.3, targetPiece: 2 },
  ];
  const spec: RoundSpec = {
    kind: 'unequal_heirs',
    cutBudget: 2,
    targets: [0.5, 0.3, 0.2],
    shapes: [square],
    items: treasures,
  };

  it('scores exact 50/30/20 cuts with correct treasure shares', () => {
    const result = scoreRound(spec, [
      cut({ x: 5, y: 0 }, { x: 5, y: 10 }),
      cut({ x: 8, y: 0 }, { x: 8, y: 10 }),
    ]);
    expect(result.pieces).toHaveLength(3);
    expect(result.areaScore).toBeCloseTo(100, 6);
    expect(result.constraintScore).toBeCloseTo(100, 6);
    expect(result.roundScore).toBeCloseTo(100, 6);
  });

  it('loses constraint points when treasures share a piece', () => {
    const result = scoreRound(spec, [
      cut({ x: 1, y: 0 }, { x: 1, y: 10 }),
      cut({ x: 2, y: 0 }, { x: 2, y: 10 }),
    ]);
    expect(result.constraintScore).toBeLessThan(100);
  });
});

describe('scoreRound · round 4 master portion', () => {
  const garnishes: BoardItem[] = [
    { id: 'g1', kind: 'garnish', at: { x: 2, y: 2 }, radius: 0.3 },
    { id: 'g2', kind: 'garnish', at: { x: 8, y: 2 }, radius: 0.3 },
    { id: 'g3', kind: 'garnish', at: { x: 2, y: 8 }, radius: 0.3 },
    { id: 'g4', kind: 'garnish', at: { x: 8, y: 8 }, radius: 0.3 },
  ];
  const spec: RoundSpec = {
    kind: 'master_portion',
    cutBudget: 3,
    targets: [0.25, 0.25, 0.25, 0.25],
    shapes: [square],
    items: garnishes,
  };

  it('scores four equal quarters with one garnish each', () => {
    const result = scoreRound(spec, [
      cut({ x: 5, y: 0 }, { x: 5, y: 10 }),
      cut({ x: 0, y: 5 }, { x: 10, y: 5 }),
      cut({ x: 0, y: 0 }, { x: 0, y: 10 }),
    ]);
    expect(result.pieces).toHaveLength(4);
    expect(result.areaScore).toBeCloseTo(100, 6);
    expect(result.constraintScore).toBeCloseTo(100, 6);
    expect(result.roundScore).toBeCloseTo(100, 6);
  });

  it('flags cuts through a fragile centerpiece', () => {
    const fragile: BoardItem = { id: 'egg', kind: 'fragile', at: { x: 5, y: 5 }, radius: 0.8 };
    const result = scoreRound({ ...spec, items: [...garnishes, fragile] }, [
      cut({ x: 5, y: 0 }, { x: 5, y: 10 }),
      cut({ x: 0, y: 5 }, { x: 10, y: 5 }),
      cut({ x: 0, y: 0 }, { x: 0, y: 10 }),
    ]);
    expect(result.invalidCuts).toBe(true);
    expect(result.constraintScore).toBe(0);
  });
});

describe('scoreRound · round 5 reddit split', () => {
  const prior = { theta: 0.4, rho: 2 };
  const spec: RoundSpec = {
    kind: 'reddit_split',
    cutBudget: 1,
    targets: [],
    shapes: [square],
    items: [],
    priorCut: prior,
  };

  it('scores a matching cut at 100', () => {
    const result = scoreRound(spec, [prior], { consensusCut: prior });
    expect(result.roundScore).toBeCloseTo(100, 6);
  });

  it('is invariant to the PI-periodic representation', () => {
    const flipped = { theta: prior.theta + Math.PI, rho: -prior.rho };
    const result = scoreRound(spec, [flipped], { consensusCut: prior });
    expect(result.roundScore).toBeCloseTo(100, 6);
  });

  it('scores a distant cut lower', () => {
    const near = scoreRound(spec, [{ theta: 0.5, rho: 3 }], { consensusCut: prior });
    const far = scoreRound(spec, [{ theta: 1.3, rho: -50 }], { consensusCut: prior });
    expect(far.roundScore).toBeLessThan(near.roundScore);
  });
});

describe('medalFor', () => {
  it('maps score bands to medals', () => {
    expect(medalFor(97.0).title).toBe('Master Carver');
    expect(medalFor(96.9).title).toBe('Precision Artisan');
    expect(medalFor(92.0).title).toBe('Precision Artisan');
    expect(medalFor(84.0).title).toBe('Fair Divider');
    expect(medalFor(70.0).title).toBe('Close Enough');
    expect(medalFor(69.9).title).toBe('Chaotic Slicer');
  });
});
