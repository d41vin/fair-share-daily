import { describe, expect, it } from 'vitest';
import type { CutLine } from '../../shared/types';
import { initialSlicerState, slicerReducer, type SlicerConfig, type SlicerState } from './sliceReducer';

const config: SlicerConfig = { cutBudget: 2, confirmBeforeSlice: false, minStrokePx: 28 };
const confirmConfig: SlicerConfig = { ...config, confirmBeforeSlice: true };

const line = (rho: number): CutLine => ({ theta: 0, rho });

function down(state: SlicerState, id = 1): SlicerState {
  return slicerReducer(
    state,
    { type: 'pointerDown', pointerId: id, board: { x: 10, y: 10 } },
    config
  );
}

function up(
  state: SlicerState,
  opts: { valid?: boolean; strokePx?: number; id?: number } = {},
  cfg: SlicerConfig = config
): SlicerState {
  return slicerReducer(
    state,
    {
      type: 'pointerUp',
      pointerId: opts.id ?? 1,
      board: { x: 20, y: 20 },
      line: line(1),
      valid: opts.valid ?? true,
      blocked: false,
      strokePx: opts.strokePx ?? 100,
    },
    cfg
  );
}

describe('slicerReducer', () => {
  it('commits a valid aim-and-release cut', () => {
    let state = initialSlicerState();
    state = down(state);
    expect(state.dragging).toBe(true);
    state = up(state);
    expect(state.cuts).toHaveLength(1);
    expect(state.dragging).toBe(false);
  });

  it('cancels short strokes and invalid placements', () => {
    let state = up(down(initialSlicerState()), { strokePx: 10 });
    expect(state.cuts).toHaveLength(0);
    state = up(down(initialSlicerState()), { valid: false });
    expect(state.cuts).toHaveLength(0);
  });

  it('holds a pending line in confirm mode until confirmed', () => {
    let state = down(initialSlicerState());
    state = up(state, {}, confirmConfig);
    expect(state.pending).toEqual(line(1));
    expect(state.cuts).toHaveLength(0);
    state = slicerReducer(state, { type: 'confirm' }, confirmConfig);
    expect(state.cuts).toHaveLength(1);
    expect(state.pending).toBeNull();
  });

  it('undo pops the last cut, or clears a pending line first', () => {
    let state = up(down(initialSlicerState()));
    state = slicerReducer(state, { type: 'undo' }, config);
    expect(state.cuts).toHaveLength(0);

    state = up(down(initialSlicerState()), {}, confirmConfig);
    state = slicerReducer(state, { type: 'undo' }, confirmConfig);
    expect(state.pending).toBeNull();
  });

  it('resets everything', () => {
    let state = up(down(initialSlicerState()));
    state = slicerReducer(state, { type: 'reset' }, config);
    expect(state).toEqual(initialSlicerState());
  });

  it('locks after the cut budget and ignores further input', () => {
    let state = up(down(initialSlicerState()));
    state = up(down(state));
    expect(state.locked).toBe(true);
    const locked = down(state);
    expect(locked).toBe(state);
  });

  it('ignores a second pointer while dragging', () => {
    const state = down(initialSlicerState(), 1);
    const second = down(state, 2);
    expect(second).toBe(state);
  });
});
