import type { CutLine, DailyPack, RoundSpec } from '../../shared/types';
import { medalFor, scoreRound, type ScoredRound } from '../../shared/geometry/scorer';
import { compositeScore } from '../../shared/dailyScore';

export type GamePhase = 'playing' | 'roundReveal' | 'endCard';

export type GameSession = {
  pack: DailyPack;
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

export function startSession(pack: DailyPack): GameSession {
  return {
    pack,
    roundIndex: 0,
    phase: 'playing',
    results: [null, null, null, null, null],
    roundCuts: [],
    composite: 0,
    medal: medalFor(0),
  };
}

export function currentRound(session: GameSession): RoundSpec {
  return session.pack.rounds[session.roundIndex]!;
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
      if (session.roundIndex >= 4) {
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
