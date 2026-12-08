import { describe, expect, it } from 'vitest';
import type { Polygon } from '../types';
import { mulberry32 } from '../rng';
import { isSimple, area } from '../geometry/polygon';
import { isIslandGroup, pickShape, SHAPE_BOUNDS } from './shapes';
import { THEME_ORDER } from './themes';

function toPolygons(shape: Polygon | Polygon[]): Polygon[] {
  return isIslandGroup(shape) ? shape : [shape];
}

describe('shape library', () => {
  it('is deterministic for the same seed and variant', () => {
    for (const themeId of THEME_ORDER) {
      for (let seed = 0; seed < 5; seed++) {
        const first = pickShape(themeId, mulberry32(seed * 1000 + 7), 2);
        const second = pickShape(themeId, mulberry32(seed * 1000 + 7), 2);
        expect(second).toEqual(first);
      }
    }
  });

  it('produces simple, non-degenerate polygons inside the board margin', () => {
    for (const themeId of THEME_ORDER) {
      for (let seed = 0; seed < 8; seed++) {
        for (let variant = 0; variant < 4; variant++) {
          const polygons = toPolygons(pickShape(themeId, mulberry32(seed * 97 + variant), variant));
          expect(polygons.length).toBeGreaterThan(0);
          for (const poly of polygons) {
            expect(poly.length).toBeGreaterThanOrEqual(3);
            expect(isSimple(poly)).toBe(true);
            expect(area(poly)).toBeGreaterThan(1000);
            for (const point of poly) {
              expect(Number.isFinite(point.x)).toBe(true);
              expect(Number.isFinite(point.y)).toBe(true);
              expect(point.x).toBeGreaterThanOrEqual(SHAPE_BOUNDS.min);
              expect(point.x).toBeLessThanOrEqual(SHAPE_BOUNDS.max);
              expect(point.y).toBeGreaterThanOrEqual(SHAPE_BOUNDS.min);
              expect(point.y).toBeLessThanOrEqual(SHAPE_BOUNDS.max);
            }
          }
        }
      }
    }
  });

  it('returns island groups as polygons arrays for the archipelago chain', () => {
    const shape = pickShape('archipelago', mulberry32(0), 0);
    expect(isIslandGroup(shape)).toBe(true);
    if (isIslandGroup(shape)) {
      expect(shape.length).toBeGreaterThan(1);
      for (const island of shape) expect(isSimple(island)).toBe(true);
    }
  });
});
