/**
 * Parametric board silhouettes for the seven Fair Share themes.
 *
 * Every shape is generated from a seeded `Rng`, normalized into the board
 * margin (inside [100, 900] on both axes, centred near (500, 500)), validated
 * with `isSimple()`, and returned with positive (CCW) winding.
 *
 * `pickShape` is the only entry point consumers need. It returns a single
 * `Polygon` for connected silhouettes and `Polygon[]` for island groups;
 * `isIslandGroup` disambiguates the two at runtime (a `Polygon` is an array of
 * points, an island group is an array of polygons).
 */

import type { Polygon, ThemeId, Vec2 } from '../types';
import type { Rng } from '../rng';
import {
  area,
  boundingBox,
  dedupeVertices,
  ensurePositiveWinding,
  isSimple,
  removeCollinear,
} from '../geometry/polygon';

/** The library never leaves this margin, matching the board-space contract. */
export const SHAPE_BOUNDS: { readonly min: number; readonly max: number } = { min: 100, max: 900 };

const TAU = Math.PI * 2;
/** Longest side of a fitted silhouette in board units. */
const FIT_EXTENT = 640;
const BOARD_CENTER = 500;
const CENTER_JITTER = 18;
const MIN_RING_AREA = 1500;

type ShapeFamily = {
  readonly id: string;
  readonly islands: boolean;
  readonly make: (rng: Rng) => Polygon | Polygon[];
};

// ---------------------------------------------------------------------------
// Runtime narrowing: Polygon | Polygon[]
// ---------------------------------------------------------------------------

/**
 * A `Polygon` is an array of points; an island group is an array of polygons.
 * The first element decides: a point is an object, a polygon is an array.
 */
export function isIslandGroup(shape: Polygon | Polygon[]): shape is Polygon[] {
  return shape.length > 0 && Array.isArray(shape[0]);
}

// ---------------------------------------------------------------------------
// Small geometric builders (all local coordinates; fitShape centres them)
// ---------------------------------------------------------------------------

