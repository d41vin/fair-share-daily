/**
 * Board-space to canvas-space transform.
 *
 * Board space is the canonical [0, 1000] x [0, 1000] square, y down. The
 * transform letterboxes that square into an arbitrary canvas box while
 * preserving aspect ratio, and carries the device pixel ratio so callers can
 * size the backing store without recomputing it. All math here is pure and
 * unit tested; renderers receive an explicit transform instead of reading
 * globals.
 */

import type { Vec2 } from '../../shared/types';

/** Side length of the canonical board square. */
export const BOARD_SIZE = 1000;

export type BoardTransform = {
  /** CSS pixels per board unit. */
  scale: number;
  /** CSS pixel x offset of the board origin. */
  offsetX: number;
  /** CSS pixel y offset of the board origin. */
  offsetY: number;
  /** Device pixel ratio the canvas backing store uses. */
  dpr: number;
  /** Canvas width in CSS pixels. */
  width: number;
  /** Canvas height in CSS pixels. */
  height: number;
};

/**
 * Fit the board into `width` x `height` CSS pixels, leaving `inset` pixels of
 * margin on every side. Degenerate sizes clamp to zero instead of producing
 * NaN or negative scales.
 */
export function createBoardTransform(
  width: number,
  height: number,
  dpr = 1,
  inset = 0
): BoardTransform {
  const safeWidth = Math.max(0, width);
  const safeHeight = Math.max(0, height);
  const pad = Math.max(0, inset);
  const usableWidth = Math.max(0, safeWidth - pad * 2);
  const usableHeight = Math.max(0, safeHeight - pad * 2);
  const scale = Math.min(usableWidth, usableHeight) / BOARD_SIZE;
  return {
    scale,
    offsetX: pad + (usableWidth - BOARD_SIZE * scale) / 2,
    offsetY: pad + (usableHeight - BOARD_SIZE * scale) / 2,
    dpr: dpr > 0 ? dpr : 1,
    width: safeWidth,
    height: safeHeight,
  };
}

/** Map a board-space point into canvas CSS pixels. */
export function boardToCanvas(point: Vec2, transform: BoardTransform): Vec2 {
  return {
    x: transform.offsetX + point.x * transform.scale,
    y: transform.offsetY + point.y * transform.scale,
  };
}

/** Inverse of `boardToCanvas`. */
export function canvasToBoard(point: Vec2, transform: BoardTransform): Vec2 {
  const scale = transform.scale === 0 ? 1 : transform.scale;
  return {
    x: (point.x - transform.offsetX) / scale,
    y: (point.y - transform.offsetY) / scale,
  };
}

/** Convert a length measured in board units into CSS pixels. */
export function boardLength(length: number, transform: BoardTransform): number {
  return length * transform.scale;
}
