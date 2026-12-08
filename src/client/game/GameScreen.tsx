import { useEffect, useReducer, useState } from 'react';
import type { MouseEvent } from 'react';
import type { CutLine, RoundSpec, ThemeId } from '../../shared/types';
import type { SubmitRoundResponse } from '../../server/routes/game';
import { buildShareCard } from '../../shared/format';
import type { ScoredRound } from '../../shared/geometry/scorer';
import { getTheme } from '../theme/themes';
import { currentRound, resumeSession, sessionReducer, startSession } from './gameSession';
import { ArchiveDrawer } from './ArchiveDrawer';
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
  onBuild?: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Server round submission; the response feeds the crowd reveal. */
  submitRound?: (roundIndex: number, cuts: CutLine[]) => Promise<SubmitRoundResponse | null>;
  /** Fired when the last round is done and the verdict card shows. */
  onSessionComplete?: () => void;
  /** Server-locked results, to resume a returning player where they left off. */
  initialResults?: (ScoredRound | null)[];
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
  submitRound,
  onSessionComplete,
  initialResults,
}: GameScreenProps) => {
  const [session, dispatch] = useReducer(sessionReducer, undefined, () =>
    initialResults ? resumeSession(rounds, initialResults) : startSession(rounds)
  );
  const [crowdByRound, setCrowdByRound] = useState<Record<number, SubmitRoundResponse>>({});
  const [archiveOpen, setArchiveOpen] = useState(false);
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
      <>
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
          onBuild={(event) => onBuild?.(event)}
          onArchive={() => setArchiveOpen(true)}
        />
        {archiveOpen ? <ArchiveDrawer onClose={() => setArchiveOpen(false)} /> : null}
      </>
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
        {...(crowdByRound[session.roundIndex]
          ? { crowd: crowdByRound[session.roundIndex] }
          : {})}
        onCommit={(cuts) => {
          const roundIndex = session.roundIndex;
          dispatch({
            type: 'commitRound',
            cuts,
            ...(spec.kind === 'reddit_split' && spec.priorCut
              ? { consensusCut: spec.priorCut }
              : {}),
          });
          if (submitRound) {
            void submitRound(roundIndex, cuts).then((response) => {
              if (response) {
                setCrowdByRound((previous) => ({ ...previous, [roundIndex]: response }));
              }
            });
          }
        }}
        onNext={() => dispatch({ type: 'nextRound', now: Date.now() })}
      />
    </div>
  );
};
