import { describe, expect, it } from 'vitest';
import { THETA_BINS } from '../../shared/geometry/hough';
import { binToSegment, binWeight } from './heatmapRenderer';
import { BOARD_SIZE } from './transform';

const origin = { x: BOARD_SIZE / 2, y: BOARD_SIZE / 2 };
const radius = 400;

describe('heatmap bin helpers', () => {
  it('turns a Hough bin into a chord across the board', () => {
    const segment = binToSegment({ t: 0, r: 20, count: 4 }, radius, origin);
    expect(segment).not.toBeNull();
    if (!segment) return;
    const length = Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
    expect(length).toBeGreaterThan(0);
    for (const point of [segment.a, segment.b]) {
      expect(point.x).toBeGreaterThanOrEqual(-1e-9);
      expect(point.x).toBeLessThanOrEqual(BOARD_SIZE + 1e-9);
      expect(point.y).toBeGreaterThanOrEqual(-1e-9);
      expect(point.y).toBeLessThanOrEqual(BOARD_SIZE + 1e-9);
      const onEdge =
        point.x <= 1e-9 ||
        point.y <= 1e-9 ||
        point.x >= BOARD_SIZE - 1e-9 ||
        point.y >= BOARD_SIZE - 1e-9;
      expect(onEdge).toBe(true);
    }
  });

  it('keeps the chord perpendicular to the bin normal', () => {
    const bin = { t: 10, r: 12, count: 1 };
    const segment = binToSegment(bin, radius, origin);
    expect(segment).not.toBeNull();
    if (!segment) return;
    const theta = ((bin.t + 0.5) / THETA_BINS) * Math.PI;
    const dx = segment.b.x - segment.a.x;
    const dy = segment.b.y - segment.a.y;
    const dot = dx * Math.cos(theta) + dy * Math.sin(theta);
    expect(Math.abs(dot)).toBeLessThan(1e-6);
  });

  it('returns null when the line misses the board', () => {
    expect(binToSegment({ t: 0, r: 10_000, count: 1 }, radius, origin)).toBeNull();
  });

  it('normalizes weights against the hottest bin', () => {
    expect(binWeight(0, 10)).toBe(0);
    expect(binWeight(5, 10)).toBe(0.5);
    expect(binWeight(10, 10)).toBe(1);
    expect(binWeight(15, 10)).toBe(1);
    expect(binWeight(3, 0)).toBe(0);
  });
});
