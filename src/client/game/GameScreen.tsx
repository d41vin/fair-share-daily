import { useEffect, useReducer } from 'react';
import type { CutLine, RoundSpec, ThemeId } from '../../shared/types';
import { buildShareCard } from '../../shared/format';
import { getTheme } from '../theme/themes';
import { currentRound, sessionReducer, startSession } from './gameSession';
import { EndCard } from './EndCard';
import { RoundView } from './RoundView';

export type GameScreenProps = {
  /** Daily posts carry 5 rounds; community puzzles carry 1. */
  rounds: RoundSpec[];
  dayNumber: number;
  themeId: ThemeId;
  username?: string;
  streak?: number;
  onShare?: (text: string) => void;
  onJoin?: () => void;
  onBuild?: () => void;
  onArchive?: () => void;
  /** Fired once per locked round (server submission lives in the entry point). */
  onRoundSubmit?: (roundIndex: number, cuts: CutLine[]) => void;
  /** Fired when the fifth round is done and the verdict card shows. */
  onSessionComplete?: () => void;
};

/** Round-list shell: session state above, one remounted RoundView per round. */
export const GameScreen = ({
  rounds,
  dayNumber,
  themeId,
  username,
  streak = 0,
  onShare,
  onJoin,
  onBuild,
  onArchive,
  onRoundSubmit,
  onSessionComplete,
}: GameScreenProps) => {
  const [session, dispatch] = useReducer(sessionReducer, rounds, startSession);
  const theme = getTheme(themeId);
  const roundScores = session.results.map((result) => result?.roundScore ?? 0);

  useEffect(() => {
    if (session.phase === 'endCard') onSessionComplete?.();
  }, [session.phase, onSessionComplete]);

  if (session.phase === 'endCard') {
    const shareText = buildShareCard({
      dayNumber,
      themeName: theme.name,
      roundScores,
      composite: session.composite,
      medalTitle: session.medal.title,
      medalIcon: session.medal.icon,
      streak,
      ...(username ? { username } : {}),
      crowdScore: roundScores[roundScores.length - 1] ?? 0,
    });
    return (
      <EndCard
        dayNumber={dayNumber}
        themeName={theme.name}
        roundScores={roundScores}
        composite={session.composite}
        medal={session.medal}
        streak={streak}
        {...(username ? { username } : {})}
        onShare={() => onShare?.(shareText)}
        onJoin={() => onJoin?.()}
        onBuild={() => onBuild?.()}
        onArchive={() => onArchive?.()}
      />
    );
  }

  const spec = currentRound(session);
  const result = session.results[session.roundIndex] ?? null;

  return (
    <div className="app-shell" style={{ display: 'flex', flexDirection: 'column' }}>
      <RoundView
        key={session.roundIndex}
        spec={spec}
        themeId={themeId}
        roundIndex={session.roundIndex}
        result={result}
        onCommit={(cuts) => {
          onRoundSubmit?.(session.roundIndex, cuts);
          dispatch({
            type: 'commitRound',
            cuts,
            ...(spec.kind === 'reddit_split' && spec.priorCut
              ? { consensusCut: spec.priorCut }
              : {}),
          });
        }}
        onNext={() => dispatch({ type: 'nextRound', now: Date.now() })}
      />
    </div>
  );
};
