/**
 * Deterministic Canvas2D tabletop renderer.
 *
 * Everything here is a pure function of its arguments: no module state, no
 * `Math.random()`, no fonts or external images. The look is warm editorial
 * risograph: flat spot inks, hard print shadows, slightly misregistered
 * plates, paper grain, and hand-drawn item glyphs.
 *
 * Coordinates: `drawBoard` receives board-space geometry plus a transform;
 * `drawCutLine` and `drawParticles` are lower-level primitives that receive
 * canvas-space (CSS pixel) coordinates from the caller.
 */

import type { BoardItem, Polygon, Vec2 } from '../../shared/types';
import { ITEM_KINDS, type GlyphStyle, type ItemPalette, type ParticleStyle, type Theme } from '../theme/themes';
import { withAlpha } from './color';
import { createRng, seedFromString, type Rng } from './prng';
import { boardToCanvas, type BoardTransform } from './transform';

export type CutLineState = 'aim' | 'valid' | 'blocked';

/** Parameters for a deterministic post-cut particle puff. */
export type ParticleBurst = {
  /** Burst origin in canvas space. */
  x: number;
  y: number;
  /** Number of particles. */
  count: number;
  /** Deterministic seed; the same seed draws the same burst. */
  seed: number;
  /** Animation progress, 0 (start) to 1 (gone). */
  progress: number;
  /** Max travel distance in CSS px. Default 46. */
  distance?: number;
  /** Fan direction in radians. Default 0. */
  direction?: number;
  /** Fan width in radians. Default 2*PI (full burst). */
  arc?: number;
};

const TAU = Math.PI * 2;
const GRAIN_INK = '#1F2421';
const PAPER_WHITE = '#FFFDF8';

// ---------------------------------------------------------------------------
// Paper grain
// ---------------------------------------------------------------------------

/**
 * Sprinkle a subtle (~3%) paper grain over the canvas. Deterministic for a
 * given seed; the density scales with the painted area but is capped so large
 * boards stay cheap to redraw.
 */
export function drawPaperGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number
): void {
  if (w <= 0 || h <= 0) return;
  const rng = createRng(seed);
  const area = w * h;

  ctx.save();

  // Fine stipple: tiny ink specks, like pulp showing through the sheet.
  const stippleCount = Math.min(1800, Math.max(140, Math.round(area / 1200)));
  for (let i = 0; i < stippleCount; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const size = rng.range(0.4, 1.3);
    ctx.fillStyle = withAlpha(GRAIN_INK, rng.range(0.012, 0.04));
    ctx.fillRect(x, y, size, size);
  }

  // Fibers: short hairs left by the paper mill.
  const fiberCount = Math.min(48, Math.max(8, Math.round(area / 26000)));
  ctx.lineWidth = 0.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < fiberCount; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const length = rng.range(2, 9);
    const angle = rng.range(0, TAU);
    ctx.strokeStyle = withAlpha(GRAIN_INK, rng.range(0.012, 0.03));
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }

  // Occasional fleck: a speck of bark in the pulp.
  const fleckCount = Math.min(9, Math.max(1, Math.round(area / 90000)));
  for (let i = 0; i < fleckCount; i++) {
    ctx.fillStyle = withAlpha(GRAIN_INK, rng.range(0.03, 0.06));
    ctx.fillRect(rng.range(0, w), rng.range(0, h), rng.range(1, 2.2), rng.range(0.6, 1.2));
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

/**
 * Paint every silhouette with its theme texture, ink outline and print
 * shadow, then illustrate the items on top. Shapes are drawn exactly where
 * the geometry says they are; the hand-made feel comes from the ink layers,
 * never from jittering the playable boundary.
 */
export function drawBoard(
  ctx: CanvasRenderingContext2D,
  shapes: readonly Polygon[],
  items: readonly BoardItem[],
  theme: Theme,
  transform: BoardTransform
): void {
  if (transform.scale <= 0) return;

  ctx.save();
  shapes.forEach((shape, index) => {
    if (shape.length < 3) return;
    const bounds = polygonBounds(shape, transform);

    // Hard print shadow: a second impression of the plate, offset down-right.
    ctx.save();
    ctx.translate(3.5, 4.5);
    tracePolygon(ctx, shape, transform);
    ctx.fillStyle = withAlpha(theme.ink, 0.12);
    ctx.fill();
    ctx.restore();

    // Misregistered accent plate peeking out of the ink outline.
    ctx.save();
    ctx.translate(-2, 2.5);
    tracePolygon(ctx, shape, transform);
    ctx.strokeStyle = withAlpha(accentAt(theme, 1), 0.4);
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // Base stock.
    tracePolygon(ctx, shape, transform);
    ctx.fillStyle = theme.board;
    ctx.fill();

    // Texture, clipped to the silhouette.
    ctx.save();
    tracePolygon(ctx, shape, transform);
    ctx.clip();
    drawFillPattern(ctx, theme, shape, transform, bounds, index);
    ctx.restore();

    // Crisp ink outline last so nothing bleeds over it.
    tracePolygon(ctx, shape, transform);
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  });

  drawItems(ctx, items, theme, transform);
  ctx.restore();
}

function tracePolygon(
  ctx: CanvasRenderingContext2D,
  poly: Polygon,
  transform: BoardTransform
): void {
  if (poly.length === 0) return;
  ctx.beginPath();
  const first = boardToCanvas(poly[0]!, transform);
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < poly.length; i++) {
    const point = boardToCanvas(poly[i]!, transform);
    ctx.lineTo(point.x, point.y);
  }
  ctx.closePath();
}

