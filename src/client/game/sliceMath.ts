import type { BoardItem, CutLine, RoundSpec, Vec2 } from '../../shared/types';
import { cutFromPoints, cutToHalfPlane } from '../../shared/geometry/hough';
import { cutIntersectsCircle, segmentIntersectsPolygon } from '../../shared/geometry/intersections';
import { pointInPolygon, vdist } from '../../shared/geometry/polygon';
import { boardOrigin } from '../../shared/geometry/scorer';

export const BOARD_SIZE = 1000;
export const MIN_STROKE_PX = 28;

/** Maps canonical board space [0,1000]^2 into a canvas box, letterboxed. */
export type BoardTransform = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

export function fitBoard(width: number, height: number, padding = 0): BoardTransform {
  const availW = Math.max(1, width - padding * 2);
  const availH = Math.max(1, height - padding * 2);
  const scale = Math.min(availW, availH) / BOARD_SIZE;
  return {
    scale,
    offsetX: (width - BOARD_SIZE * scale) / 2,
    offsetY: (height - BOARD_SIZE * scale) / 2,
  };
}

export function screenToBoard(p: Vec2, t: BoardTransform): Vec2 {
  if (t.scale <= 0) return { x: 0, y: 0 };
  return { x: (p.x - t.offsetX) / t.scale, y: (p.y - t.offsetY) / t.scale };
}

export function boardToScreen(p: Vec2, t: BoardTransform): Vec2 {
  return { x: p.x * t.scale + t.offsetX, y: p.y * t.scale + t.offsetY };
}

/**
 * On touch, lift the effective cut point above the thumb. Flips below when
 * the finger is near the top edge so the sightline never leaves the canvas.
 */
export function applyThumbOffset(
  screen: Vec2,
  pointerType: string,
  offset = 52,
  flipMargin = 72
): { point: Vec2; flipped: boolean } {
  if (pointerType !== 'touch') return { point: screen, flipped: false };
  const flipped = screen.y - offset < flipMargin;
  return {
    point: { x: screen.x, y: screen.y + (flipped ? offset : -offset) },
    flipped,
  };
}

export type CutValidity = {
  ok: boolean;
  blockedBy: BoardItem[];
  entersShape: boolean;
  cut: CutLine;
};

/** Validate an aimed cut against pillars/fragiles and shape entry. */
export function validateCut(spec: RoundSpec, a: Vec2, b: Vec2): CutValidity {
  const origin = boardOrigin(spec);
  const cut = cutFromPoints(a, b, origin);
  const line = cutToHalfPlane(cut, origin);
  const blockedBy = spec.items.filter(
    (item) =>
      (item.kind === 'pillar' || item.kind === 'fragile') &&
      cutIntersectsCircle(line, item.at, item.radius)
  );
  const entersShape = spec.shapes.some(
    (poly) =>
      pointInPolygon(a, poly) ||
      pointInPolygon(b, poly) ||
      segmentIntersectsPolygon(a, b, poly)
  );
  return { ok: blockedBy.length === 0 && entersShape, blockedBy, entersShape, cut };
}

/** Distance in screen pixels of a board-space segment. */
export function strokeLengthPx(a: Vec2, b: Vec2, t: BoardTransform): number {
  return vdist(a, b) * t.scale;
}
