import type { Polygon, Vec2 } from '../types';

/** Distance epsilon in canonical board units (board is 1000 x 1000). */
export const GEOM_EPS = 1e-7;

// ---------------------------------------------------------------------------
// Vector primitives
// ---------------------------------------------------------------------------

export function vec(x: number, y: number): Vec2 {
  return { x, y };
}

export function vadd(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function vsub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function vscale(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, y: a.y * s };
}

export function vdot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function vcross(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

export function vlength(a: Vec2): number {
  return Math.hypot(a.x, a.y);
}

export function vdist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function vnormalize(a: Vec2): Vec2 {
  const len = vlength(a);
  return len < 1e-12 ? { x: 0, y: 0 } : { x: a.x / len, y: a.y / len };
}

/** Rotate 90 degrees: (x, y) -> (-y, x). */
export function vperp(a: Vec2): Vec2 {
  return { x: -a.y, y: a.x };
}

export function vlerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

// ---------------------------------------------------------------------------
// Polygon measurement
// ---------------------------------------------------------------------------

/** Signed shoelace area. Positive for CCW winding in math orientation. */
export function signedArea(poly: Polygon): number {
  const n = poly.length;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function area(poly: Polygon): number {
  return Math.abs(signedArea(poly));
}

export function totalArea(shapes: Polygon[]): number {
  let sum = 0;
  for (const shape of shapes) sum += area(shape);
  return sum;
}

/** Area-weighted centroid; falls back to the vertex average for degenerate polygons. */
export function centroid(poly: Polygon): Vec2 {
  const n = poly.length;
  let crossSum = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    const cross = a.x * b.y - b.x * a.y;
    crossSum += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(crossSum) < 1e-12) {
    const avg = poly.reduce((acc, p) => vadd(acc, p), vec(0, 0));
    return n === 0 ? vec(0, 0) : vscale(avg, 1 / n);
  }
  const denom = 3 * crossSum;
  return { x: cx / denom, y: cy / denom };
}

export function perimeter(poly: Polygon): number {
  const n = poly.length;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += vdist(poly[i]!, poly[(i + 1) % n]!);
  }
  return sum;
}

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export function boundingBox(poly: Polygon): Bounds {
  if (poly.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function boundingRadius(poly: Polygon, origin?: Vec2): number {
  if (poly.length === 0) return 0;
  const center = origin ?? centroid(poly);
  let max = 0;
  for (const p of poly) {
    const d = vdist(p, center);
    if (d > max) max = d;
  }
  return max;
}

// ---------------------------------------------------------------------------
// Point / segment relations
// ---------------------------------------------------------------------------

export function distancePointToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = vsub(b, a);
  const ap = vsub(p, a);
  const len2 = vdot(ab, ab);
  if (len2 < 1e-18) return vdist(p, a);
  const t = Math.max(0, Math.min(1, vdot(ap, ab) / len2));
  return vdist(p, vlerp(a, b, t));
}

export function distancePointToPolygonBoundary(p: Vec2, poly: Polygon): number {
  const n = poly.length;
  if (n === 0) return Infinity;
  let min = Infinity;
  for (let i = 0; i < n; i++) {
    const d = distancePointToSegment(p, poly[i]!, poly[(i + 1) % n]!);
    if (d < min) min = d;
  }
  return min;
}

/** Classic even-odd ray cast. Boundary points are unspecified; use the boundary check first if needed. */
export function pointInPolygon(p: Vec2, poly: Polygon): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y) {
      const x = ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
      if (p.x < x) inside = !inside;
    }
  }
  return inside;
}

export function pointOnPolygonBoundary(p: Vec2, poly: Polygon, eps = GEOM_EPS): boolean {
  return distancePointToPolygonBoundary(p, poly) <= eps;
}

// ---------------------------------------------------------------------------
// Segment intersection (used by simplicity checking and obstacle tests)
// ---------------------------------------------------------------------------

function orientation(a: Vec2, b: Vec2, c: Vec2): number {
  const v = vcross(vsub(b, a), vsub(c, a));
  if (Math.abs(v) < 1e-12) return 0;
  return v > 0 ? 1 : -1;
}

function onSegment(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    Math.min(a.x, b.x) - 1e-12 <= p.x &&
    p.x <= Math.max(a.x, b.x) + 1e-12 &&
    Math.min(a.y, b.y) - 1e-12 <= p.y &&
    p.y <= Math.max(a.y, b.y) + 1e-12
  );
}

/** True when segments a-b and c-d share at least one point. */
export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);

  if (o1 !== o2 && o3 !== o4) return true;

  if (o1 === 0 && onSegment(a, b, c)) return true;
  if (o2 === 0 && onSegment(a, b, d)) return true;
  if (o3 === 0 && onSegment(c, d, a)) return true;
  if (o4 === 0 && onSegment(c, d, b)) return true;

  return false;
}