type CanvasBounds = { x: number; y: number; w: number; h: number };

function polygonBounds(poly: Polygon, transform: BoardTransform): CanvasBounds {
  if (poly.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of poly) {
    const p = boardToCanvas(point, transform);
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function accentAt(theme: Theme, index: number): string {
  const count = theme.accents.length;
  if (count === 0) return theme.ink;
  return theme.accents[((index % count) + count) % count] ?? theme.ink;
}

// ---------------------------------------------------------------------------
// Board textures
// ---------------------------------------------------------------------------

function drawFillPattern(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  poly: Polygon,
  transform: BoardTransform,
  bounds: CanvasBounds,
  index: number
): void {
  const rng = createRng(seedFromString(`${theme.id}:fill:${index}`));
  switch (theme.fill) {
    case 'stipple':
      drawStipple(ctx, theme, rng, bounds);
      break;
    case 'hatch':
      drawHatch(ctx, theme, bounds, 7, 0.11, 1);
      break;
    case 'panes':
      drawPanes(ctx, theme, rng, bounds);
      break;
    case 'wash':
      drawWash(ctx, theme, rng, bounds);
      break;
    case 'contour':
      drawContour(ctx, theme, poly, transform);
      break;
    case 'weave':
      drawWeave(ctx, theme, bounds);
      break;
    case 'crosshatch':
      drawHatch(ctx, theme, bounds, 9, 0.08, 1);
      drawHatch(ctx, theme, bounds, 9, 0.08, -1);
      break;
  }
}

function drawStipple(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  rng: Rng,
  bounds: CanvasBounds
): void {
  const area = Math.max(1, bounds.w * bounds.h);
  const step = Math.min(16, Math.max(6, Math.sqrt(area / 1500)));
  ctx.fillStyle = withAlpha(theme.inkMuted, 0.11);
  for (let y = bounds.y; y < bounds.y + bounds.h; y += step) {
    for (let x = bounds.x; x < bounds.x + bounds.w; x += step) {
      if (rng.next() > 0.62) continue;
      const px = x + rng.range(-step * 0.4, step * 0.4);
      const py = y + rng.range(-step * 0.4, step * 0.4);
      const radius = rng.range(0.4, 1.1);
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, TAU);
      ctx.fill();
    }
  }
}

function drawHatch(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  bounds: CanvasBounds,
  spacing: number,
  alpha: number,
  direction: 1 | -1
): void {
  ctx.strokeStyle = withAlpha(theme.inkMuted, alpha);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let x = bounds.x - bounds.h; x < bounds.x + bounds.w; x += spacing) {
    ctx.moveTo(x, bounds.y);
    ctx.lineTo(x + bounds.h * direction, bounds.y + bounds.h);
  }
  ctx.stroke();
}

function drawWeave(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  bounds: CanvasBounds
): void {
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = withAlpha(theme.inkMuted, 0.09);
  ctx.beginPath();
  for (let y = bounds.y; y <= bounds.y + bounds.h; y += 6) {
    ctx.moveTo(bounds.x, y);
    ctx.lineTo(bounds.x + bounds.w, y);
  }
  for (let x = bounds.x; x <= bounds.x + bounds.w; x += 6) {
    ctx.moveTo(x, bounds.y);
    ctx.lineTo(x, bounds.y + bounds.h);
  }
  ctx.stroke();

  // Every fourth warp thread is heavier, like a hand loom.
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = withAlpha(theme.inkMuted, 0.13);
  ctx.beginPath();
  for (let x = bounds.x; x <= bounds.x + bounds.w; x += 24) {
    ctx.moveTo(x, bounds.y);
    ctx.lineTo(x, bounds.y + bounds.h);
  }
  ctx.stroke();
}