function angleDelta(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** A star-shaped polygon sampled from a positive radial function. */
function radial(n: number, radiusAt: (angle: number) => number, phase = 0): Polygon {
  const out: Polygon = [];
  for (let i = 0; i < n; i++) {
    const a = phase + (i / n) * TAU;
    const r = Math.max(6, radiusAt(a));
    out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return out;
}

function ellipse(rx: number, ry: number, n = 32, phase = 0): Polygon {
  const out: Polygon = [];
  for (let i = 0; i < n; i++) {
    const a = phase + (i / n) * TAU;
    out.push({ x: Math.cos(a) * rx, y: Math.sin(a) * ry });
  }
  return out;
}

function translate(poly: Polygon, dx: number, dy: number): Polygon {
  return poly.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

/** Board units are ~0.3 px on a phone: hundredths are invisible but shrink JSON. */
function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

function chamferRect(w: number, h: number, chamfer: number): Polygon {
  const c = Math.min(chamfer, Math.min(w, h) / 3);
  return [
    { x: -w / 2 + c, y: -h / 2 },
    { x: w / 2 - c, y: -h / 2 },
    { x: w / 2, y: -h / 2 + c },
    { x: w / 2, y: h / 2 - c },
    { x: w / 2 - c, y: h / 2 },
    { x: -w / 2 + c, y: h / 2 },
    { x: -w / 2, y: h / 2 - c },
    { x: -w / 2, y: -h / 2 + c },
  ];
}

function star(outer: number, inner: number, points: number, rotation = 0): Polygon {
  const out: Polygon = [];
  const n = points * 2;
  for (let i = 0; i < n; i++) {
    const a = rotation + (i / n) * TAU - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return out;
}

/** A C-shaped band between two concentric arcs (crescent, atoll, pretzel...). */
function ringSector(outer: number, inner: number, a0: number, a1: number, steps = 16): Polygon {
  const out: Polygon = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push({ x: Math.cos(a) * outer, y: Math.sin(a) * outer });
  }
  for (let i = steps; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push({ x: Math.cos(a) * inner, y: Math.sin(a) * inner });
  }
  return out;
}

type Notch = { edge: number; t0: number; t1: number; depth: number };

/**
 * Push rectangular notches into the interior of a ring's edges. The base ring
 * must be CCW so the interior is on the left of each edge.
 */
function withNotches(base: Polygon, notches: readonly Notch[]): Polygon {
  const ring = ensurePositiveWinding(base);
  const out: Polygon = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    out.push(a);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const inward = { x: -dy / len, y: dx / len };
    const onEdge = notches.filter((n) => n.edge === i).sort((p, q) => p.t0 - q.t0);
    for (const notch of onEdge) {
      const p0 = { x: a.x + dx * notch.t0, y: a.y + dy * notch.t0 };
      const p1 = { x: a.x + dx * notch.t1, y: a.y + dy * notch.t1 };
      out.push(p0);
      out.push({ x: p0.x + inward.x * notch.depth, y: p0.y + inward.y * notch.depth });
      out.push({ x: p1.x + inward.x * notch.depth, y: p1.y + inward.y * notch.depth });
      out.push(p1);
    }
  }
  return out;
}

/** Soft blob: a few harmonics around a circle, always star-shaped/simple. */
function blob(rng: Rng, base = 130, n = 30, terms = 3, amp = 0.14): Polygon {
  const harmonics: { freq: number; phase: number; weight: number }[] = [];
  const used: number[] = [];
  while (harmonics.length < terms) {
    const freq = 2 + Math.floor(rng() * 5);
    if (used.includes(freq)) continue;
    used.push(freq);
    harmonics.push({ freq, phase: rng() * TAU, weight: amp * (0.6 + rng() * 0.8) });
  }
  const phase = rng() * TAU;
  return radial(
    n,
    (a) => {
      let r = 1;
      for (const h of harmonics) r += h.weight * Math.sin(h.freq * a + h.phase);
      return base * Math.max(0.45, r);
    },
    phase
  );
}

/** Disc with soft bites taken out of the rim (tart, galette, cookie...). */
function bittenDisc(rng: Rng, base = 150, bites = 2): Polygon {
  const waveFreq = 4 + Math.floor(rng() * 4);
  const wavePhase = rng() * TAU;
  const biteCenters: number[] = [];
  for (let i = 0; i < bites; i++) biteCenters.push(rng() * TAU);
  const biteWidth = 0.16 + rng() * 0.12;
  const biteDepth = 0.34 + rng() * 0.18;
  return radial(36, (a) => {
    let r = 1 + 0.07 * Math.sin(waveFreq * a + wavePhase);
    for (const center of biteCenters) {
      const d = angleDelta(a, center);
      r -= biteDepth * Math.exp(-(d * d) / (2 * biteWidth * biteWidth));
    }
    return base * Math.max(0.35, r);
  });
}

/** Three separate land masses for island-chain silhouettes. */
function islandChain(rng: Rng): Polygon[] {
  const count = 3;
  const shapes: Polygon[] = [];
  const start = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const a = start + (i / count) * TAU + (rng() - 0.5) * 0.5;
    const dist = 150 + rng() * 70;
    const size = 70 + rng() * 55;
    const island = blob(rng, size, 26, 3, 0.12);
    shapes.push(translate(island, Math.cos(a) * dist, Math.sin(a) * dist));
  }
  return shapes;
}

// ---------------------------------------------------------------------------
// Theme families
// ---------------------------------------------------------------------------

const BAKERY: readonly ShapeFamily[] = [
  {
    id: 'bakery-tart',
    islands: false,
    make: (rng) => bittenDisc(rng, 150, 2 + Math.floor(rng() * 2)),
  },
  {
    id: 'bakery-croissant',
    islands: false,
    make: (rng) => {
      const span = 1.15 + rng() * 0.35;
      const a0 = rng() * TAU;
      return ringSector(160, 78 + rng() * 20, a0, a0 + span * Math.PI);
    },
  },
  {
    id: 'bakery-boule',
    islands: false,
    make: (rng) => {
      const ring = ellipse(155, 120, 32);
      const edge = 8 + Math.floor(rng() * 6);
      return withNotches(ring, [
        { edge, t0: 0.25, t1: 0.7, depth: 45 + rng() * 25 },
        { edge: (edge + 16) % 32, t0: 0.35, t1: 0.6, depth: 20 + rng() * 15 },
      ]);
    },
  },
  {
    id: 'bakery-galette',
    islands: false,
    make: (rng) => bittenDisc(rng, 145, 1),
  },
];

const BLUEPRINTS: readonly ShapeFamily[] = [
  {
    id: 'blueprints-courtyard',
    islands: false,
    make: (rng) => {
      const w = 300 + rng() * 60;
      const h = 270 + rng() * 60;
      const arm = 105 + rng() * 50;
      return [
        { x: -w / 2, y: -h / 2 },
        { x: w / 2, y: -h / 2 },
        { x: w / 2, y: -h / 2 + arm },
        { x: -w / 2 + arm, y: -h / 2 + arm },
        { x: -w / 2 + arm, y: h / 2 },
        { x: -w / 2, y: h / 2 },
      ];
    },
  },
  {
    id: 'blueprints-gallery',
    islands: false,
    make: (rng) => {
      const w = 320;
      const h = 300;
      const t = 85 + rng() * 25;
      return [
        { x: -w / 2, y: -h / 2 },
        { x: w / 2, y: -h / 2 },
        { x: w / 2, y: h / 2 },
        { x: t / 2, y: h / 2 },
        { x: t / 2, y: h / 2 - t },
        { x: -t / 2, y: h / 2 - t },
        { x: -t / 2, y: h / 2 },
        { x: -w / 2, y: h / 2 },
      ];
    },
  },
  {
    id: 'blueprints-wing',
    islands: false,
    make: (rng) => {
      const ring = chamferRect(330, 270, 24);
      const inset = 0.1 + rng() * 0.05;
      return withNotches(ring, [
        { edge: 1, t0: inset, t1: inset + 0.18, depth: 85 + rng() * 25 },
        { edge: 1, t0: 0.6, t1: 0.6 + 0.18, depth: 85 + rng() * 25 },
      ]);
    },
  },
  {
    id: 'blueprints-loft',
    islands: false,
    make: (rng) => {
      const ring = chamferRect(320, 260, 30 + rng() * 20);
      return withNotches(ring, [
        { edge: 7, t0: 0.3, t1: 0.6, depth: 55 + rng() * 25 },
        { edge: 3, t0: 0.55, t1: 0.75, depth: 40 + rng() * 20 },
      ]);
    },
  },
];

const STAINED_GLASS: readonly ShapeFamily[] = [
  {
    id: 'stained-rose',
    islands: false,
    make: (rng) => star(175, 92 + rng() * 20, 8 + Math.floor(rng() * 5), rng() * TAU),
  },
  {
    id: 'stained-lantern',
    islands: false,
    make: (rng) => {
      const ring = chamferRect(210, 320, 40);
      return withNotches(ring, [
        { edge: 5, t0: 0.2, t1: 0.8, depth: 40 + rng() * 25 },
        { edge: 1, t0: 0.2, t1: 0.8, depth: 40 + rng() * 25 },
      ]);
    },
  },
  {
    id: 'stained-suncatcher',
    islands: false,
    make: (rng) => {
      const a0 = rng() * TAU;
      return ringSector(165, 68 + rng() * 25, a0, a0 + (1.15 + rng() * 0.35) * Math.PI);
    },
  },
  {
    id: 'stained-cathedral',
    islands: false,
    make: (rng) => {
      const halfWidth = 140 + rng() * 30;
      const height = 300;
      const shoulder = height * (0.28 + rng() * 0.1);
      const bottomY = height / 2;
      const apexY = -height / 2;
      const steps = 10;
      const out: Polygon = [
        { x: -halfWidth, y: bottomY },
        { x: halfWidth, y: bottomY },
        { x: halfWidth, y: bottomY - shoulder },
      ];
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        out.push({
          x: mt * mt * halfWidth + 2 * mt * t * halfWidth,
          y: mt * mt * (bottomY - shoulder) + 2 * mt * t * apexY + t * t * apexY,
        });
      }
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        out.push({
          x: -(mt * mt * halfWidth + 2 * mt * t * halfWidth),
          y: mt * mt * apexY + 2 * mt * t * apexY + t * t * (bottomY - shoulder),
        });
      }
      out.push({ x: -halfWidth, y: bottomY });
      return out;
    },
  },
];

