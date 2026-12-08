/**
 * Crowd-cut heatmap renderer.
 *
 * Player cuts are stored as quantized Hough bins (theta bin, rho bin, count).
 * Each bin describes one line family; drawing every family as a translucent
 * cobalt ink trail reconstructs the shape of the crowd's decisions without
 * shipping any individual player's cut.
 *
 * The consensus cut is drawn as a solid cobalt line on top of the trails; an
 * optional optimal / par cut is drawn as a dashed plum comparison line.
 */

import type { CutLine, Vec2 } from '../../shared/types';
import { binCenter, cutPointsInBox } from '../../shared/geometry/hough';
import { withAlpha } from './color';
import { BOARD_SIZE, boardToCanvas, type BoardTransform } from './transform';

/** One occupied Hough cell: theta bin, rho bin, and how many cuts landed in it. */
export type HoughBinCount = { t: number; r: number; count: number };

/** Everything needed to paint a crowd heatmap, independent of canvas size. */
export type HeatmapData = {
  bins: readonly HoughBinCount[];
  /** Bounding radius used when the cuts were quantized. */
  radius: number;
  /** Shape centroid the Hough bins are relative to, in board space. */
  origin: Vec2;
};

export type HeatmapOptions = HeatmapData & {
  transform: BoardTransform;
  /** Crowd median cut, drawn solid. */
  consensus?: CutLine | undefined;
  /** Solver's optimal cut, drawn dashed. */
  optimal?: CutLine | undefined;
  /** Global strength multiplier. Default 1. */
  opacity?: number | undefined;
};

/** Cobalt plate for crowd ink. */
export const HEATMAP_INK = '#2E5B88';
/** Plum plate for the optimal-cut comparison line. */
export const OPTIMAL_INK = '#7A3E65';

const PAPER = '#F6F1E7';
const TAU = Math.PI * 2;
const BOARD_BOX = { minX: 0, minY: 0, maxX: BOARD_SIZE, maxY: BOARD_SIZE };

/** Normalize a bin count against the busiest bin: 0 quiet, 1 hottest. */
export function binWeight(count: number, maxCount: number): number {
  if (maxCount <= 0) return 0;
  return Math.max(0, Math.min(1, count / maxCount));
}

/**
 * Convert a quantized Hough bin into the chord it cuts across the board.
 * Returns null when the line misses the board entirely (out-of-range bins).
 */
export function binToSegment(
  bin: HoughBinCount,
  radius: number,
  origin: Vec2
): { a: Vec2; b: Vec2 } | null {
  const cut = binCenter(bin.t, bin.r, radius);
  return cutPointsInBox(cut, origin, BOARD_BOX);
}

/**
 * Paint the crowd heatmap: ink trails per bin, density blobs at each family's
 * closest point to the origin, then the consensus and optimal lines.
 */
export function drawHeatmap(ctx: CanvasRenderingContext2D, options: HeatmapOptions): void {
  const { bins, radius, origin, transform } = options;
  const opacity = options.opacity ?? 1;
  if (bins.length === 0 || transform.scale <= 0 || opacity <= 0) return;

  let maxCount = 0;
  for (const bin of bins) {
    if (bin.count > maxCount) maxCount = bin.count;
  }
  if (maxCount <= 0) return;

  ctx.save();

  // --- Ink trails + density blobs -----------------------------------------
  for (const bin of bins) {
    const weight = binWeight(bin.count, maxCount);
    if (weight <= 0) continue;

    const cut = binCenter(bin.t, bin.r, radius);
    const segment = cutPointsInBox(cut, origin, BOARD_BOX);
    if (!segment) continue;

    const a = boardToCanvas(segment.a, transform);
    const b = boardToCanvas(segment.b, transform);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;

    const width = 0.8 + 3.4 * weight;
    const alpha = (0.1 + 0.5 * weight) * opacity;

    // Two bleed edges plus the core stroke: risograph ink is never uniform.
    const passes = [
      { offset: -1.4, alpha: alpha * 0.35, width: width * 1.5 },
      { offset: 0, alpha, width },
      { offset: 1.4, alpha: alpha * 0.35, width: width * 1.5 },
    ];
    ctx.lineCap = 'round';
    for (const pass of passes) {
      ctx.strokeStyle = withAlpha(HEATMAP_INK, pass.alpha);
      ctx.lineWidth = pass.width;
      ctx.beginPath();
      ctx.moveTo(a.x + nx * pass.offset, a.y + ny * pass.offset);
      ctx.lineTo(b.x + nx * pass.offset, b.y + ny * pass.offset);
      ctx.stroke();
    }

    // Density blob at the line's foot point (closest approach to origin).
    const foot = {
      x: origin.x + cut.rho * Math.cos(cut.theta),
      y: origin.y + cut.rho * Math.sin(cut.theta),
    };
    const footCanvas = boardToCanvas(foot, transform);
    const blobRadius = transform.scale * (14 + 60 * weight);
    for (let ring = 0; ring < 4; ring++) {
      ctx.fillStyle = withAlpha(HEATMAP_INK, (0.02 + 0.035 * weight) * opacity);
      ctx.beginPath();
      ctx.arc(footCanvas.x, footCanvas.y, blobRadius * (1 - ring * 0.22), 0, TAU);
      ctx.fill();
    }
  }

  // --- Consensus line ------------------------------------------------------
  if (options.consensus) {
    const segment = cutPointsInBox(options.consensus, origin, BOARD_BOX);
    if (segment) {
      const a = boardToCanvas(segment.a, transform);
      const b = boardToCanvas(segment.b, transform);
      strokeLine(ctx, a, b, withAlpha(PAPER, 0.9), 6);
      strokeLine(ctx, a, b, HEATMAP_INK, 2.4);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      ctx.fillStyle = HEATMAP_INK;
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mid.x, mid.y - 5);
      ctx.lineTo(mid.x + 5, mid.y);
      ctx.lineTo(mid.x, mid.y + 5);
      ctx.lineTo(mid.x - 5, mid.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // --- Optimal / par comparison line --------------------------------------
  if (options.optimal) {
    const segment = cutPointsInBox(options.optimal, origin, BOARD_BOX);
    if (segment) {
      const a = boardToCanvas(segment.a, transform);
      const b = boardToCanvas(segment.b, transform);
      strokeLine(ctx, a, b, withAlpha(PAPER, 0.85), 4);
      ctx.setLineDash([7, 5]);
      strokeLine(ctx, a, b, OPTIMAL_INK, 1.6);
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
}

function strokeLine(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  color: string,
  width: number
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}
