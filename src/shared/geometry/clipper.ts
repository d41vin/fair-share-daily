import type { Polygon, Vec2 } from '../types';
import {
  area,
  dedupeVertices,
  distancePointToPolygonBoundary,
  ensurePositiveWinding,
  pointInPolygon,
  removeCollinear,
  signedArea,
  vdist,
  vdot,
  vlerp,
  vsub,
} from './polygon';

/**
 * A directed half-plane: points with dot(p, normal) < offset are "negative",
 * points with dot(p, normal) > offset are "positive".
 */
export type HalfPlane = {
  normal: Vec2;
  offset: number;
};

export type SplitOptions = {
  /** Absolute distance epsilon in board units. */
  eps?: number;
  /** Drop fragments smaller than this fraction of the polygon's total area. */
  minAreaFraction?: number;
};

export type SplitResult = {
  positive: Polygon[];
  negative: Polygon[];
};

export function signedDistance(line: HalfPlane, p: Vec2): number {
  return p.x * line.normal.x + p.y * line.normal.y - line.offset;
}

export function makeHalfPlane(normal: Vec2, through: Vec2): HalfPlane {
  const len = Math.hypot(normal.x, normal.y) || 1;
  const n = { x: normal.x / len, y: normal.y / len };
  return { normal: n, offset: n.x * through.x + n.y * through.y };
}

/** The cut line through two points; the normal points left of a→b. */
export function halfPlaneThroughPoints(a: Vec2, b: Vec2): HalfPlane {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return makeHalfPlane({ x: -dy, y: dx }, a);
}

type RingNode = { p: Vec2; side: -1 | 0 | 1 };

type Arc = {
  /** Crossing id where the arc starts (ring order). */
  from: number;
  /** Crossing id where the arc ends. */
  to: number;
  side: 1 | -1;
  /** Vertices including both endpoint crossing points. */
  vertices: Vec2[];
};

const EMPTY: SplitResult = { positive: [], negative: [] };

/**
 * Exact half-plane split of a simple (possibly non-convex) polygon.
 *
 * 1. Insert every crossing into the cyclic ring and cut the ring into arcs
 *    between consecutive crossings.
 * 2. Sort crossing points along the cut line and keep the intervals that lie
 *    inside the polygon ("interior chords").
 * 3. For each side, walk alternating boundary arcs and interior chords,
 *    emitting one simple polygon per closed cycle.
 *
 * A concave polygon cut by one line can therefore produce 3+ pieces, and
 * chords never cut through a concave bay (the bug class of naive pairing).
 * Cuts through vertices are handled; pure tangency is not treated as a split.
 */
