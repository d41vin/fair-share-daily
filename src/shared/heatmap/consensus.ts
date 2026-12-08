import type { CutLine } from '../types';
import { normalizeCut } from '../geometry/hough';
import { clusterCuts, type CutCluster, type HeatmapBin } from './cluster';

export type ConsensusResult = {
  cut: CutLine;
  /** Number of real cuts represented by the bins. */
  realPlays: number;
  /** Weight given to the cold-start prior. */
  priorWeight: number;
  /** True when a second faction holds > 30% of the cuts. */
  splitVerdict: boolean;
  factions: CutCluster[];
};

const SPLIT_THRESHOLD = 0.3;

function signedAngleDistance(a: number, b: number): number {
  // Difference between line orientations, in [-PI/2, PI/2].
  let d = (a - b) % Math.PI;
  if (d > Math.PI / 2) d -= Math.PI;
  if (d < -Math.PI / 2) d += Math.PI;
  return d;
}

function weightedMedian(entries: { value: number; weight: number }[]): number {
  const sorted = [...entries].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((s, e) => s + e.weight, 0);
  if (total <= 0) return 0;
  let acc = 0;
  for (const entry of sorted) {
    acc += entry.weight;
    if (acc >= total / 2) return entry.value;
  }
  return sorted[sorted.length - 1]?.value ?? 0;
}

/**
 * Crowd consensus for the Reddit Split: weighted circular mean orientation
 * (doubled angle) + weighted median offset, blended with a cold-start prior.
 */
export function crowdConsensus(
  bins: HeatmapBin[],
  radius: number,
  priorCut: CutLine,
  priorWeight = 6
): ConsensusResult {
  const prior = normalizeCut(priorCut);
  const realPlays = bins.reduce((s, b) => s + Math.max(0, b.count), 0);

  const factions = clusterCuts(bins, radius);
  const splitVerdict = (factions[1]?.share ?? 0) > SPLIT_THRESHOLD;

  if (realPlays === 0) {
    return { cut: prior, realPlays: 0, priorWeight, splitVerdict, factions };
  }

  // Circular mean of the doubled angle.
  let sumCos = Math.cos(2 * prior.theta) * priorWeight;
  let sumSin = Math.sin(2 * prior.theta) * priorWeight;
  for (const bin of bins) {
    if (bin.count <= 0) continue;
    const theta = ((bin.t + 0.5) / 60) * Math.PI;
    sumCos += Math.cos(2 * theta) * bin.count;
    sumSin += Math.sin(2 * theta) * bin.count;
  }
  let theta = 0.5 * Math.atan2(sumSin, sumCos);
  if (theta < 0) theta += Math.PI;
  theta = ((theta % Math.PI) + Math.PI) % Math.PI;

  // Weighted median offset along the consensus axis.
  const entries: { value: number; weight: number }[] = [];
  for (const bin of bins) {
    if (bin.count <= 0) continue;
    const binTheta = ((bin.t + 0.5) / 60) * Math.PI;
    let rho = (((bin.r + 0.5) / 40) * 2 - 1) * radius;
    if (Math.abs(signedAngleDistance(binTheta, theta)) > Math.PI / 2) rho = -rho;
    entries.push({ value: rho, weight: bin.count });
  }
  let priorRho = prior.rho;
  if (Math.abs(signedAngleDistance(prior.theta, theta)) > Math.PI / 2) priorRho = -priorRho;
  entries.push({ value: priorRho, weight: priorWeight });

  const rho = weightedMedian(entries);
  return {
    cut: normalizeCut({ theta, rho }),
    realPlays,
    priorWeight,
    splitVerdict,
    factions,
  };
}