function drawPanes(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  rng: Rng,
  bounds: CanvasBounds
): void {
  const cell = 30;
  for (let row = 0; row * cell < bounds.h; row++) {
    for (let col = 0; col * cell < bounds.w; col++) {
      const x = bounds.x + col * cell;
      const y = bounds.y + row * cell;
      const j = (): number => rng.range(-3.5, 3.5);
      ctx.beginPath();
      ctx.moveTo(x + j(), y + j());
      ctx.lineTo(x + cell + j(), y + j());
      ctx.lineTo(x + cell + j(), y + cell + j());
      ctx.lineTo(x + j(), y + cell + j());
      ctx.closePath();
      ctx.fillStyle = withAlpha(accentAt(theme, row + col), 0.1);
      ctx.fill();
      ctx.strokeStyle = withAlpha(theme.ink, 0.32);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
}

function drawWash(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  rng: Rng,
  bounds: CanvasBounds
): void {
  const span = Math.max(bounds.w, bounds.h);
  for (let i = 0; i < 5; i++) {
    const cx = bounds.x + rng.range(0.1, 0.9) * bounds.w;
    const cy = bounds.y + rng.range(0.1, 0.9) * bounds.h;
    const radius = rng.range(0.12, 0.3) * span;
    const color = accentAt(theme, i);
    for (let ring = 0; ring < 4; ring++) {
      ctx.fillStyle = withAlpha(color, 0.025);
      ctx.beginPath();
      ctx.arc(cx, cy, radius * (1 - ring * 0.18), 0, TAU);
      ctx.fill();
    }
  }
}

function drawContour(
  ctx: CanvasRenderingContext2D,
  theme: Theme,
  poly: Polygon,
  transform: BoardTransform
): void {
  const center = boardToCanvas(vertexAverage(poly), transform);
  ctx.strokeStyle = withAlpha(theme.inkMuted, 0.14);
  ctx.lineWidth = 0.7;
  for (let ring = 1; ring <= 7; ring++) {
    const factor = 1 - ring * 0.115;
    if (factor <= 0.25) break;
    ctx.beginPath();
    poly.forEach((point, index) => {
      const p = boardToCanvas(point, transform);
      const x = center.x + (p.x - center.x) * factor;
      const y = center.y + (p.y - center.y) * factor;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }
}

function vertexAverage(poly: Polygon): Vec2 {
  if (poly.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const point of poly) {
    x += point.x;
    y += point.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

function itemRank(kind: BoardItem['kind']): number {
  const index = ITEM_KINDS.indexOf(kind);
  return index < 0 ? ITEM_KINDS.length : index;
}

function drawItems(
  ctx: CanvasRenderingContext2D,
  items: readonly BoardItem[],
  theme: Theme,
  transform: BoardTransform
): void {
  const sorted = [...items].sort((a, b) => {
    const byKind = itemRank(a.kind) - itemRank(b.kind);
    return byKind !== 0 ? byKind : a.id.localeCompare(b.id);
  });

  for (const item of sorted) {
    const center = boardToCanvas(item.at, transform);
    const radius = Math.max(4.5, item.radius * transform.scale);
    drawItemShadow(ctx, center, radius, theme);
    switch (item.kind) {
      case 'topping':
        drawTopping(ctx, center, radius, item, theme);
        break;
      case 'pillar':
        drawPillar(ctx, center, radius, theme);
        break;
      case 'treasure':
        drawTreasure(ctx, center, radius, theme);
        break;
      case 'garnish':
        drawGarnish(ctx, center, radius, theme);
        break;
      case 'fragile':
        drawFragile(ctx, center, radius, theme);
        break;
    }
  }
}

function drawItemShadow(
  ctx: CanvasRenderingContext2D,
  center: Vec2,
  radius: number,
  theme: Theme
): void {
  ctx.fillStyle = withAlpha(theme.ink, 0.12);
  ctx.beginPath();
  ctx.ellipse(center.x + 1.8, center.y + radius * 0.65, radius * 0.85, radius * 0.4, 0, 0, TAU);
  ctx.fill();
}

function drawTopping(
  ctx: CanvasRenderingContext2D,
  center: Vec2,
  radius: number,
  item: BoardItem,
  theme: Theme
): void {
  const palette = theme.items.topping;

  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, TAU);
  ctx.fillStyle = palette.fill;
  ctx.fill();
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Ink shine crescent.
  ctx.beginPath();
  ctx.arc(center.x - radius * 0.28, center.y - radius * 0.3, radius * 0.26, 0, TAU);
  ctx.fillStyle = withAlpha(theme.paper, 0.7);
  ctx.fill();

  // Leaf.
  ctx.save();
  ctx.translate(center.x + radius * 0.55, center.y - radius * 0.78);
  ctx.rotate(-0.6);
  ctx.beginPath();
  ctx.ellipse(0, 0, Math.max(1.5, radius * 0.42), Math.max(0.8, radius * 0.18), 0, 0, TAU);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // Seeded speckles.
  const rng = createRng(seedFromString(`topping:${item.id}`));
  ctx.fillStyle = withAlpha(theme.ink, 0.55);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(
      center.x + rng.range(-radius * 0.35, radius * 0.35),
      center.y + rng.range(-radius * 0.35, radius * 0.35),
      Math.max(0.4, radius * 0.09),
      0,
      TAU
    );
    ctx.fill();
  }

  drawMotif(ctx, theme.glyph, center, radius, palette, theme);
}

function drawPillar(
  ctx: CanvasRenderingContext2D,
  center: Vec2,
  radius: number,
  theme: Theme
): void {
  const palette = theme.items.pillar;
  const w = radius * 1.6;
  const h = radius * 1.9;
  const x = center.x - w / 2;
  const y = center.y - h / 2;
  const corner = Math.min(4, radius * 0.35);

  roundedRectPath(ctx, x, y, w, h, corner);
  ctx.fillStyle = palette.fill;
  ctx.fill();
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Chisel hatching inside the block.
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, corner);
  ctx.clip();
  ctx.strokeStyle = withAlpha(theme.ink, 0.28);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let d = -h; d < w + h; d += 5) {
    ctx.moveTo(x + d, y);
    ctx.lineTo(x + d + h, y + h);
  }
  ctx.stroke();
  ctx.restore();

  // Plinth.
  ctx.fillStyle = palette.accent;
  ctx.fillRect(center.x - w * 0.6, y + h - radius * 0.22, w * 1.2, radius * 0.22);
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 1.1;
  ctx.strokeRect(center.x - w * 0.6, y + h - radius * 0.22, w * 1.2, radius * 0.22);

  // Cap highlight.
  ctx.fillStyle = withAlpha(theme.paper, 0.6);
  ctx.fillRect(center.x - w * 0.35, y + radius * 0.16, w * 0.7, radius * 0.16);
}

function drawTreasure(
  ctx: CanvasRenderingContext2D,
  center: Vec2,
  radius: number,
  theme: Theme
): void {
  const palette = theme.items.treasure;
  const w = radius * 1.5;
  const baseY = center.y + radius * 0.5;

  ctx.beginPath();
  ctx.moveTo(center.x - w / 2, baseY);
  ctx.lineTo(center.x - w / 2, center.y - radius * 0.05);
  ctx.lineTo(center.x - w * 0.33, center.y - radius * 0.55);
  ctx.lineTo(center.x - w * 0.16, center.y - radius * 0.12);
  ctx.lineTo(center.x, center.y - radius * 0.62);
  ctx.lineTo(center.x + w * 0.16, center.y - radius * 0.12);
  ctx.lineTo(center.x + w * 0.33, center.y - radius * 0.55);
  ctx.lineTo(center.x + w / 2, center.y - radius * 0.05);
  ctx.lineTo(center.x + w / 2, baseY);
  ctx.closePath();
  ctx.fillStyle = palette.fill;
  ctx.fill();
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 1.3;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Crown band.
  ctx.fillStyle = palette.accent;
  ctx.fillRect(center.x - w / 2, baseY - radius * 0.18, w, radius * 0.18);

  // Jewels.
  const jewels: Vec2[] = [
    { x: center.x - w * 0.33, y: center.y - radius * 0.42 },
    { x: center.x, y: center.y - radius * 0.48 },
    { x: center.x + w * 0.33, y: center.y - radius * 0.42 },
  ];
  for (const jewel of jewels) {
    ctx.beginPath();
    ctx.arc(jewel.x, jewel.y, Math.max(0.7, radius * 0.11), 0, TAU);
    ctx.fillStyle = theme.highlight;
    ctx.fill();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // Sparkle.
  ctx.strokeStyle = withAlpha(theme.highlight, 0.9);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(center.x + w * 0.1, center.y - radius * 0.95);
  ctx.lineTo(center.x + w * 0.1, center.y - radius * 0.62);
  ctx.moveTo(center.x - radius * 0.18, center.y - radius * 0.79);
  ctx.lineTo(center.x + radius * 0.38, center.y - radius * 0.79);
  ctx.stroke();
}

function drawGarnish(
  ctx: CanvasRenderingContext2D,
  center: Vec2,
  radius: number,
  theme: Theme
): void {
  const palette = theme.items.garnish;

  // Stem.
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(center.x, center.y + radius);
  ctx.quadraticCurveTo(center.x + radius * 0.35, center.y, center.x, center.y - radius);
  ctx.stroke();

  // Alternating leaves.
  const offsets = [-0.62, 0, 0.62];
  offsets.forEach((offset, index) => {
    const side = index % 2 === 0 ? 1 : -1;
    ctx.save();
    ctx.translate(center.x, center.y + offset * radius);
    ctx.rotate(side * 0.9 + offset);
    ctx.beginPath();
    ctx.ellipse(side * radius * 0.35, 0, radius * 0.4, radius * 0.17, 0, 0, TAU);
    ctx.fillStyle = palette.fill;
    ctx.fill();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  });
}

function drawFragile(
  ctx: CanvasRenderingContext2D,
  center: Vec2,
  radius: number,
  theme: Theme
): void {
  const palette = theme.items.fragile;

  // Dashed "handle with care" halo.
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = withAlpha(theme.ink, 0.55);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius * 1.25, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Centerpiece.
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, TAU);
  ctx.fillStyle = palette.fill;
  ctx.fill();
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Hairline crack.
  ctx.beginPath();
  ctx.moveTo(center.x - radius * 0.5, center.y - radius * 0.2);
  ctx.lineTo(center.x - radius * 0.1, center.y);
  ctx.lineTo(center.x - radius * 0.25, center.y + radius * 0.3);
  ctx.lineTo(center.x + radius * 0.4, center.y + radius * 0.1);
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 1.1;
  ctx.stroke();
}

/**
 * Small theme-specific mark stamped onto toppings so each day reads
 * differently even when the silhouettes are similar.
 */
function drawMotif(
  ctx: CanvasRenderingContext2D,
  style: GlyphStyle,
  center: Vec2,
  radius: number,
  palette: ItemPalette,
  theme: Theme
): void {
  const r = radius * 0.55;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.strokeStyle = withAlpha(theme.ink, 0.5);
  ctx.fillStyle = palette.accent;
  ctx.lineWidth = 0.8;

  switch (style) {
    case 'crumb':
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, r * 0.5);
      ctx.lineTo(r * 0.3, -r * 0.5);
      ctx.stroke();
      break;
    case 'draft':
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r);
      ctx.stroke();
      break;
    case 'facet':
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fill();
      break;
    case 'maki':
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.75, 0.2, Math.PI - 0.2);
      ctx.stroke();
      break;
    case 'soundings':
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.7, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      break;
    case 'stitch':
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.6);
      ctx.lineTo(r * 0.6, r * 0.6);
      ctx.moveTo(r * 0.6, -r * 0.6);
      ctx.lineTo(-r * 0.6, r * 0.6);
      ctx.stroke();
      break;
    case 'press':
      ctx.beginPath();
      ctx.moveTo(0, r);
      ctx.quadraticCurveTo(r * 0.6, 0, 0, -r);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Cut line
