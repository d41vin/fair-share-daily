import { useEffect, useMemo, useRef, useState } from 'react';
import type { CutLine, RoundSpec, ThemeId } from '../../shared/types';
import type { ScoredRound } from '../../shared/geometry/scorer';
import { boardOrigin } from '../../shared/geometry/scorer';
import { cutPointsInBox } from '../../shared/geometry/hough';
import { formatPercent, roundRule, roundTitle } from '../../shared/format';
import { getTheme } from '../theme/themes';
import { createBoardTransform, boardToCanvas } from '../canvas/transform';
import { drawScene, type SceneCut } from '../canvas/scene';
import { useSlicer } from './useSlicer';
import { validateCut } from './sliceMath';
import { useElementSize } from './useElementSize';

export type RoundViewProps = {
  spec: RoundSpec;
  themeId: ThemeId;
  roundIndex: number;
  result: ScoredRound | null;
  onCommit: (cuts: CutLine[]) => void;
  onNext: () => void;
};

const BOARD_BOX = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
const LOUPE_SIZE = 84;
const LOUPE_ZOOM = 2.2;

export const RoundView = ({
  spec,
  themeId,
  roundIndex,
  result,
  onCommit,
  onNext,
}: RoundViewProps) => {
  const theme = getTheme(themeId);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const pointerTypeRef = useRef('mouse');
  const [confirmBeforeSlice, setConfirmBeforeSlice] = useState(false);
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
  });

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

    drawScene(ctx, {
      round: sceneRound,
      theme,
      width: size.width,
      height: size.height,
      dpr,
      inset: 10,
      ...(cut ? { cut } : {}),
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
  }, [size, spec, theme, slicer.pieces, slicer.state, result]);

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
        <button
          className="icon-button"
          aria-label={confirmBeforeSlice ? 'Disable confirm before slicing' : 'Enable confirm before slicing'}
          aria-pressed={confirmBeforeSlice}
          onClick={() => setConfirmBeforeSlice((value) => !value)}
          style={{ background: confirmBeforeSlice ? 'var(--sage)' : undefined, color: confirmBeforeSlice ? 'var(--paper-elevated)' : undefined }}
        >
          ✓
        </button>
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
