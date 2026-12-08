import type { Polygon, Vec2 } from '../types';
import type { HalfPlane } from './clipper';
import {
  distancePointToPolygonBoundary,
  distancePointToSegment,
  pointInPolygon,
  segmentsIntersect,
} from './polygon';

/** Distance from a point to the infinite line (normal must be unit length). */
export function distancePointToLine(p: Vec2, line: HalfPlane): number {
  return Math.abs(p.x * line.normal.x + p.y * line.normal.y - line.offset);
}

/** True when the segment comes within `radius` of the circle's center. */
export function segmentIntersectsCircle(a: Vec2, b: Vec2, center: Vec2, radius: number): boolean {
  return distancePointToSegment(center, a, b) <= radius;
}

/** True when the infinite cut line passes within `radius` of the center. */
export function cutIntersectsCircle(line: HalfPlane, center: Vec2, radius: number): boolean {
  return distancePointToLine(center, line) <= radius;
}

/** True when the segment crosses or enters the polygon. */
export function segmentIntersectsPolygon(a: Vec2, b: Vec2, poly: Polygon): boolean {
  const n = poly.length;
  if (n === 0) return false;
  if (pointInPolygon(a, poly) || pointInPolygon(b, poly)) return true;
  for (let i = 0; i < n; i++) {
    if (segmentsIntersect(a, b, poly[i]!, poly[(i + 1) % n]!)) return true;
  }
  return false;
}

/** True when the whole circle sits inside the polygon without touching its boundary. */
export function circleInsidePolygon(center: Vec2, radius: number, poly: Polygon, eps = 1e-6): boolean {
  if (!pointInPolygon(center, poly)) return false;
  return distancePointToPolygonBoundary(center, poly) >= radius - eps;
}