/** O(n^2) self-intersection check for simple-polygon validation (UGC editor gate). */
export function isSimple(poly: Polygon): boolean {
  const n = poly.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    if (vdist(a, b) < 1e-12) return false;
    for (let j = i + 1; j < n; j++) {
      if (j === i) continue;
      const isAdjacent = j === i + 1 || (i === 0 && j === n - 1);
      const c = poly[j]!;
      const d = poly[(j + 1) % n]!;
      if (isAdjacent) {
        // Adjacent edges may only share their common endpoint.
        const shared = j === i + 1 ? b : a;
        const other1 = j === i + 1 ? a : b;
        const other2 = j === i + 1 ? d : c;
        const o1 = orientation(shared, other1, other2);
        const o2 = orientation(shared, other1, j === i + 1 ? c : d);
        // If the two non-shared endpoints are collinear on the same ray, it's a fold-back.
        if (o1 === 0 && o2 === 0 && vdot(vsub(other1, shared), vsub(other2, shared)) > 0) {
          return false;
        }
        continue;
      }
      if (segmentsIntersect(a, b, c, d)) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Cleanup helpers
// ---------------------------------------------------------------------------

export function dedupeVertices(poly: Polygon, eps = 1e-9): Polygon {
  const out: Polygon = [];
  for (const p of poly) {
    const last = out[out.length - 1];
    if (!last || vdist(last, p) > eps) out.push(p);
  }
  while (out.length > 1 && vdist(out[0]!, out[out.length - 1]!) <= eps) {
    out.pop();
  }
  return out;
}

export function removeCollinear(poly: Polygon, eps = 1e-9): Polygon {
  const clean = dedupeVertices(poly, eps);
  const n = clean.length;
  if (n < 3) return clean;
  const out: Polygon = [];
  for (let i = 0; i < n; i++) {
    const prev = clean[(i - 1 + n) % n]!;
    const cur = clean[i]!;
    const next = clean[(i + 1) % n]!;
    const cross = vcross(vsub(cur, prev), vsub(next, cur));
    const scale = vdist(prev, cur) * vdist(cur, next);
    if (Math.abs(cross) > eps * Math.max(1, scale)) out.push(cur);
  }
  return out.length >= 3 ? out : clean;
}

export function reversePolygon(poly: Polygon): Polygon {
  return [...poly].reverse();
}

/** Normalize winding so signed area is positive (CCW in math orientation). */
export function ensurePositiveWinding(poly: Polygon): Polygon {
  return signedArea(poly) < 0 ? reversePolygon(poly) : poly;
}

// ---------------------------------------------------------------------------
// polylabel: pole of inaccessibility, for labels inside non-convex pieces
// (Mapbox-style grid search with a best-first queue)
// ---------------------------------------------------------------------------

type Cell = { x: number; y: number; h: number; d: number; max: number };

class MaxHeap {
  private items: Cell[] = [];

  get size(): number {
    return this.items.length;
  }

  push(cell: Cell): void {
    this.items.push(cell);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent]!.max >= this.items[i]!.max) break;
      [this.items[parent], this.items[i]] = [this.items[i]!, this.items[parent]!];
      i = parent;
    }
  }

  pop(): Cell | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = 2 * i + 2;
        let largest = i;
        if (left < this.items.length && this.items[left]!.max > this.items[largest]!.max) {
          largest = left;
        }
        if (right < this.items.length && this.items[right]!.max > this.items[largest]!.max) {
          largest = right;
        }
        if (largest === i) break;
        [this.items[largest], this.items[i]] = [this.items[i]!, this.items[largest]!];
        i = largest;
      }
    }
    return top;
  }
}

function signedDistToPolygon(p: Vec2, poly: Polygon): number {
  const inside = pointInPolygon(p, poly);
  const d = distancePointToPolygonBoundary(p, poly);
  return inside ? d : -d;
}

/**
 * Returns the interior point farthest from the polygon boundary.
 * Good enough for score labels on concave pieces.
 */
export function polylabel(poly: Polygon, precision = 0.5): Vec2 {
  if (poly.length === 0) return vec(0, 0);
  const box = boundingBox(poly);
  const width = box.maxX - box.minX;
  const height = box.maxY - box.minY;
  if (width <= 0 || height <= 0) return vec(box.minX, box.minY);

  const cellSize = Math.min(width, height);
  if (cellSize <= 0) return vec(box.minX, box.minY);

  const heap = new MaxHeap();

  for (let x = box.minX; x < box.maxX; x += cellSize) {
    for (let y = box.minY; y < box.maxY; y += cellSize) {
      const c = { x: x + cellSize / 2, y: y + cellSize / 2 };
      const d = signedDistToPolygon(c, poly);
      heap.push({ x: c.x, y: c.y, h: cellSize, d, max: d + cellSize * Math.SQRT2 * 0.5 });
    }
  }

  let best: Vec2 = centroid(poly);
  let bestD = signedDistToPolygon(best, poly);

  const first = heap.pop();
  if (!first) return best;
  let bboxCell: Cell = first;

  while (bboxCell.max - bestD > precision && heap.size > 0) {
    const cell = bboxCell;
    const h = cell.h / 2;
    for (const dx of [-h, h]) {
      for (const dy of [-h, h]) {
        const c = { x: cell.x + dx, y: cell.y + dy };
        const d = signedDistToPolygon(c, poly);
        if (d > bestD) {
          bestD = d;
          best = c;
        }
        heap.push({ x: c.x, y: c.y, h, d, max: d + h * Math.SQRT2 * 0.5 });
      }
    }
    const next = heap.pop();
    if (!next) break;
    bboxCell = next;
  }

  return best;
}
