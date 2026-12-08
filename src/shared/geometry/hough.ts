import type { CutLine, Vec2 } from '../types';
import type { HalfPlane } from './clipper';

export const THETA_BINS = 60;
export const RHO_BINS = 40;

/**
 * Canonical line encoding: theta in [0, PI), rho signed relative to `origin`.
 * A line is invariant under (theta, rho) -> (theta + PI, -rho).
 */
export function normalizeCut(cut: CutLine): CutLine {
  let theta = cut.theta;
  let rho = cut.rho;
  // Each PI subtracted from theta flips the sign of rho: (theta, rho) and
  // (theta + PI, -rho) describe the same geometric line.
  while (theta < 0) {
    theta += Math.PI;
    rho = -rho;
  }
  while (theta >= Math.PI) {
    theta -= Math.PI;
    rho = -rho;
  }
  return { theta, rho };
}

/** Build the canonical cut through two points, relative to origin. */
export function cutFromPoints(a: Vec2, b: Vec2, origin: Vec2): CutLine {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len;
  let ny = dx / len;
  let theta = Math.atan2(ny, nx);
  let offset = nx * a.x + ny * a.y;
  if (theta < 0 || theta >= Math.PI) {
    theta = theta < 0 ? theta + Math.PI : theta - Math.PI;
    nx = -nx;
    ny = -ny;
    offset = -offset;
  }
  const rho = offset - (origin.x * nx + origin.y * ny);
  return { theta, rho };
}

export function cutToHalfPlane(cut: CutLine, origin: Vec2): HalfPlane {
  const c = normalizeCut(cut);
  const nx = Math.cos(c.theta);
  const ny = Math.sin(c.theta);
  return { normal: { x: nx, y: ny }, offset: c.rho + origin.x * nx + origin.y * ny };
}

export function halfPlaneToCut(line: HalfPlane, origin: Vec2): CutLine {
  const len = Math.hypot(line.normal.x, line.normal.y) || 1;
  let nx = line.normal.x / len;
  let ny = line.normal.y / len;
  let theta = Math.atan2(ny, nx);
  let offset = line.offset / len;
  if (theta < 0 || theta >= Math.PI) {
    theta = theta < 0 ? theta + Math.PI : theta - Math.PI;
    nx = -nx;
    ny = -ny;
    offset = -offset;
  }
  return { theta, rho: offset - (origin.x * nx + origin.y * ny) };
}

/** Perpendicular endpoints of the cut inside a box (for rendering). */
export function cutPointsInBox(cut: CutLine, origin: Vec2, box: { minX: number; minY: number; maxX: number; maxY: number }): { a: Vec2; b: Vec2 } | null {
  const hp = cutToHalfPlane(cut, origin);
  const n = hp.normal;
  const dir = { x: -n.y, y: n.x };
  const p0 = { x: n.x * hp.offset, y: n.y * hp.offset };
  const corners: Vec2[] = [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
  ];
  const ts: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    const da = (a.x - p0.x) * n.x + (a.y - p0.y) * n.y;
    const db = (b.x - p0.x) * n.x + (b.y - p0.y) * n.y;
    if ((da > 0 && db > 0) || (da < 0 && db < 0)) continue;
    if (Math.abs(da - db) < 1e-12) {
      ts.push((a.x - p0.x) * dir.x + (a.y - p0.y) * dir.y);
      ts.push((b.x - p0.x) * dir.x + (b.y - p0.y) * dir.y);
      continue;
    }
    const t = da / (da - db);
    const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    ts.push((p.x - p0.x) * dir.x + (p.y - p0.y) * dir.y);
  }
  if (ts.length < 2) return null;
  const lo = Math.min(...ts);
  const hi = Math.max(...ts);
  return {
    a: { x: p0.x + dir.x * lo, y: p0.y + dir.y * lo },
    b: { x: p0.x + dir.x * hi, y: p0.y + dir.y * hi },
  };
}

/**
 * Distance between two cut lines, PI-periodic:
 * (theta, rho) and (theta + PI, -rho) are the same line.
 */
export function houghDistance(a: CutLine, b: CutLine, radius: number): number {
  const A = normalizeCut(a);
  const B = normalizeCut(b);
  let dTheta = A.theta - B.theta;
  let sign = 1;
  if (dTheta > Math.PI / 2) {
    dTheta -= Math.PI;
    sign = -1;
  } else if (dTheta < -Math.PI / 2) {
    dTheta += Math.PI;
    sign = -1;
  }
  const rhoB = sign * B.rho;
  const dRho = Math.abs(A.rho - rhoB) / (radius || 1);
  const thetaTerm = Math.abs(dTheta) / (Math.PI / 2);
  return 0.6 * thetaTerm + 0.4 * Math.min(1, dRho);
}

export function thetaBin(theta: number): number {
  const t = ((theta % Math.PI) + Math.PI) % Math.PI;
  return Math.min(THETA_BINS - 1, Math.floor((t / Math.PI) * THETA_BINS));
}

/** rhoNormalized in [-1, 1] -> [0, RHO_BINS-1]. */
export function rhoBin(rhoNormalized: number): number {
  const clamped = Math.max(-1, Math.min(1, rhoNormalized));
  return Math.min(RHO_BINS - 1, Math.max(0, Math.floor(((clamped + 1) / 2) * RHO_BINS)));
}

export function toHoughBin(cut: CutLine, radius: number): { t: number; r: number; key: string } {
  const c = normalizeCut(cut);
  const t = thetaBin(c.theta);
  const r = rhoBin(radius === 0 ? 0 : c.rho / radius);
  return { t, r, key: `${t}:${r}` };
}

export function binCenter(t: number, r: number, radius: number): CutLine {
  const theta = ((t + 0.5) / THETA_BINS) * Math.PI;
  const rho = (((r + 0.5) / RHO_BINS) * 2 - 1) * radius;
  return { theta, rho };
}

const DEG = 180 / Math.PI;

/** Human label for a cut orientation family (the cut line is perpendicular to the normal). */
export function angleFamily(theta: number): string {
  const t = ((theta % Math.PI) + Math.PI) % Math.PI;
  const deg = t * DEG;
  if (deg < 12 || deg > 168) return 'Vertical';
  if (Math.abs(deg - 90) < 12) return 'Horizontal';
  return deg < 90 ? 'Diagonal ↗' : 'Diagonal ↘';
}