export function splitPolygonByLine(
  poly: Polygon,
  line: HalfPlane,
  options: SplitOptions = {}
): SplitResult {
  const eps = options.eps ?? 1e-7;
  const clean = dedupeVertices(poly);
  if (clean.length < 3) return EMPTY;

  const totalArea = Math.abs(signedArea(clean));
  const minArea = totalArea * (options.minAreaFraction ?? 0);
  const n = clean.length;
  const dist = clean.map((p) => signedDistance(line, p));

  if (dist.every((d) => Math.abs(d) <= eps)) return EMPTY;

  const raw: number[] = dist.map((d) => (d > eps ? 1 : d < -eps ? -1 : 0));
  const side: number[] = raw.slice();

  const findNonZero = (from: number, step: number): number => {
    for (let k = 1; k <= n; k++) {
      const idx = (((from + step * k) % n) + n) % n;
      const s = raw[idx]!;
      if (s !== 0) return s;
    }
    return 0;
  };

  for (let i = 0; i < n; i++) {
    if (raw[i] !== 0) continue;
    const prev = findNonZero(i, -1);
    const next = findNonZero(i, 1);
    // A vertex on the line splits the ring only when the curve truly crosses
    // there (neighbours on opposite sides). Tangent touches stay on one side.
    side[i] = prev !== 0 && next !== 0 && prev !== next ? 0 : prev || next;
  }

  const hasPositive = side.some((s) => s > 0);
  const hasNegative = side.some((s) => s < 0);
  if (!hasPositive && !hasNegative) return EMPTY;
  if (!hasNegative) return { positive: [ensurePositiveWinding(clean)], negative: [] };
  if (!hasPositive) return { positive: [], negative: [ensurePositiveWinding(clean)] };

  // ---- Ring with crossings ------------------------------------------------
  const nodes: RingNode[] = [];
  const crossingIds: number[] = []; // per node: crossing id or -1
  const crossingPoints: Vec2[] = [];
  const crossingNodeIndex: number[] = []; // crossing id -> ring node index

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (side[i] === 0) {
      crossingNodeIndex.push(nodes.length);
      crossingIds.push(crossingPoints.length);
      crossingPoints.push(clean[i]!);
      nodes.push({ p: clean[i]!, side: 0 });
    } else {
      crossingIds.push(-1);
      nodes.push({ p: clean[i]!, side: side[i]! as -1 | 1 });
    }
    if (side[i] !== 0 && side[j] !== 0 && side[i] !== side[j]) {
      const di = dist[i]!;
      const dj = dist[j]!;
      const t = Math.max(0, Math.min(1, di / (di - dj)));
      const p = vlerp(clean[i]!, clean[j]!, t);
      crossingNodeIndex.push(nodes.length);
      crossingIds.push(crossingPoints.length);
      crossingPoints.push(p);
      nodes.push({ p, side: 0 });
    }
  }

  const K = crossingPoints.length;
  if (K < 2 || K % 2 !== 0) {
    const s = side.find((v) => v !== 0) ?? 1;
    return s > 0
      ? { positive: [ensurePositiveWinding(clean)], negative: [] }
      : { positive: [], negative: [ensurePositiveWinding(clean)] };
  }

  // ---- Boundary arcs between consecutive crossings ------------------------
  const arcs: Arc[] = [];
  const crossingRingOrder: number[] = []; // ring node index per crossing id, in ring order
  for (let i = 0; i < nodes.length; i++) {
    const cid = crossingIds[i]!;
    if (cid >= 0) {
      while (crossingRingOrder.length <= cid) crossingRingOrder.push(-1);
      crossingRingOrder[cid] = i;
    }
  }
  // crossing ids were assigned in ring order already, so they are 0..K-1 in order.

  for (let k = 0; k < K; k++) {
    const startNode = crossingRingOrder[k]!;
    const endNode = crossingRingOrder[(k + 1) % K]!;
    const vertices: Vec2[] = [];
    let i = startNode;
    for (;;) {
      vertices.push(nodes[i]!.p);
      if (i === endNode) break;
      i = (i + 1) % nodes.length;
      if (vertices.length > nodes.length + 1) break; // safety
    }
    if (vertices.length < 2) continue;

    // Side of the arc from the first clearly off-line segment.
    let arcSide: 1 | -1 | 0 = 0;
    for (let a = 0; a < vertices.length - 1 && arcSide === 0; a++) {
      const d = signedDistance(line, vlerp(vertices[a]!, vertices[a + 1]!, 0.5));
      if (d > eps) arcSide = 1;
      else if (d < -eps) arcSide = -1;
    }
    if (arcSide === 0) continue; // arc runs along the line (degenerate edge)

    arcs.push({ from: k, to: (k + 1) % K, side: arcSide, vertices });
  }

  // ---- Interior chords along the line -------------------------------------
  const p0 = { x: line.normal.x * line.offset, y: line.normal.y * line.offset };
  const dir = { x: -line.normal.y, y: line.normal.x };

  const sorted = Array.from({ length: K }, (_, i) => i).sort((a, b) => {
    const ta = vdot(vsub(crossingPoints[a]!, p0), dir);
    const tb = vdot(vsub(crossingPoints[b]!, p0), dir);
    return ta - tb;
  });

  const chordNeighbours: number[][] = Array.from({ length: K }, () => []);
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    const pa = crossingPoints[a]!;
    const pb = crossingPoints[b]!;
    if (vdist(pa, pb) < eps) continue;
    if (intervalInsidePolygon(pa, pb, clean, dir, eps)) {
      chordNeighbours[a]!.push(b);
      chordNeighbours[b]!.push(a);
    }
  }

  // ---- Walk cycles per side ----------------------------------------------
  const result: SplitResult = { positive: [], negative: [] };

  for (const s of [1, -1] as const) {
    const sideArcs = arcs.filter((a) => a.side === s);
    const arcFrom = new Map<number, Arc>();
    for (const arc of sideArcs) {
      if (!arcFrom.has(arc.from)) arcFrom.set(arc.from, arc);
    }
    const usedArcs = new Set<Arc>();
    const usedChords = new Set<string>();
    const chordKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

    for (const startArc of sideArcs) {
      if (usedArcs.has(startArc)) continue;

      const startCrossing = startArc.from;
      const verts: Vec2[] = [];
      let current: Arc | undefined = startArc;
      let closed = false;
      let guard = 0;

      while (current && guard++ < K + 2) {
        usedArcs.add(current);
        // Keep every vertex: the chord from the previous arc's end to this
        // arc's start is the implicit edge between the two entries.
        verts.push(...current.vertices);

        const b = current.to;
        // Pick an unused interior chord incident to b.
        let nextCrossing: number | undefined = chordNeighbours[b]!.find(
          (c) => !usedChords.has(chordKey(b, c))
        );
        if (nextCrossing === undefined) break;
        usedChords.add(chordKey(b, nextCrossing));

        if (nextCrossing === startCrossing) {
          closed = true;
          break;
        }
        current = arcFrom.get(nextCrossing);
      }

      if (!closed && verts.length < 3) continue;
      const piece = removeCollinear(dedupeVertices(verts));
      if (piece.length < 3) continue;
      if (!piece.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) continue;
      const a = area(piece);
      if (a <= 1e-12 || a <= minArea) continue;
      const normalized = ensurePositiveWinding(piece);
      if (s > 0) result.positive.push(normalized);
      else result.negative.push(normalized);
    }
  }

  return result;
}