const BENTO: readonly ShapeFamily[] = [
  {
    id: 'bento-tray',
    islands: false,
    make: (rng) => {
      const ring = chamferRect(330, 250, 28 + rng() * 16);
      return withNotches(ring, [
        { edge: 5, t0: 0.18, t1: 0.34, depth: 48 + rng() * 18 },
        { edge: 5, t0: 0.62, t1: 0.82, depth: 48 + rng() * 18 },
        { edge: 1, t0: 0.35, t1: 0.55, depth: 34 + rng() * 16 },
      ]);
    },
  },
  {
    id: 'bento-onigiri',
    islands: false,
    make: (rng) => {
      const ring: Polygon = [
        { x: -160, y: 105 },
        { x: -20, y: -135 - rng() * 20 },
        { x: 40, y: -125 },
        { x: 160, y: 100 },
        { x: 120, y: 145 },
        { x: -125, y: 145 },
      ];
      return withNotches(ensurePositiveWinding(ring), [
        { edge: 4, t0: 0.35, t1: 0.65, depth: 34 + rng() * 18 },
      ]);
    },
  },
  {
    id: 'bento-sushi',
    islands: false,
    make: (rng) => {
      const ring = ellipse(175, 115, 32);
      return withNotches(ring, [
        { edge: 4 + Math.floor(rng() * 6), t0: 0.3, t1: 0.7, depth: 32 + rng() * 20 },
      ]);
    },
  },
  {
    id: 'bento-divider',
    islands: false,
    make: (rng) => {
      const a = 90 + rng() * 25;
      const b = 210 + rng() * 25;
      return [
        { x: -b, y: -a },
        { x: -a, y: -a },
        { x: -a, y: -b },
        { x: a, y: -b },
        { x: a, y: -a },
        { x: b, y: -a },
        { x: b, y: a },
        { x: a, y: a },
        { x: a, y: b },
        { x: -a, y: b },
        { x: -a, y: a },
        { x: -b, y: a },
      ];
    },
  },
];

