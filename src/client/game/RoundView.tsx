import { useEffect, useMemo, useRef, useState } from 'react';
import type { CutLine, RoundSpec, ThemeId } from '../../shared/types';
import type { ScoredRound } from '../../shared/geometry/scorer';
import { boardOrigin, boardRadius } from '../../shared/geometry/scorer';
import { cutPointsInBox } from '../../shared/geometry/hough';
import { formatPercent, roundRule, roundTitle } from '../../shared/format';
import { getTheme } from '../theme/themes';
import { isMuted, playSound, setMuted } from '../audio/synth';
import { createBoardTransform, boardToCanvas } from '../canvas/transform';
import { drawScene, type SceneCut } from '../canvas/scene';
import { useSlicer } from './useSlicer';
import { validateCut } from './sliceMath';
import { useElementSize } from './useElementSize';

/** Narrow view of the server's round response; the full DTO is assignable. */
export type CrowdReveal = {
  heatmapBins: Record<string, number>;
  clusters: { label: string; share: number }[];
  crowdConsensus: { theta: number; rho: number; splitVerdict: boolean; hasData: boolean };
  percentile: number | null;
  parCuts: CutLine[];
};

export type RoundViewProps = {
  spec: RoundSpec;
  themeId: ThemeId;
  roundIndex: number;
  result: ScoredRound | null;
  /** Server heatmap / consensus for this round, once it arrives. */
  crowd?: CrowdReveal;
  onCommit: (cuts: CutLine[]) => void;
  onNext: () => void;
};

const BOARD_BOX = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
const LOUPE_SIZE = 84;
const LOUPE_ZOOM = 2.2;

function parseHeatmapBins(record: Record<string, number>): { t: number; r: number; count: number }[] {
  const bins: { t: number; r: number; count: number }[] = [];
  for (const [key, count] of Object.entries(record)) {
    const [tRaw, rRaw] = key.split(':');
    const t = Number(tRaw);
    const r = Number(rRaw);
    if (Number.isFinite(t) && Number.isFinite(r) && count > 0) bins.push({ t, r, count });
  }
  return bins;
}