function intervalInsidePolygon(
  a: Vec2,
  b: Vec2,
  poly: Polygon,
  dir: Vec2,
  eps: number
): boolean {
  const mid = vlerp(a, b, 0.5);
  if (distancePointToPolygonBoundary(mid, poly) > eps * 10) {
    return pointInPolygon(mid, poly);
  }
  const len = vdist(a, b);
  for (const delta of [1e-4, 1e-3, 1e-2]) {
    if (delta >= len / 2) break;
    for (const sgn of [1, -1]) {
      const probe = { x: mid.x + dir.x * delta * sgn, y: mid.y + dir.y * delta * sgn };
      if (distancePointToPolygonBoundary(probe, poly) > eps * 10) {
        return pointInPolygon(probe, poly);
      }
    }
  }
  return false;
}

/** Split every polygon in a set, returning the union of both sides. */
export function splitPolygonsByLine(
  polys: Polygon[],
  line: HalfPlane,
  options: SplitOptions = {}
): SplitResult {
  const positive: Polygon[] = [];
  const negative: Polygon[] = [];
  for (const poly of polys) {
    const split = splitPolygonByLine(poly, line, options);
    positive.push(...split.positive);
    negative.push(...split.negative);
  }
  return { positive, negative };
}

/** Apply a sequence of cuts, keeping every resulting piece. */
export function applyCuts(
  polys: Polygon[],
  lines: HalfPlane[],
  options: SplitOptions = {}
): Polygon[] {
  let pieces = polys;
  for (const line of lines) {
    const split = splitPolygonsByLine(pieces, line, options);
    pieces = [...split.positive, ...split.negative];
  }
  return pieces;
}

/** Segment of the cut line clipped to a bounding box (for rendering). */
export function cutSegmentInBounds(
  line: HalfPlane,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): { a: Vec2; b: Vec2 } | null {
  const n = line.normal;
  const d = { x: -n.y, y: n.x };
  const p0 = { x: n.x * line.offset, y: n.y * line.offset };
  const corners: Vec2[] = [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
  const ts: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    const da = signedDistance(line, a);
    const db = signedDistance(line, b);
    if ((da > 0 && db > 0) || (da < 0 && db < 0)) continue;
    if (Math.abs(da - db) < 1e-12) {
      ts.push(vdot(vsub(a, p0), d), vdot(vsub(b, p0), d));
      continue;
    }
    const t = da / (da - db);
    const p = vlerp(a, b, t);
    ts.push(vdot(vsub(p, p0), d));
  }
  if (ts.length < 2) return null;
  const lo = Math.min(...ts);
  const hi = Math.max(...ts);
  return {
    a: { x: p0.x + d.x * lo, y: p0.y + d.y * lo },
    b: { x: p0.x + d.x * hi, y: p0.y + d.y * hi },
  };
}
