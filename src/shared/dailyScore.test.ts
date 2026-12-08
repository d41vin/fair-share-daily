import { describe, expect, it } from 'vitest';
import { compositeScore, geometryTieBreak, leaderboardScore } from './dailyScore';

describe('daily scoring', () => {
  it('averages all five rounds into the composite', () => {
    expect(compositeScore([100, 50])).toBe(75);
    expect(compositeScore([])).toBe(0);
  });

  it('uses only rounds 1-4 for the geometry tie-break', () => {
    expect(geometryTieBreak([100, 100, 100, 100, 0])).toBe(100);
    expect(geometryTieBreak([90, 90])).toBe(90);
    expect(geometryTieBreak([])).toBe(0);
  });

  it('orders by composite first, then tie-break', () => {
    const highComposite = leaderboardScore(96.4, 10);
    const lowerComposite = leaderboardScore(96.3, 100);
    expect(highComposite).toBeGreaterThan(lowerComposite);

    const tieA = leaderboardScore(90, 80);
    const tieB = leaderboardScore(90, 70);
    expect(tieA).toBeGreaterThan(tieB);
  });
});
