import { describe, expect, it } from 'vitest';
import {
  angleFamily,
  binCenter,
  cutFromPoints,
  cutToHalfPlane,
  halfPlaneToCut,
  houghDistance,
  normalizeCut,
  RHO_BINS,
  THETA_BINS,
  toHoughBin,
} from './hough';

const origin = { x: 0, y: 0 };

describe('hough line encoding', () => {
  it('encodes a vertical line through x=5 as theta=0, rho=5', () => {
    const cut = cutFromPoints({ x: 5, y: 0 }, { x: 5, y: 10 }, origin);
    expect(cut.theta).toBeCloseTo(0, 12);
    expect(cut.rho).toBeCloseTo(5, 12);
    expect(angleFamily(cut.theta)).toBe('Vertical');
  });

  it('encodes a horizontal line through y=7 as theta=PI/2, rho=7', () => {
    const cut = cutFromPoints({ x: 0, y: 7 }, { x: 10, y: 7 }, origin);
    expect(cut.theta).toBeCloseTo(Math.PI / 2, 12);
    expect(cut.rho).toBeCloseTo(7, 12);
    expect(angleFamily(cut.theta)).toBe('Horizontal');
  });

  it('normalizes theta into [0, PI)', () => {
    for (const theta of [-3, -0.1, 0, 1.2, Math.PI - 1e-6, Math.PI, 4.5, 10]) {
      const c = normalizeCut({ theta, rho: 2 });
      expect(c.theta).toBeGreaterThanOrEqual(0);
      expect(c.theta).toBeLessThan(Math.PI);
    }
  });

  it('treats (theta, rho) and (theta+PI, -rho) as the same line', () => {
    const a = { theta: 0.3, rho: 12 };
    const b = { theta: 0.3 + Math.PI, rho: -12 };
    expect(houghDistance(a, b, 100)).toBeCloseTo(0, 12);
  });

  it('is zero for identical lines and grows with divergence', () => {
    const a = { theta: 0.4, rho: 3 };
    expect(houghDistance(a, a, 100)).toBeCloseTo(0, 12);
    const near = houghDistance(a, { theta: 0.45, rho: 4 }, 100);
    const far = houghDistance(a, { theta: 1.2, rho: 60 }, 100);
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(near);
  });

  it('round-trips cut -> half-plane -> cut', () => {
    const cut = { theta: 1.1, rho: -23 };
    const hp = cutToHalfPlane(cut, { x: 500, y: 500 });
    const back = halfPlaneToCut(hp, { x: 500, y: 500 });
    expect(back.theta).toBeCloseTo(cut.theta, 12);
    expect(back.rho).toBeCloseTo(cut.rho, 9);
  });

  it('quantizes into the 60 x 40 Hough grid, invariant to representation', () => {
    const radius = 400;
    const a = toHoughBin({ theta: 0.7, rho: 25 }, radius);
    const b = toHoughBin({ theta: 0.7 + Math.PI, rho: -25 }, radius);
    expect(a.t).toBeGreaterThanOrEqual(0);
    expect(a.t).toBeLessThan(THETA_BINS);
    expect(a.r).toBeGreaterThanOrEqual(0);
    expect(a.r).toBeLessThan(RHO_BINS);
    expect(b.key).toBe(a.key);
  });

  it('clamps rho outside the bounding radius', () => {
    const bin = toHoughBin({ theta: 0.2, rho: 99999 }, 100);
    expect(bin.r).toBe(RHO_BINS - 1);
  });

  it('binCenter is inside the bin it came from', () => {
    const radius = 300;
    const bin = toHoughBin({ theta: 2.0, rho: -40 }, radius);
    const center = binCenter(bin.t, bin.r, radius);
    const again = toHoughBin(center, radius);
    expect(again.key).toBe(bin.key);
  });
});