export const RoundView = ({
  spec,
  themeId,
  roundIndex,
  result,
  crowd,
  onCommit,
  onNext,
}: RoundViewProps) => {
  const theme = getTheme(themeId);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const pointerTypeRef = useRef('mouse');
  const [confirmBeforeSlice, setConfirmBeforeSlice] = useState(false);
  const [showOptimal, setShowOptimal] = useState(false);
  const [muted, setMutedState] = useState(isMuted);
  const cutCount = useRef(0);
  const size = useElementSize(wrapRef);
  const transform = useMemo(
    () => createBoardTransform(size.width, size.height, 1, 10),
    [size]
  );

  const slicer = useSlicer({
    spec,
    transform,
    confirmBeforeSlice,
    onCommit: (cuts) => {
      if (cuts.length >= spec.cutBudget) onCommit(cuts);
    },
    onRejected: (reason) => {
      if (reason === 'blocked') playSound('blocked');
    },
  });

  useEffect(() => {
    if (slicer.state.cuts.length > cutCount.current) playSound('slice');
    cutCount.current = slicer.state.cuts.length;
  }, [slicer.state.cuts.length]);

  useEffect(() => {
    if (result) playSound('reveal', { intensity: result.roundScore / 100 });
  }, [result]);

  const cutsLeft = Math.max(0, spec.cutBudget - slicer.state.cuts.length);
  const canUndo = slicer.state.cuts.length > 0 || slicer.state.pending !== null;
  const loupeOnRight = (slicer.state.currentBoard?.x ?? 500) < 500;

  useEffect(() => {
    const canvas = canvasRef.current;
    const loupe = loupeRef.current;
    if (!canvas || size.width < 2 || size.height < 2) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const transform = createBoardTransform(size.width, size.height, dpr, 10);
    const shapes = result ? result.pieces : slicer.pieces;
    const sceneRound: RoundSpec = { ...spec, shapes };

    const origin = boardOrigin(spec);
    let cut: SceneCut | undefined;
    if (slicer.state.dragging && slicer.state.startBoard && slicer.state.currentBoard) {
      const validity = validateCut(spec, slicer.state.startBoard, slicer.state.currentBoard);
      const segment = cutPointsInBox(validity.cut, origin, BOARD_BOX);
      if (segment) {
        cut = {
          a: segment.a,
          b: segment.b,
          state: validity.ok ? 'valid' : validity.blockedBy.length > 0 ? 'blocked' : 'aim',
        };
      }
    } else if (slicer.state.pending) {
      const segment = cutPointsInBox(slicer.state.pending, origin, BOARD_BOX);
      if (segment) cut = { a: segment.a, b: segment.b, state: 'valid' };
    }

    const heatmap =
      result && crowd
        ? {
            bins: parseHeatmapBins(crowd.heatmapBins),
            radius: boardRadius(spec, origin),
            origin,
          }
        : undefined;
    const consensus =
      result && crowd && crowd.crowdConsensus.hasData
        ? { theta: crowd.crowdConsensus.theta, rho: crowd.crowdConsensus.rho }
        : undefined;
    const optimal =
      result && crowd && showOptimal && crowd.parCuts[0] !== undefined
        ? crowd.parCuts[0]
        : undefined;

    drawScene(ctx, {
      round: sceneRound,
      theme,
      width: size.width,
      height: size.height,
      dpr,
      inset: 10,
      ...(cut ? { cut } : {}),
      ...(heatmap && heatmap.bins.length > 0 ? { heatmap } : {}),
      ...(consensus ? { consensus } : {}),
      ...(optimal ? { optimal } : {}),
    });

    // Precision loupe: magnified copy of the canvas around the true cut point.
    if (loupe) {
      const lctx = loupe.getContext('2d');
      const point = slicer.state.currentBoard;
      const show = Boolean(lctx && point && slicer.state.dragging && pointerTypeRef.current === 'touch');
      if (lctx && point && show) {
        loupe.width = Math.round(LOUPE_SIZE * dpr);
        loupe.height = Math.round(LOUPE_SIZE * dpr);
        const screen = boardToCanvas(point, transform);
        const srcCss = LOUPE_SIZE / LOUPE_ZOOM;
        const src = srcCss * dpr;
        const sx = Math.max(0, Math.min(canvas.width - src, screen.x * dpr - src / 2));
        const sy = Math.max(0, Math.min(canvas.height - src, screen.y * dpr - src / 2));
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.clearRect(0, 0, loupe.width, loupe.height);
        lctx.save();
        lctx.beginPath();
        lctx.arc(loupe.width / 2, loupe.height / 2, loupe.width / 2 - 2, 0, Math.PI * 2);
        lctx.clip();
        lctx.drawImage(canvas, sx, sy, src, src, 0, 0, loupe.width, loupe.height);
        lctx.restore();
        lctx.strokeStyle = theme.highlight;
        lctx.lineWidth = 1.5 * dpr;
        const cx = loupe.width / 2;
        const cy = loupe.height / 2;
        const arm = 9 * dpr;
        lctx.beginPath();
        lctx.moveTo(cx - arm, cy);
        lctx.lineTo(cx + arm, cy);
        lctx.moveTo(cx, cy - arm);
        lctx.lineTo(cx, cy + arm);
        lctx.stroke();
      } else if (lctx) {
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.clearRect(0, 0, loupe.width, loupe.height);
      }
    }
  }, [size, spec, theme, slicer.pieces, slicer.state, result, crowd, showOptimal]);

  const loupeVisible = slicer.state.dragging && pointerTypeRef.current === 'touch';

  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
      }}
    >
      <header
        className="row"
        style={{ justifyContent: 'space-between', padding: '8px 16px', minHeight: 52 }}
      >
        <div className="row" style={{ gap: 6 }} aria-label={`Round ${roundIndex + 1} of 5`}>
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              style={{
                width: 9,
                height: 9,
                borderRadius: 999,
                border: '1.5px solid var(--ink-primary)',
                background:
                  i < roundIndex
                    ? 'var(--ink-primary)'
                    : i === roundIndex
                      ? 'var(--terracotta)'
                      : 'transparent',
              }}
            />
          ))}
        </div>
        <span className="type-label">{roundTitle(spec.kind)}</span>
        <div className="row" style={{ gap: 4 }}>
          <button
            className="icon-button"
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            aria-pressed={!muted}
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setMutedState(next);
            }}
            style={{ opacity: muted ? 0.55 : 1 }}
          >
            ♪
          </button>
          <button
            className="icon-button"
            aria-label={
              confirmBeforeSlice
                ? 'Disable confirm before slicing'
                : 'Enable confirm before slicing'
            }
            aria-pressed={confirmBeforeSlice}
            onClick={() => setConfirmBeforeSlice((value) => !value)}
            style={{
              background: confirmBeforeSlice ? 'var(--sage)' : undefined,
              color: confirmBeforeSlice ? 'var(--paper-elevated)' : undefined,
            }}
          >
            ✓
          </button>
        </div>
      </header>

      <div
        className="type-label"
        style={{ textAlign: 'center', padding: '0 16px 8px', color: 'var(--ink-muted)' }}
      >
        {roundRule(spec.kind)} · {cutsLeft} cut{cutsLeft === 1 ? '' : 's'} left
      </div>

      <div
        ref={wrapRef}
        style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}
      >
        <canvas
          ref={canvasRef}
          className="slicing-canvas"
          aria-label="Slicing board"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          onPointerDown={(event) => {
            pointerTypeRef.current = event.pointerType;
            slicer.bind.onPointerDown(event);
          }}
          onPointerMove={slicer.bind.onPointerMove}
          onPointerUp={slicer.bind.onPointerUp}
          onPointerCancel={slicer.bind.onPointerCancel}
        />
        <canvas
          ref={loupeRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 10,
            ...(loupeOnRight ? { right: 10 } : { left: 10 }),
            width: LOUPE_SIZE,
            height: LOUPE_SIZE,
            borderRadius: '50%',
            border: '1.5px solid var(--ink-primary)',
            boxShadow: 'var(--shadow-print)',
            pointerEvents: 'none',
            display: loupeVisible ? 'block' : 'none',
            background: 'var(--paper-elevated)',
          }}
        />
      </div>

      <footer
        className="row"
        style={{ padding: '10px 16px', paddingBottom: 'max(10px, env(safe-area-inset-bottom, 0px))', justifyContent: 'space-between', gap: 8 }}
      >
        <button className="btn-quiet" style={{ minWidth: 96 }} onClick={slicer.undo} disabled={!canUndo}>
          ↩ Undo Cut
        </button>
        <button className="btn-quiet" style={{ minWidth: 96 }} onClick={slicer.reset} disabled={!canUndo}>
          ↺ Reset
        </button>
        {slicer.state.pending ? (
          <button className="btn-primary" style={{ flex: 1, maxWidth: 160 }} onClick={slicer.confirm}>
            SLICE!
          </button>
        ) : (
          <span className="type-mono type-muted" style={{ fontSize: 11 }}>
            {slicer.state.cuts.length}/{spec.cutBudget}
          </span>
        )}
      </footer>

      {result ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(31, 36, 33, 0.38)',
            display: 'flex',
            alignItems: 'flex-end',
          }}
        >
          <div
            className="ink-frame"
            style={{
              width: '100%',
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              borderRadius: 'var(--radius-md) var(--radius-md) 0 0',
              background: 'var(--paper-elevated)',
            }}
          >
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span className="type-label">Round {roundIndex + 1} score</span>
              <span className="type-mono" style={{ fontSize: 28, fontWeight: 700 }}>
                {formatPercent(result.roundScore)}
              </span>
            </div>
            <div className="row" style={{ gap: 18, flexWrap: 'wrap' }}>
              <span className="type-mono">Area {formatPercent(result.areaScore)}</span>
              <span className="type-mono">Rules {formatPercent(result.constraintScore)}</span>
              {result.pieceCountPenalty > 0 ? (
                <span className="type-mono" style={{ color: 'var(--terracotta)' }}>
                  −{result.pieceCountPenalty} pieces
                </span>
              ) : null}
            </div>
            {crowd ? (
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {crowd.clusters.slice(0, 2).map((cluster, i) => (
                  <span key={`${cluster.label}-${i}`} className="chip" style={{ fontSize: 10 }}>
                    {Math.round(cluster.share * 100)}% {cluster.label}
                  </span>
                ))}
                {crowd.percentile !== null ? (
                  <span className="chip" style={{ fontSize: 10 }}>
                    Top {Math.max(1, Math.round(100 - crowd.percentile))}%
                  </span>
                ) : null}
                {crowd.crowdConsensus.splitVerdict ? (
                  <span className="chip chip--accent" style={{ fontSize: 10 }}>
                    Split verdict
                  </span>
                ) : null}
                {crowd.parCuts.length > 0 ? (
                  <button
                    className="chip"
                    style={{ cursor: 'pointer' }}
                    aria-pressed={showOptimal}
                    onClick={() => setShowOptimal((value) => !value)}
                  >
                    Optimal {showOptimal ? '●' : '○'}
                  </button>
                ) : null}
              </div>
            ) : null}
            {result.notes.length > 0 ? (
              <div className="type-muted" style={{ fontSize: 13 }}>
                {result.notes.join(' · ')}
              </div>
            ) : null}
            <button className="btn-primary" onClick={onNext}>
              {roundIndex >= 4 ? 'See Daily Verdict →' : `Next Round (${roundIndex + 2}/5) →`}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