// ---------------------------------------------------------------------------

/**
 * Draw the active cut segment. `a` and `b` are canvas-space points supplied
 * by the caller; the renderer only owns ink treatment, never geometry.
 */
export function drawCutLine(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  state: CutLineState,
  theme: Theme
): void {
  const color =
    state === 'valid' ? theme.cut.valid : state === 'blocked' ? theme.cut.blocked : theme.cut.aim;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Paper halo keeps the line legible over hatching and glyphs.
  ctx.strokeStyle = withAlpha(theme.paper, 0.9);
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // Main stroke.
  ctx.strokeStyle = color;
  ctx.lineWidth = state === 'valid' ? 2.6 : 2.1;
  if (state === 'aim') ctx.setLineDash([7, 6]);
  if (state === 'blocked') ctx.setLineDash([10, 5]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Endpoint handles.
  const handle = state === 'valid' ? theme.highlight : color;
  for (const point of [a, b]) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4, 0, TAU);
    ctx.fillStyle = state === 'aim' ? theme.paper : handle;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

  if (state === 'valid') {
    // Brass diamond marks the committed sweet spot.
    ctx.fillStyle = theme.highlight;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(mid.x, mid.y - 4);
    ctx.lineTo(mid.x + 4, mid.y);
    ctx.lineTo(mid.x, mid.y + 4);
    ctx.lineTo(mid.x - 4, mid.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  if (state === 'blocked') {
    // Warning seal: paper disc, terracotta ring, hand-drawn cross.
    ctx.beginPath();
    ctx.arc(mid.x, mid.y, 8, 0, TAU);
    ctx.fillStyle = theme.paper;
    ctx.fill();
    ctx.strokeStyle = theme.cut.blocked;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mid.x - 3, mid.y - 3);
    ctx.lineTo(mid.x + 3, mid.y + 3);
    ctx.moveTo(mid.x + 3, mid.y - 3);
    ctx.lineTo(mid.x - 3, mid.y + 3);
    ctx.stroke();
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Particles
// ---------------------------------------------------------------------------

/**
 * Draw a deterministic particle puff. Motion, size, alpha and color are all
 * derived from `burst.seed`, so replaying the same burst draws the same
 * confetti at any progress value.
 */
export function drawParticles(
  ctx: CanvasRenderingContext2D,
  burst: ParticleBurst,
  theme: Theme
): void {
  if (burst.count <= 0) return;
  const rng = createRng(burst.seed);
  const progress = Math.max(0, Math.min(1, burst.progress));
  const distance = burst.distance ?? 46;
  const arc = burst.arc ?? TAU;
  const direction = burst.direction ?? 0;
  const eased = 1 - Math.pow(1 - progress, 3);
  const fade = 1 - progress;

  ctx.save();
  for (let i = 0; i < burst.count; i++) {
    const angle = direction + rng.range(-arc / 2, arc / 2);
    const speed = rng.range(0.35, 1);
    const jitter = rng.range(-8, 8);
    const travel = distance * speed * eased;
    const drift = jitter * progress * progress;
    const x = burst.x + Math.cos(angle) * travel - Math.sin(angle) * drift;
    const y =
      burst.y + Math.sin(angle) * travel + Math.cos(angle) * drift + progress * progress * 8;
    const alpha = fade * rng.range(0.45, 0.95);
    const size = rng.range(1.2, 3.2) * (1 - progress * 0.4);
    drawParticleGlyph(ctx, theme.particle, x, y, size, alpha, accentAt(theme, i), theme);
  }
  ctx.restore();
}

function drawParticleGlyph(
  ctx: CanvasRenderingContext2D,
  style: ParticleStyle,
  x: number,
  y: number,
  size: number,
  alpha: number,
  color: string,
  theme: Theme
): void {
  ctx.globalAlpha = alpha;
  switch (style) {
    case 'flour':
      ctx.fillStyle = PAPER_WHITE;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, TAU);
      ctx.fill();
      break;
    case 'graphite':
      ctx.fillStyle = theme.ink;
      ctx.fillRect(x - size / 2, y - size / 2, size, size * 0.55);
      break;
    case 'glass': {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((x + y) * 0.05);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.8, size * 0.7);
      ctx.lineTo(-size * 0.8, size * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'sesame':
      ctx.fillStyle = theme.paper;
      ctx.beginPath();
      ctx.ellipse(x, y, size, size * 0.5, x * 0.02, 0, TAU);
      ctx.fill();
      break;
    case 'foam':
      ctx.strokeStyle = PAPER_WHITE;
      ctx.lineWidth = Math.max(0.6, size * 0.4);
      ctx.beginPath();
      ctx.arc(x, y, size, 0, TAU);
      ctx.stroke();
      break;
    case 'thread':
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.6, size * 0.35);
      ctx.beginPath();
      ctx.moveTo(x - size, y);
      ctx.quadraticCurveTo(x, y - size, x + size, y);
      ctx.stroke();
      break;
    case 'pollen':
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, size * 0.6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.5;
      for (let i = 0; i < 3; i++) {
        const angle = (i / 3) * TAU;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size);
        ctx.stroke();
      }
      break;
  }
  ctx.globalAlpha = 1;
}
