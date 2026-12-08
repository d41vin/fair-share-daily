import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CutLine, RoundSpec, Vec2 } from '../../shared/types';
import { applyCuts } from '../../shared/geometry/clipper';
import { cutToHalfPlane } from '../../shared/geometry/hough';
import { boardOrigin } from '../../shared/geometry/scorer';
import {
  applyThumbOffset,
  MIN_STROKE_PX,
  screenToBoard,
  strokeLengthPx,
  validateCut,
  type BoardTransform,
} from './sliceMath';
import {
  initialSlicerState,
  slicerReducer,
  type SlicerEvent,
  type SlicerState,
} from './sliceReducer';

export type UseSlicerOptions = {
  spec: RoundSpec;
  transform: BoardTransform;
  confirmBeforeSlice?: boolean;
  onCommit?: (cuts: CutLine[]) => void;
  /** Fired when a released stroke is discarded, for tactile/audio feedback. */
  onRejected?: (reason: 'short' | 'blocked' | 'outside') => void;
};

export type SlicerBindings = {
  onPointerDown: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLCanvasElement>) => void;
};

export type UseSlicerResult = {
  state: SlicerState;
  /** Board pieces after the committed cuts. */
  pieces: RoundSpec['shapes'];
  bind: SlicerBindings;
  undo: () => void;
  reset: () => void;
  confirm: () => void;
};

/**
 * Pointer-driven slicing interaction: pointer capture, thumb-offset sightline,
 * short-stroke and obstacle guards, multi-cut undo, optional confirm mode.
 */
export function useSlicer({
  spec,
  transform,
  confirmBeforeSlice = false,
  onCommit,
  onRejected,
}: UseSlicerOptions): UseSlicerResult {
  const config = useMemo(
    () => ({
      cutBudget: spec.cutBudget,
      confirmBeforeSlice,
      minStrokePx: MIN_STROKE_PX,
    }),
    [spec.cutBudget, confirmBeforeSlice]
  );
  const configRef = useRef(config);
  configRef.current = config;

  const [state, dispatch] = useReducer(
    (s: SlicerState, e: SlicerEvent) => slicerReducer(s, e, configRef.current),
    initialSlicerState()
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  const boardPoint = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>): Vec2 => {
      const rect = e.currentTarget.getBoundingClientRect();
      const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const adjusted = applyThumbOffset(screen, e.pointerType).point;
      return screenToBoard(adjusted, transform);
    },
    [transform]
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      const s = stateRef.current;
      if (s.locked || s.pending || s.dragging) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Some embedded webviews reject capture; the guards above still work.
      }
      dispatch({ type: 'pointerDown', pointerId: e.pointerId, board: boardPoint(e) });
    },
    [boardPoint]
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      const s = stateRef.current;
      if (!s.dragging || s.pointerId !== e.pointerId) return;
      e.preventDefault();
      dispatch({ type: 'pointerMove', pointerId: e.pointerId, board: boardPoint(e) });
    },
    [boardPoint]
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      const s = stateRef.current;
      if (!s.dragging || s.pointerId !== e.pointerId || !s.startBoard) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const board = boardPoint(e);
      const validity = validateCut(spec, s.startBoard, board);
      const strokePx = strokeLengthPx(s.startBoard, board, transform);
      if (strokePx < MIN_STROKE_PX) onRejected?.('short');
      else if (validity.blockedBy.length > 0) onRejected?.('blocked');
      else if (!validity.entersShape) onRejected?.('outside');
      dispatch({
        type: 'pointerUp',
        pointerId: e.pointerId,
        board,
        line: validity.cut,
        valid: validity.ok,
        blocked: validity.blockedBy.length > 0,
        strokePx,
      });
    },
    [boardPoint, spec, transform, onRejected]
  );

  const onPointerCancel = useCallback((_e: ReactPointerEvent<HTMLCanvasElement>) => {
    dispatch({ type: 'pointerCancel' });
  }, []);

  const origin = useMemo(() => boardOrigin(spec), [spec]);
  const pieces = useMemo(() => {
    if (state.cuts.length === 0) return spec.shapes;
    return applyCuts(
      spec.shapes,
      state.cuts.map((cut) => cutToHalfPlane(cut, origin))
    );
  }, [state.cuts, spec.shapes, origin]);

  const lastCommitted = useRef(0);
  useEffect(() => {
    if (state.cuts.length > lastCommitted.current) onCommit?.(state.cuts);
    lastCommitted.current = state.cuts.length;
  }, [state.cuts, onCommit]);

  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const reset = useCallback(() => dispatch({ type: 'reset' }), []);
  const confirm = useCallback(() => dispatch({ type: 'confirm' }), []);

  return {
    state,
    pieces,
    bind: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel },
    undo,
    reset,
    confirm,
  };
}
