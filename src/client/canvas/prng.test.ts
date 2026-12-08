import { describe, expect, it } from 'vitest';
import { createRng, seedFromString } from './prng';

describe('seeded prng', () => {
  it('replays the exact same sequence for the same seed', () => {
    const a = createRng(20261208);
    const b = createRng(20261208);
    const left = Array.from({ length: 64 }, () => a.next());
    const right = Array.from({ length: 64 }, () => b.next());
    expect(left).toEqual(right);
  });

  it('diverges for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    const left = Array.from({ length: 16 }, () => a.next());
    const right = Array.from({ length: 16 }, () => b.next());
    expect(left).not.toEqual(right);
  });

  it('emits floats in [0, 1)', () => {
    const rng = createRng(7);
    for (let i = 0; i < 500; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('honors range and inclusive integer bounds', () => {
    const rng = createRng(99);
    for (let i = 0; i < 300; i++) {
      const value = rng.range(-3, 5);
      expect(value).toBeGreaterThanOrEqual(-3);
      expect(value).toBeLessThan(5);
      const integer = rng.int(2, 6);
      expect(integer).toBeGreaterThanOrEqual(2);
      expect(integer).toBeLessThanOrEqual(6);
      expect(Number.isInteger(integer)).toBe(true);
    }
  });

  it('picks only members of the list', () => {
    const rng = createRng(42);
    const items: readonly string[] = ['a', 'b', 'c'];
    for (let i = 0; i < 100; i++) {
      expect(items).toContain(rng.pick(items));
    }
  });

  it('hashes strings deterministically', () => {
    expect(seedFromString('')).toBe(2166136261); // FNV-1a offset basis
    expect(seedFromString('fair-share')).toBe(seedFromString('fair-share'));
    expect(seedFromString('bakery')).not.toBe(seedFromString('quilt'));
    expect(seedFromString('a')).not.toBe(seedFromString('A'));
  });
});
