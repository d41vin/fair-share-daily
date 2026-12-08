/**
 * Deterministic, seedable PRNG for canvas texture and particle work.
 *
 * Renderers must never call `Math.random()`: the same board, theme and seed
 * have to produce the exact same pixels on every device, replay and test run.
 * mulberry32 is a tiny 32-bit generator with a good enough distribution for
 * stippling, hatch jitter and confetti.
 */

export type Rng = {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform float in [min, max). */
  range(min: number, max: number): number;
  /** Uniform integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  /** Uniform element of a non-empty list. */
  pick<T>(items: readonly T[]): T;
};

/** Fold an arbitrary string into a 32-bit seed (FNV-1a). */
export function seedFromString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Create an independent generator. The same seed always replays the same stream. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => min + (max - min) * next();

  const int = (min: number, max: number): number => Math.floor(range(min, max + 1));

  const pick = <T,>(items: readonly T[]): T => {
    const first = items[0];
    if (first === undefined) throw new Error('Cannot pick from an empty list');
    return items[int(0, items.length - 1)] ?? first;
  };

  return { next, range, int, pick };
}