const ARCHIPELAGO: readonly ShapeFamily[] = [
  { id: 'archipelago-islands', islands: true, make: islandChain },
  {
    id: 'archipelago-atoll',
    islands: false,
    make: (rng) => {
      const a0 = rng() * TAU;
      return ringSector(170, 72 + rng() * 28, a0, a0 + (1.3 + rng() * 0.25) * Math.PI);
    },
  },
  {
    id: 'archipelago-harbor',
    islands: false,
    make: (rng) => {
      const bay = rng() * TAU;
      const bayWidth = 0.18 + rng() * 0.1;
      const waveFreq = 3 + Math.floor(rng() * 3);
      const phase = rng() * TAU;
      return radial(36, (a) => {
        const d = angleDelta(a, bay);
        return (
          155 *
          Math.max(
            0.35,
            1 + 0.08 * Math.sin(waveFreq * a + phase) - 0.5 * Math.exp(-(d * d) / (2 * bayWidth * bayWidth))
          )
        );
      });
    },
  },
  {
    id: 'archipelago-volcano',
    islands: false,
    make: (rng) => {
      const ring = ellipse(160, 130, 32);
      return withNotches(ring, [
        { edge: 7 + Math.floor(rng() * 3), t0: 0.28, t1: 0.72, depth: 62 + rng() * 20 },
      ]);
    },
  },
];

const QUILT: readonly ShapeFamily[] = [
  {
    id: 'quilt-star',
    islands: false,
    make: (rng) => star(180, 82 + rng() * 18, 8, rng() * TAU),
  },
  {
    id: 'quilt-cross',
    islands: false,
    make: (rng) => {
      const a = 95 + rng() * 20;
      const b = 215 + rng() * 20;
      return [
        { x: -b, y: -a },
        { x: -a, y: -a },
        { x: -a, y: -b },
        { x: a, y: -b },
        { x: a, y: -a },
        { x: b, y: -a },
        { x: b, y: a },
        { x: a, y: a },
        { x: a, y: b },
        { x: -a, y: b },
        { x: -a, y: a },
        { x: -b, y: a },
      ];
    },
  },
  {
    id: 'quilt-hexflower',
    islands: false,
    make: (rng) => {
      const phase = rng() * TAU;
      return radial(36, (a) => 155 * (0.72 + 0.28 * Math.cos(6 * a + phase)));
    },
  },
  {
    id: 'quilt-crazy',
    islands: false,
    make: (rng) => blob(rng, 150, 20, 4, 0.2),
  },
];

const BOTANICAL: readonly ShapeFamily[] = [
  {
    id: 'botanical-monstera',
    islands: false,
    make: (rng) => {
      const ring = ellipse(145, 190, 36);
      const n = ring.length;
      return withNotches(ring, [
        { edge: 2, t0: 0.25, t1: 0.65, depth: 60 + rng() * 45 },
        { edge: 5, t0: 0.3, t1: 0.7, depth: 55 + rng() * 40 },
        { edge: n - 3, t0: 0.3, t1: 0.7, depth: 55 + rng() * 40 },
        { edge: n - 6, t0: 0.25, t1: 0.65, depth: 60 + rng() * 45 },
      ]);
    },
  },
  {
    id: 'botanical-wildflower',
    islands: false,
    make: (rng) => {
      const petals = 4 + Math.floor(rng() * 3);
      const phase = rng() * TAU;
      return radial(32, (a) => 145 * (1 + 0.32 * Math.cos(petals * a + phase)));
    },
  },
  {
    id: 'botanical-herbarium',
    islands: false,
    make: (rng) => {
      const ring = ellipse(85, 205, 32);
      return withNotches(ring, [
        { edge: 16 + Math.floor(rng() * 3), t0: 0.4, t1: 0.6, depth: 26 + rng() * 14 },
        { edge: 2 + Math.floor(rng() * 3), t0: 0.4, t1: 0.6, depth: 20 + rng() * 12 },
      ]);
    },
  },
  {
    id: 'botanical-fern',
    islands: false,
    make: (rng) => {
      const ring = ellipse(75, 215, 36);
      const notches: Notch[] = [];
      for (let i = 0; i < 6; i++) {
        notches.push({
          edge: 4 + i * 2,
          t0: 0.35,
          t1: 0.65,
          depth: 16 + rng() * 12,
        });
        notches.push({
          edge: 22 + i * 2,
          t0: 0.35,
          t1: 0.65,
          depth: 16 + rng() * 12,
        });
      }
      return withNotches(ring, notches);
    },
  },
];

