/**
 * Scene orchestration for a tabletop board preview.
 *
 * Keeps the React component thin and gives the game canvas one reusable
 * paint routine: paper field, grain, board, optional heatmap, optional cut
 * line. All inputs are explicit; the only ambient value is the canvas itself.
 */

import type { CutLine, RoundSpec, Vec2 } from '../../shared/types';
import type { Theme } from '../theme/themes';
import { drawHeatmap, type HeatmapData } from './heatmapRenderer';
import { seedFromString } from './prng';
import { drawBoard, drawCutLine, drawPaperGrain, type CutLineState } from './themeRenderer';
import { boardToCanvas, createBoardTransform } from './transform';

/** A cut segment in board space, with the state the ink should express. */
export type SceneCut = {
  a: Vec2;
  b: Vec2;
  state: CutLineState;
};

export type SceneOptions = {
  round: RoundSpec;
  theme: Theme;
  /** Canvas width in CSS pixels. */
  width: number;
  /** Canvas height in CSS pixels. */
  height: number;
  /** Device pixel ratio of the backing store. */
  dpr: number;
  /** Board margin in CSS pixels. Default 12. */
  inset?: number | undefined;
  /** Override the deterministic grain seed (defaults to theme + round kind). */
  grainSeed?: number | undefined;
  cut?: SceneCut | undefined;
  heatmap?: HeatmapData | undefined;
  consensus?: CutLine | undefined;
  optimal?: CutLine | undefined;
};

/**
 * Paint one complete board scene. The caller owns the canvas size; this
 * function sets the device-pixel transform, clears, and restores identity at
 * the end so it composes with other drawing code.
 */
export function drawScene(ctx: CanvasRenderingContext2D, options: SceneOptions): void {
  const { round, theme, width, height, dpr } = options;
  if (width <= 0 || height <= 0) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // Warm paper field.
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, width, height);

  const grainSeed = options.grainSeed ?? seedFromString(`${theme.id}:${round.kind}`);
  drawPaperGrain(ctx, width, height, grainSeed);

  const transform = createBoardTransform(width, height, dpr, options.inset ?? 12);
  drawBoard(ctx, round.shapes, round.items, theme, transform);

  if (options.heatmap && options.heatmap.bins.length > 0) {
    drawHeatmap(ctx, {
      ...options.heatmap,
      transform,
      consensus: options.consensus,
      optimal: options.optimal,
    });
  }

  if (options.cut) {
    drawCutLine(
      ctx,
      boardToCanvas(options.cut.a, transform),
      boardToCanvas(options.cut.b, transform),
      options.cut.state,
      theme
    );
  }

  // Leave the context in device-pixel space for whatever draws next.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
