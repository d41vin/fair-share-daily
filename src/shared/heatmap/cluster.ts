import { angleFamily, RHO_BINS, THETA_BINS } from '../geometry/hough';

export type HeatmapBin = { t: number; r: number; count: number };

export type CutCluster = {
  /** Angle of the unit normal, [0, PI). */
  theta: number;
  /** Signed offset from the board origin, board units. */
  rho: number;
  /** Share of all submitted cuts (0..1). */
  share: number;
  /** Raw weight in this cluster. */
  weight: number;
  label: string;
};

/**
 * Accumulate Hough bins into a 60 x 40 grid.
 *
 * Bins are already normalized (theta in [0, PI)), so (t, r) and (t, 39-r)
 * are different lines. The rho mirror only applies at the theta = 0 / PI
 * seam, which `smoothSeamAware` handles by working on a doubled grid where
 * the second copy is (t, 39 - r).
 */
export function buildGrid(bins: HeatmapBin[]): { grid: number[][]; total: number } {
  const grid: number[][] = Array.from({ length: THETA_BINS }, () =>
    Array.from({ length: RHO_BINS }, () => 0)
  );
  let total = 0;
  for (const bin of bins) {
    if (bin.count <= 0) continue;
    const t = ((bin.t % THETA_BINS) + THETA_BINS) % THETA_BINS;
    const r = Math.max(0, Math.min(RHO_BINS - 1, bin.r));
    grid[t]![r]! += bin.count;
    total += bin.count;
  }
  return { grid, total };
}

function smoothSeamAware(grid: number[][]): number[][] {
  // Doubled theta axis: ext[t + 60][r] = grid[t][39 - r] so wrapping across
  // the 0/PI seam also mirrors rho.
  const ext: number[][] = Array.from({ length: THETA_BINS * 2 }, (_, t) =>
    Array.from({ length: RHO_BINS }, (_, r) =>
      t < THETA_BINS ? grid[t]![r]! : grid[t - THETA_BINS]![RHO_BINS - 1 - r]!
    )
  );
  const smoothedExt: number[][] = Array.from({ length: THETA_BINS * 2 }, () =>
    Array.from({ length: RHO_BINS }, () => 0)
  );
  for (let t = 0; t < THETA_BINS * 2; t++) {
    for (let r = 0; r < RHO_BINS; r++) {
      let sum = 0;
      for (let dt = -1; dt <= 1; dt++) {
        for (let dr = -1; dr <= 1; dr++) {
          const tt = (t + dt + THETA_BINS * 2) % (THETA_BINS * 2);
          const rr = r + dr;
          if (rr < 0 || rr >= RHO_BINS) continue;
          sum += ext[tt]![rr]!;
        }
      }
      smoothedExt[t]![r] = sum;
    }
  }
  return smoothedExt.slice(0, THETA_BINS);
}

function binCut(t: number, r: number, radius: number): { theta: number; rho: number } {
  return {
    theta: ((t + 0.5) / THETA_BINS) * Math.PI,
    rho: (((r + 0.5) / RHO_BINS) * 2 - 1) * radius,
  };
}

/** Two bins are the same strategy when they are within 20 degrees AND 25% of the rho range. */
function sameStrategy(
  t1: number,
  r1: number,
  t2: number,
  r2: number,
  radius: number
): boolean {
  const a = binCut(t1, r1, radius);
  const b = binCut(t2, r2, radius);
  const raw = Math.abs(a.theta - b.theta);
  const deg = Math.min(raw, Math.PI - raw) * (180 / Math.PI);
  const dRho = Math.abs(a.rho - b.rho) / (radius || 1);
  return deg < 20 && dRho < 0.5;
}

/** Peak-pick 2–3 distinct cutting strategies from quantized Hough bins. */
export function clusterCuts(bins: HeatmapBin[], radius: number, maxClusters = 3): CutCluster[] {
  const { grid, total } = buildGrid(bins);
  if (total === 0) return [];

  const smoothed = smoothSeamAware(grid);
  const work = grid.map((row) => [...row]);
  const clusters: CutCluster[] = [];

  for (let n = 0; n < maxClusters; n++) {
    let bestT = -1;
    let bestR = -1;
    let best = 0;
    for (let t = 0; t < THETA_BINS; t++) {
      for (let r = 0; r < RHO_BINS; r++) {
        const v = smoothed[t]![r]!;
        const alive = work[t]![r]! > 0;
        if (alive && v > best) {
          best = v;
          bestT = t;
          bestR = r;
        }
      }
    }
    if (best <= 0 || bestT < 0 || bestR < 0) break;

    let weight = 0;
    for (let t = 0; t < THETA_BINS; t++) {
      for (let r = 0; r < RHO_BINS; r++) {
        if (work[t]![r]! > 0 && sameStrategy(t, r, bestT, bestR, radius)) {
          weight += work[t]![r]!;
          work[t]![r] = 0;
        }
      }
    }

    const cut = binCut(bestT, bestR, radius);
    clusters.push({
      theta: cut.theta,
      rho: cut.rho,
      share: weight / total,
      weight,
      label: angleFamily(cut.theta),
    });
  }

  return clusters.sort((a, b) => b.share - a.share);
}
