import { describe, expect, it } from 'vitest';
import type { Polygon } from '../types';
import { applyCuts, makeHalfPlane, splitPolygonByLine } from './clipper';
import { area, isSimple, signedArea, totalArea } from './polygon';

const square: Polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

const uShape: Polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 7, y: 10 },
  { x: 7, y: 3 },
  { x: 3, y: 3 },
  { x: 3, y: 10 },
  { x: 0, y: 10 },
];

function star(points: number, outer: number, inner: number, cx = 0, cy = 0): Polygon {
  const poly: Polygon = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2;
    poly.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return poly;
}

function expectConserved(pieces: Polygon[], original: number): void {
  const got = totalArea(pieces);
  expect(Math.abs(got - original) / Math.max(original, 1e-12)).toBeLessThan(1e-6);
  for (const p of pieces) {
    expect(p.length).toBeGreaterThanOrEqual(3);
    expect(area(p)).toBeGreaterThan(0);
    expect(signedArea(p)).toBeGreaterThan(0);
  }
}

describe('splitPolygonByLine', () => {
  it('cuts a square into two equal halves', () => {
    const line = makeHalfPlane({ x: 1, y: 0 }, { x: 5, y: 0 });
    const { positive, negative } = splitPolygonByLine(square, line);
    expect(positive).toHaveLength(1);
    expect(negative).toHaveLength(1);
    expect(area(positive[0]!)).toBeCloseTo(50, 9);
    expect(area(negative[0]!)).toBeCloseTo(50, 9);
    expectConserved([...positive, ...negative], 100);
  });

  it('cuts a square diagonally through two vertices', () => {
    const line = makeHalfPlane({ x: 1, y: -1 }, { x: 0, y: 0 });
    const { positive, negative } = splitPolygonByLine(square, line);
    expect(positive).toHaveLength(1);
    expect(negative).toHaveLength(1);
    expect(area(positive[0]!)).toBeCloseTo(50, 9);
    expect(area(negative[0]!)).toBeCloseTo(50, 9);
  });

  it('does not split when the line only touches a corner (tangency)', () => {
    const line = makeHalfPlane({ x: 0, y: 1 }, { x: 0, y: 0 });
    const { positive, negative } = splitPolygonByLine(square, line);
    expect(negative).toHaveLength(0);
    expect(positive).toHaveLength(1);
    expect(area(positive[0]!)).toBeCloseTo(100, 9);
  });

  it('does not split when the line runs along an edge', () => {
    const line = makeHalfPlane({ x: 0, y: 1 }, { x: 0, y: 0 });
    const shifted: Polygon = square.map((p) => ({ x: p.x, y: p.y + 5 }));
    const { positive, negative } = splitPolygonByLine(shifted, line);
    expect(negative).toHaveLength(0);
    expect(positive).toHaveLength(1);
    expect(area(positive[0]!)).toBeCloseTo(100, 9);
  });

  it('splits a concave U into 3 pieces (1 below, 2 arms above)', () => {
    const line = makeHalfPlane({ x: 0, y: 1 }, { x: 0, y: 5 });
    const { positive, negative } = splitPolygonByLine(uShape, line);
    const pieces = [...positive, ...negative];
    expect(positive).toHaveLength(2);
    expect(negative).toHaveLength(1);
    expect(area(negative[0]!)).toBeCloseTo(42, 9);
    expect(area(positive[0]!)).toBeCloseTo(15, 9);
    expect(area(positive[1]!)).toBeCloseTo(15, 9);
    expectConserved(pieces, 72);
  });

  it('splits a star cleanly and conserves area', () => {
    const s = star(5, 100, 45, 0, 0);
    expect(isSimple(s)).toBe(true);
    const line = makeHalfPlane({ x: 1, y: 2 }, { x: 0, y: 0 });
    const { positive, negative } = splitPolygonByLine(s, line);
    expect(positive.length + negative.length).toBeGreaterThanOrEqual(2);
    expectConserved([...positive, ...negative], area(s));
  });

  it('returns the whole polygon when the line misses it', () => {
    const line = makeHalfPlane({ x: 1, y: 0 }, { x: 100, y: 0 });
    const { positive, negative } = splitPolygonByLine(square, line);
    expect(negative).toHaveLength(1);
    expect(positive).toHaveLength(0);
  });

  it('conserves area across three sequential cuts', () => {
    const s = star(6, 200, 120, 10, -5);
    const lines = [
      makeHalfPlane({ x: 1, y: 0 }, { x: 0, y: 0 }),
      makeHalfPlane({ x: 0, y: 1 }, { x: 0, y: 10 }),
      makeHalfPlane({ x: 1, y: 1 }, { x: 5, y: -5 }),
    ];
    const pieces = applyCuts([s], lines);
    expect(pieces.length).toBeGreaterThanOrEqual(4);
    expectConserved(pieces, area(s));
  });

  it('fuzzes 250 random star polygons and cuts with area conservation', () => {
    let seed = 20261208;
    const rand = () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    for (let iter = 0; iter < 250; iter++) {
      const n = 5 + Math.floor(rand() * 7);
      const angles = Array.from({ length: n }, () => rand() * Math.PI * 2).sort((a, b) => a - b);
      const cx = rand() * 200 - 100;
      const cy = rand() * 200 - 100;
      const poly: Polygon = angles.map((a) => {
        const r = 20 + rand() * 180;
        return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
      });
      if (!isSimple(poly)) continue;

      const normal = { x: Math.cos(rand() * Math.PI * 2), y: Math.sin(rand() * Math.PI * 2) };
      const through = { x: cx + (rand() - 0.5) * 120, y: cy + (rand() - 0.5) * 120 };
      const line = makeHalfPlane(normal, through);
      const { positive, negative } = splitPolygonByLine(poly, line);
      expectConserved([...positive, ...negative], area(poly));
    }
  });
});
