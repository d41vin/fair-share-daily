import { describe, expect, it } from 'vitest';
import { buildShareCard, formatCount, formatPercent, ordinal, roundRule, roundTitle } from './format';

describe('format helpers', () => {
  it('formats and clamps percentages', () => {
    expect(formatPercent(96.44)).toBe('96.4%');
    expect(formatPercent(-5)).toBe('0.0%');
    expect(formatPercent(120)).toBe('100.0%');
    expect(formatPercent(50, 0)).toBe('50%');
  });

  it('formats counts and ordinals', () => {
    expect(formatCount(1428)).toBe('1,428');
    expect(ordinal(1)).toBe('1st');
    expect(ordinal(2)).toBe('2nd');
    expect(ordinal(3)).toBe('3rd');
    expect(ordinal(11)).toBe('11th');
    expect(ordinal(22)).toBe('22nd');
  });

  it('has a title and a one-line rule for every round kind', () => {
    for (const kind of ['ham_sandwich', 'pillar_split', 'unequal_heirs', 'master_portion', 'reddit_split'] as const) {
      expect(roundTitle(kind).length).toBeGreaterThan(3);
      expect(roundRule(kind).length).toBeGreaterThan(3);
    }
  });

  it('builds a spoiler-free share card', () => {
    const text = buildShareCard({
      dayNumber: 14,
      themeName: 'Artisan Bakery',
      roundScores: [99.2, 96.8, 93.5, 97.1, 95.4],
      composite: 96.4,
      medalTitle: 'Master Carver',
      medalIcon: '🏆',
      streak: 5,
      username: 'playername',
      crowdScore: 95.4,
    });
    expect(text).toContain('Fair Share #14');
    expect(text).toContain('Artisan Bakery');
    expect(text).toContain('96.4%');
    expect(text).toContain('5-day streak');
    expect(text).toContain('u/playername');
    expect(text).not.toMatch(/rho|theta|cut at|solution/i);
  });
});
