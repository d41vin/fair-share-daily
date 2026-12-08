import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  boardLength,
  boardToCanvas,
  canvasToBoard,
  createBoardTransform,
} from './transform';

describe('board transform', () => {
  it('maps a square canvas 1:1 into board units', () => {
    const t = createBoardTransform(500, 500);
    expect(t.scale).toBeCloseTo(0.5, 12);
    expect(t.offsetX).toBe(0);
    expect(t.offsetY).toBe(0);
    expect(boardToCanvas({ x: 1000, y: 1000 }, t)).toEqual({ x: 500, y: 500 });
  });

  it('letterboxes a wide canvas horizontally', () => {
    const t = createBoardTransform(800, 400);
    expect(t.scale).toBeCloseTo(0.4, 12);
    expect(t.offsetX).toBeCloseTo(200, 12);
    expect(t.offsetY).toBeCloseTo(0, 12);
  });

  it('letterboxes a tall canvas vertically and respects the inset', () => {
    const t = createBoardTransform(400, 800, 2, 24);
    const usable = 400 - 48;
    expect(t.scale).toBeCloseTo(usable / BOARD_SIZE, 12);
    expect(t.offsetX).toBeCloseTo(24, 12);
    expect(t.offsetY).toBeCloseTo(24 + (800 - 48 - usable) / 2, 12);
    expect(t.dpr).toBe(2);
  });

  it('round-trips board <-> canvas', () => {
    const t = createBoardTransform(375, 640, 2, 24);
    const points = [
      { x: 0, y: 0 },
      { x: 250.5, y: 750.25 },
      { x: 1000, y: 1000 },
    ];
    for (const point of points) {
      const back = canvasToBoard(boardToCanvas(point, t), t);
      expect(back.x).toBeCloseTo(point.x, 9);
      expect(back.y).toBeCloseTo(point.y, 9);
    }
  });

  it('scales lengths and never produces NaN on degenerate boxes', () => {
    const t = createBoardTransform(0, 0);
    expect(t.scale).toBe(0);
    expect(boardToCanvas({ x: 500, y: 500 }, t)).toEqual({ x: 0, y: 0 });
    expect(canvasToBoard({ x: 0, y: 0 }, t)).toEqual({ x: 0, y: 0 });
    const box = createBoardTransform(300, 300);
    expect(boardLength(100, box)).toBeCloseTo(30, 12);
  });

  it('normalizes a non-positive dpr', () => {
    expect(createBoardTransform(100, 100, 0).dpr).toBe(1);
    expect(createBoardTransform(100, 100, -2).dpr).toBe(1);
  });
});
