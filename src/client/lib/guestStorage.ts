import type { CutLine } from '../../shared/types';

const KEY = 'fair_share_guest_v1';

export type GuestRound = { roundIndex: number; cuts: CutLine[] };

export type GuestRun = {
  postId: string;
  dayNumber?: number;
  rounds: GuestRound[];
  updatedAt: number;
};

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function loadGuestRun(): GuestRun | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'postId' in parsed &&
      'rounds' in parsed &&
      Array.isArray((parsed as { rounds: unknown }).rounds)
    ) {
      return parsed as GuestRun;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGuestRun(run: GuestRun): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(KEY, JSON.stringify(run));
  } catch {
    // Storage full or blocked: guest play still works in memory.
  }
}

export function upsertGuestRound(postId: string, round: GuestRound, dayNumber?: number): GuestRun {
  const existing = loadGuestRun();
  const rounds = (existing?.postId === postId ? existing.rounds : []).filter(
    (r) => r.roundIndex !== round.roundIndex
  );
  rounds.push(round);
  rounds.sort((a, b) => a.roundIndex - b.roundIndex);
  const run: GuestRun = {
    postId,
    ...(dayNumber !== undefined ? { dayNumber } : {}),
    rounds,
    updatedAt: Date.now(),
  };
  saveGuestRun(run);
  return run;
}

export function clearGuestRun(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(KEY);
  } catch {
    // ignore
  }
}
