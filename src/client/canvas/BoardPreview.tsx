/**
 * `<BoardPreview>`: a theme-rendered tabletop for any RoundSpec.
 *
 * Pure client component, no Devvit APIs. The canvas backing store is sized
 * for the device pixel ratio while the CSS box stays at the requested size,
 * so previews are crisp on retina displays and identical on plain ones.
 */

import { useEffect, useRef } from 'react';
import type { CutLine, RoundSpec, ThemeId } from '../../shared/types';
import { getTheme } from '../theme/themes';
import type { HeatmapData } from './heatmapRenderer';
import { drawScene, type SceneCut } from './scene';

export type BoardPreviewProps = {
  round: RoundSpec;
  themeId: ThemeId;
  /** CSS pixel width. */
  width: number;
  /** CSS pixel height. Defaults to a square. */
  height?: number | undefined;
  /** Board margin in CSS pixels. */
  inset?: number | undefined;
  cut?: SceneCut | undefined;
  heatmap?: HeatmapData | undefined;
  consensus?: CutLine | undefined;
  optimal?: CutLine | undefined;
  grainSeed?: number | undefined;
  className?: string | undefined;
  /** Accessible description; defaults to the theme name. */
  label?: string | undefined;
};

export const BoardPreview = ({
  round,
  themeId,
  width,
  height = width,
  inset,
  cut,
  heatmap,
  consensus,
  optimal,
  grainSeed,
  className,
  label,
}: BoardPreviewProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawScene(ctx, {
      round,
      theme: getTheme(themeId),
      width,
      height,
      dpr,
      inset,
      cut,
      heatmap,
      consensus,
      optimal,
      grainSeed,
    });
  }, [round, themeId, width, height, inset, cut, heatmap, consensus, optimal, grainSeed]);

  const accessibleLabel = label ?? `${getTheme(themeId).name} tabletop preview`;

  return (
    <canvas
      ref={canvasRef}
      className={className}
      role="img"
      aria-label={accessibleLabel}
      style={{ width, height, display: 'block' }}
    />
  );
};