const FAMILIES: Record<ThemeId, readonly ShapeFamily[]> = {
  bakery: BAKERY,
  blueprints: BLUEPRINTS,
  'stained-glass': STAINED_GLASS,
  bento: BENTO,
  archipelago: ARCHIPELAGO,
  quilt: QUILT,
  botanical: BOTANICAL,
};

// ---------------------------------------------------------------------------
// Fitting & validation
// ---------------------------------------------------------------------------

/**
 * Scale a raw silhouette (or island group) uniformly so its longest side is
 * FIT_EXTENT, centre it near the board middle, and validate the result.
 * Returns null when the family drew something degenerate or self-intersecting.
 */
function fitShape(raw: Polygon | Polygon[], rng: Rng): Polygon[] | null {
  const input = isIslandGroup(raw) ? raw : [raw];
  const cleaned = input.map((poly) =>
    ensurePositiveWinding(removeCollinear(dedupeVertices(poly), 1e-7))
  );
  if (cleaned.some((poly) => poly.length < 3 || !isSimple(poly) || area(poly) < MIN_RING_AREA)) {
    return null;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of cleaned) {
    const box = boundingBox(poly);
    if (box.minX < minX) minX = box.minX;
    if (box.minY < minY) minY = box.minY;
    if (box.maxX > maxX) maxX = box.maxX;
    if (box.maxY > maxY) maxY = box.maxY;
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (width < 1 || height < 1) return null;

  const scale = FIT_EXTENT / Math.max(width, height);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const cx = BOARD_CENTER + (rng() * 2 - 1) * CENTER_JITTER;
  const cy = BOARD_CENTER + (rng() * 2 - 1) * CENTER_JITTER;

  const fitted = cleaned.map((poly) =>
    ensurePositiveWinding(
      removeCollinear(
        dedupeVertices(
          poly.map(
            (p): Vec2 => ({
              x: roundCoord(cx + (p.x - midX) * scale),
              y: roundCoord(cy + (p.y - midY) * scale),
            })
          )
        ),
        1e-7
      )
    )
  );

  for (const poly of fitted) {
    if (poly.length < 3 || !isSimple(poly) || area(poly) < MIN_RING_AREA) return null;
    for (const p of poly) {
      if (
        p.x < SHAPE_BOUNDS.min ||
        p.x > SHAPE_BOUNDS.max ||
        p.y < SHAPE_BOUNDS.min ||
        p.y > SHAPE_BOUNDS.max
      ) {
        return null;
      }
    }
  }
  return fitted;
}

/**
 * Deterministically pick and generate one silhouette for a theme.
 *
 * `variant` selects the shape family (and rotates through families on
 * subsequent attempts); the same `(themeId, rng state, variant)` always
 * produces the same shape. Island groups come back as `Polygon[]`.
 */
export function pickShape(themeId: ThemeId, rng: Rng, variant: number): Polygon | Polygon[] {
  const families = FAMILIES[themeId];
  const start = ((variant % families.length) + families.length) % families.length;
  for (let i = 0; i < families.length; i++) {
    const family = families[(start + i) % families.length]!;
    const raw = family.make(rng);
    if (family.islands !== isIslandGroup(raw)) continue;
    const fitted = fitShape(raw, rng);
    if (!fitted) continue;
    return family.islands ? fitted : fitted[0]!;
  }
  // Fixed hand-checked hexagon: never leaves the generator without a board.
  return [
    { x: 220, y: 260 },
    { x: 780, y: 220 },
    { x: 820, y: 640 },
    { x: 700, y: 800 },
    { x: 300, y: 780 },
    { x: 180, y: 500 },
  ];
}
