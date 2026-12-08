/**
 * Daily composite scoring.
 *
 * - `composite` averages all five rounds (Round 5 included).
 * - `geometryTieBreak` averages Rounds 1–4 so an early player's leaderboard
 *   placement never depends on how the crowd consensus drifts later.
 */
export function compositeScore(roundScores: number[]): number {
  if (roundScores.length === 0) return 0;
  const sum = roundScores.reduce((acc, s) => acc + s, 0);
  return sum / roundScores.length;
}

export function geometryTieBreak(roundScores: number[]): number {
  const geometry = roundScores.slice(0, 4);
  if (geometry.length === 0) return 0;
  const sum = geometry.reduce((acc, s) => acc + s, 0);
  return sum / geometry.length;
}

/**
 * Single sortable Redis sorted-set score: composite dominates, geometry
 * breaks ties. Keeps ordering exact for doubles up to 3 decimals.
 */
export function leaderboardScore(composite: number, tieBreak: number): number {
  return composite * 1000 + tieBreak / 1000;
}
