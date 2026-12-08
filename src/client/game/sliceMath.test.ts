import { describe, expect, it } from 'vitest';
import type { RoundSpec } from '../../shared/types';
import {
  applyThumbOffset,
  fitBoard,
  screenToBoard,
  validateCut,
  boardToScreen,
} from './sliceMath';

const square: RoundSpec = {
  kind: 'pillar_split',
  cutBudget: 2,
  targets: [1 / 3, 1 / 3, 1 / 3],
  shapes: [
    [
      { x: 100, y: 100 },
      { x: 900, y: 100 },
      { x: 900, y: 900 },
      { x: 100, y: 900 },
    ],
  ],
  items: [{ id: 'p', kind: 'pillar', at: { x: 500, y: 500 }, radius: 40 }],
};

describe('board transforms', () => {
  it('letterboxes a square board into a wide canvas', () => {
    const t = fitBoard(600, 400);
    expect(t.scale).toBeCloseTo(0.4, 9);
    expect(t.offsetX).toBeCloseTo(100, 9);
    expect(t.offsetY).toBeCloseTo(0, 9);
  });

  it('round-trips screen and board points', () => {
    const t = fitBoard(375, 500);
    const board = { x: 321, y: 654 };
    const screen = boardToScreen(board, t);
    const back = screenToBoard(screen, t);
    expect(back.x).toBeCloseTo(board.x, 9);
    expect(back.y).toBeCloseTo(board.y, 9);
  });
});

describe('thumb offset', () => {
  it('lifts touch input above the thumb', () => {
    const result = applyThumbOffset({ x: 100, y: 300 }, 'touch');
    expect(result.point).toEqual({ x: 100, y: 248 });
    expect(result.flipped).toBe(false);
  });

  it('flips below near the top edge', () => {
    const result = applyThumbOffset({ x: 100, y: 40 }, 'touch');
    expect(result.point.y).toBe(92);
    expect(result.flipped).toBe(true);
  });

  it('does not offset mouse or pen input', () => {
    expect(applyThumbOffset({ x: 100, y: 300 }, 'mouse').point).toEqual({ x: 100, y: 300 });
    expect(applyThumbOffset({ x: 100, y: 300 }, 'pen').point).toEqual({ x: 100, y: 300 });
  });
});

describe('validateCut', () => {
  it('accepts a cut that crosses the shape away from the pillar', () => {
    const result = validateCut(square, { x: 300, y: 50 }, { x: 300, y: 950 });
    expect(result.entersShape).toBe(true);
    expect(result.blockedBy).toHaveLength(0);
    expect(result.ok).toBe(true);
  });

  it('blocks a cut through a pillar', () => {
    const result = validateCut(square, { x: 100, y: 500 }, { x: 900, y: 500 });
    expect(result.blockedBy.map((item) => item.id)).toEqual(['p']);
    expect(result.ok).toBe(false);
  });
});
