import type { CutLine, Vec2 } from '../../shared/types';

export type SlicerConfig = {
  cutBudget: number;
  confirmBeforeSlice: boolean;
  minStrokePx: number;
};

export type SlicerState = {
  /** Committed cuts this round. */
  cuts: CutLine[];
  /** Aimed line waiting for confirmation (confirm mode only). */
  pending: CutLine | null;
  pendingBlocked: boolean;
  dragging: boolean;
  pointerId: number | null;
  startBoard: Vec2 | null;
  currentBoard: Vec2 | null;
  locked: boolean;
};

export type SlicerEvent =
  | { type: 'pointerDown'; pointerId: number; board: Vec2 }
  | { type: 'pointerMove'; pointerId: number; board: Vec2 }
  | {
      type: 'pointerUp';
      pointerId: number;
      board: Vec2;
      line: CutLine;
      valid: boolean;
      blocked: boolean;
      strokePx: number;
    }
  | { type: 'pointerCancel' }
  | { type: 'undo' }
  | { type: 'reset' }
  | { type: 'confirm' };

export function initialSlicerState(): SlicerState {
  return {
    cuts: [],
    pending: null,
    pendingBlocked: false,
    dragging: false,
    pointerId: null,
    startBoard: null,
    currentBoard: null,
    locked: false,
  };
}

function commit(state: SlicerState, line: CutLine, config: SlicerConfig): SlicerState {
  const cuts = [...state.cuts, line];
  return {
    ...state,
    cuts,
    pending: null,
    pendingBlocked: false,
    dragging: false,
    pointerId: null,
    startBoard: null,
    currentBoard: null,
    locked: cuts.length >= config.cutBudget,
  };
}

function cancelAim(state: SlicerState): SlicerState {
  return {
    ...state,
    dragging: false,
    pointerId: null,
    startBoard: null,
    currentBoard: null,
  };
}

export function slicerReducer(
  state: SlicerState,
  event: SlicerEvent,
  config: SlicerConfig
): SlicerState {
  switch (event.type) {
    case 'pointerDown': {
      if (state.locked || state.pending || state.dragging) return state;
      return {
        ...state,
        dragging: true,
        pointerId: event.pointerId,
        startBoard: event.board,
        currentBoard: event.board,
      };
    }
    case 'pointerMove': {
      if (!state.dragging || state.pointerId !== event.pointerId) return state;
      return { ...state, currentBoard: event.board };
    }
    case 'pointerUp': {
      if (!state.dragging || state.pointerId !== event.pointerId) return state;
      if (event.strokePx < config.minStrokePx || !event.valid) {
        return cancelAim(state);
      }
      if (config.confirmBeforeSlice) {
        return {
          ...state,
          dragging: false,
          pointerId: null,
          pending: event.line,
          pendingBlocked: event.blocked,
          startBoard: null,
          currentBoard: null,
        };
      }
      return commit(state, event.line, config);
    }
    case 'pointerCancel':
      return cancelAim(state);
    case 'undo': {
      if (state.pending) {
        return { ...state, pending: null, pendingBlocked: false };
      }
      if (state.cuts.length === 0) return state;
      const cuts = state.cuts.slice(0, -1);
      return { ...state, cuts, locked: cuts.length >= config.cutBudget };
    }
    case 'reset':
      return initialSlicerState();
    case 'confirm': {
      if (!state.pending) return state;
      return commit(state, state.pending, config);
    }
    default:
      return state;
  }
}
