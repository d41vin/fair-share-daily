import { useReducer } from 'react';
import type { DailyPack } from '../../shared/types';
import { buildShareCard } from '../../shared/format';
import { getTheme } from '../theme/themes';
import { currentRound, sessionReducer, startSession } from './gameSession';
import { EndCard } from './EndCard';
import { RoundView } from './RoundView';

export type GameScreenProps = {
  pack: DailyPack;
  username?: string;
  streak?: number;
  onShare?: (text: string) => void;
  onJoin?: () => void;
  onBuild?: () => void;
  onArchive?: () => void;
};

/** Five-round daily shell: session state above, one remounted RoundView per round. */
export const GameScreen = ({
  pack,
  username,
  streak = 0,
  onShare,
  onJoin,
  onBuild,
  onArchive,
}: GameScreenProps) => {
  const [session, dispatch] = useReducer(sessionReducer, pack, startSession);
  const theme = getTheme(pack.themeId);
  const roundScores = session.results.map((result) => result?.roundScore ?? 0);

  if (session.phase === 'endCard') {
    const shareText = buildShareCard({
      dayNumber: pack.dayNumber,
      themeName: theme.name,
      roundScores,
      composite: session.composite,
      medalTitle: session.medal.title,
      medalIcon: session.medal.icon,
      streak,
      ...(username ? { username } : {}),
      crowdScore: roundScores[4] ?? 0,
    });
    return (
      <EndCard
        dayNumber={pack.dayNumber}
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
        themeId={pack.themeId}
        roundIndex={session.roundIndex}
        result={result}
        onCommit={(cuts) =>
          dispatch({
            type: 'commitRound',
            cuts,
            ...(spec.kind === 'reddit_split' && spec.priorCut
              ? { consensusCut: spec.priorCut }
              : {}),
          })
        }
        onNext={() => dispatch({ type: 'nextRound', now: Date.now() })}
      />
    </div>
  );
};
