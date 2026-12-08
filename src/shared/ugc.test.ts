import { describe, expect, it } from 'vitest';
import type { RoundSpec } from './types';
import { sanitizeTitle, UGC_MAX_TITLE, validateUgcSpec } from './ugc';

const square: RoundSpec = {
  kind: 'ham_sandwich',
  cutBudget: 1,
  targets: [0.5, 0.5],
  shapes: [
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
  ],
  items: [
    { id: 'a', kind: 'topping', at: { x: 3, y: 3 }, radius: 0.3, group: 'fig' },
    { id: 'b', kind: 'topping', at: { x: 7, y: 7 }, radius: 0.3, group: 'fig' },
  ],
};

describe('UGC validation', () => {
  it('accepts a simple, solvable puzzle', () => {
    const result = validateUgcSpec(square);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.solverScore).toBeGreaterThanOrEqual(95);
  });

  it('rejects a self-intersecting shape', () => {
    const bad: RoundSpec = {
      ...square,
      shapes: [
        [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
          { x: 10, y: 0 },
          { x: 0, y: 10 },
        ],
      ],
    };
    const result = validateUgcSpec(bad);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('self-intersect');
  });

  it('rejects items outside the board', () => {
    const bad: RoundSpec = {
      ...square,
      items: [{ id: 'x', kind: 'topping', at: { x: 500, y: 500 }, radius: 1 }],
    };
    const result = validateUgcSpec(bad);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('inside the board');
  });

  it('rejects targets that do not sum to 1', () => {
    const bad: RoundSpec = { ...square, targets: [0.5, 0.6] };
    const result = validateUgcSpec(bad);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('sum to 1');
  });

  it('rejects too many items', () => {
    const bad: RoundSpec = {
      ...square,
      items: Array.from({ length: 9 }, (_, i) => ({
        id: `i${i}`,
        kind: 'topping' as const,
        at: { x: 5, y: 5 },
        radius: 0.1,
      })),
    };
    const result = validateUgcSpec(bad);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('At most 8');
  });
});

describe('sanitizeTitle', () => {
  it('collapses whitespace and clamps length', () => {
    expect(sanitizeTitle('  cursed\n\ncroissant  ')).toBe('cursed croissant');
    expect(sanitizeTitle('x'.repeat(200)).length).toBe(UGC_MAX_TITLE);
  });
});
