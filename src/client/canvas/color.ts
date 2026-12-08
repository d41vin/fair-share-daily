/**
 * Tiny color helpers shared by the canvas renderers.
 *
 * Colors in the theme system are opaque hex inks; print layers are built by
 * compositing them at different alphas, so every renderer needs a reliable
 * hex -> rgba conversion.
 */

/** Convert `#rgb` or `#rrggbb` (also accepts `#rrggbbaa`) to an rgba string. */
export function withAlpha(hex: string, alpha: number): string {
  const raw = hex.trim().replace('#', '');
  const expanded =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw;
  const r = parseInt(expanded.slice(0, 2), 16);
  const g = parseInt(expanded.slice(2, 4), 16);
  const b = parseInt(expanded.slice(4, 6), 16);
  const a = Math.max(0, Math.min(1, alpha));
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(31, 36, 33, ${a})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** Mix two hex inks: `amount` 0 returns `a`, 1 returns `b`. */
export function mixInk(a: string, b: string, amount: number): string {
  const t = Math.max(0, Math.min(1, amount));
  const pa = parseHex(a);
  const pb = parseHex(b);
  const channel = (x: number, y: number): number => Math.round(x + (y - x) * t);
  const hex = (value: number): string => value.toString(16).padStart(2, '0');
  return `#${hex(channel(pa.r, pb.r))}${hex(channel(pa.g, pb.g))}${hex(channel(pa.b, pb.b))}`;
}

type Rgb = { r: number; g: number; b: number };

function parseHex(hex: string): Rgb {
  const raw = hex.trim().replace('#', '');
  const expanded =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw;
  const r = parseInt(expanded.slice(0, 2), 16);
  const g = parseInt(expanded.slice(2, 4), 16);
  const b = parseInt(expanded.slice(4, 6), 16);
  return {
    r: Number.isFinite(r) ? r : 31,
    g: Number.isFinite(g) ? g : 36,
    b: Number.isFinite(b) ? b : 33,
  };
}
