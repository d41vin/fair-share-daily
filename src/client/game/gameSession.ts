import type { CutLine, RoundSpec } from '../../shared/types';
import { medalFor, scoreRound, type ScoredRound } from '../../shared/geometry/scorer';
import { compositeScore } from '../../shared/dailyScore';

export type GamePhase = 'playing' | 'roundReveal' | 'endCard';

export type GameSession = {
  rounds: RoundSpec[];
  roundIndex: number;
  phase: GamePhase;
  /** One slot per round; null until locked. */
  results: (ScoredRound | null)[];
  /** Committed cuts per round. */
  roundCuts: CutLine[][];
  composite: number;
  medal: { title: string; icon: string };
  finishedAt?: number;
};

export type SessionAction =
  | { type: 'commitRound'; cuts: CutLine[]; consensusCut?: CutLine }
  | { type: 'nextRound'; now?: number };

export function startSession(rounds: RoundSpec[]): GameSession {
  return {
    rounds,
    roundIndex: 0,
    phase: 'playing',
    results: rounds.map(() => null),
    roundCuts: [],
    composite: 0,
    medal: medalFor(0),
  };
}

/**
 * Rebuild a session from server-locked round results (returning players).
 * Resumes at the first unlocked round, or the end card when all are done.
 */
export function resumeSession(
  rounds: RoundSpec[],
  locked: (ScoredRound | null)[]
): GameSession {
  const base = startSession(rounds);
  const results = rounds.map((_, index) => locked[index] ?? null);
  const firstOpen = results.findIndex((result) => result === null);
  const composite = compositeScore(
    results.filter((r): r is ScoredRound => r !== null).map((r) => r.roundScore)
  );
  return {
    ...base,
    results,
    composite,
    medal: medalFor(composite),
    roundIndex: firstOpen === -1 ? Math.max(0, rounds.length - 1) : firstOpen,
    phase: firstOpen === -1 ? 'endCard' : 'playing',
  };
}

export function currentRound(session: GameSession): RoundSpec {
  return session.rounds[session.roundIndex]!;
}

export function sessionRoundScores(session: GameSession): number[] {
  return session.results.map((result) => result?.roundScore ?? 0);
}

export function sessionReducer(session: GameSession, action: SessionAction): GameSession {
  switch (action.type) {
    case 'commitRound': {
      if (session.phase !== 'playing') return session;
      const spec = currentRound(session);
      const result = scoreRound(spec, action.cuts, {
        roundIndex: session.roundIndex,
        ...(action.consensusCut ? { consensusCut: action.consensusCut } : {}),
      });
      const results = [...session.results];
      results[session.roundIndex] = result;
      const roundCuts = [...session.roundCuts];
      roundCuts[session.roundIndex] = action.cuts;
      const composite = compositeScore(
        results.filter((r): r is ScoredRound => r !== null).map((r) => r.roundScore)
      );
      return { ...session, results, roundCuts, phase: 'roundReveal', composite };
    }
    case 'nextRound': {
      if (session.phase !== 'roundReveal') return session;
      if (session.roundIndex >= session.rounds.length - 1) {
        const composite = compositeScore(sessionRoundScores(session));
        return {
          ...session,
          phase: 'endCard',
          composite,
          medal: medalFor(composite),
          ...(action.now !== undefined ? { finishedAt: action.now } : {}),
        };
      }
      return { ...session, roundIndex: session.roundIndex + 1, phase: 'playing' };
    }
    default:
      return session;
  }
}
