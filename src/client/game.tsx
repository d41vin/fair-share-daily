import './index.css';

import { showLoginPrompt, requestExpandedMode, showToast } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { BootstrapResponse, SubmitRoundResponse } from '../server/routes/game';
import type { CutLine, RoundSpec, ThemeId } from '../shared/types';
import type { ScoredRound } from '../shared/geometry/scorer';
import { GameScreen } from './game/GameScreen';
import { api } from './lib/api';
import { clearGuestRun, loadGuestRun, upsertGuestRound } from './lib/guestStorage';

const Shell = ({ children }: { children: ReactNode }) => (
  <main className="app-shell" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
    <div
      className="ink-frame"
      style={{ padding: 24, maxWidth: 420, width: '100%', textAlign: 'center' }}
    >
      {children}
    </div>
  </main>
);

const Loading = () => (
  <Shell>
    <div className="masthead" style={{ fontSize: 22 }}>
      Fair Share
    </div>
    <p className="type-muted" style={{ marginTop: 8 }}>
      Setting the table…
    </p>
  </Shell>
);

const LoadError = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <Shell>
    <div className="masthead" style={{ fontSize: 22 }}>
      Fair Share
    </div>
    <p style={{ marginTop: 8 }}>{message}</p>
    <button className="btn-primary" style={{ marginTop: 16 }} onClick={onRetry}>
      Try Again
    </button>
  </Shell>
);

export const Game = () => {
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    api
      .bootstrap()
      .then((response) => {
        if (alive) setData(response);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : 'Could not load the board.');
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const isLoggedIn = data?.userState.isLoggedIn === true;
  const postId = data?.postId;

  // After a guest logs in, the page reloads: replay their saved run once.
  useEffect(() => {
    if (!isLoggedIn || postId === undefined) return;
    const saved = loadGuestRun();
    if (!saved || saved.postId !== postId || saved.rounds.length === 0) return;
    void api
      .syncGuestRun({
        postId: saved.postId,
        rounds: saved.rounds.map((round) => ({ roundIndex: round.roundIndex, cuts: round.cuts })),
      })
      .then(() => {
        clearGuestRun();
        showToast('Saved your guest run');
      })
      .catch(() => {
        // Keep the run for a later attempt.
      });
  }, [isLoggedIn, postId]);

  if (error) return <LoadError message={error} onRetry={() => setReloadKey((key) => key + 1)} />;
  if (!data) return <Loading />;

  const rounds: RoundSpec[] = data.puzzlePack.rounds;
  const themeId: ThemeId = data.postMeta.themeId ?? 'bakery';
  const dayNumber = data.postMeta.dayNumber ?? 1;

  // Returning players resume from server-locked rounds instead of replaying.
  const initialResults: (ScoredRound | null)[] | undefined =
    data.userState.lockedResults.length > 0
      ? rounds.map((_, index) => {
          const locked = data.userState.lockedResults.find(
            (entry) => entry.roundIndex === index
          );
          if (!locked) return null;
          return {
            roundIndex: index,
            areaScore: 0,
            constraintScore: 0,
            roundScore: locked.roundScore,
            pieces: [],
            cutLines: locked.cuts,
            pieceScores: [],
            invalidCuts: false,
            pieceCountPenalty: 0,
            sliverCount: 0,
            notes: [],
            parCuts: locked.parCuts,
          };
        })
      : undefined;

  const handleRoundSubmit = async (
    roundIndex: number,
    cuts: CutLine[]
  ): Promise<SubmitRoundResponse | null> => {
    if (!isLoggedIn) upsertGuestRound(data.postId, { roundIndex, cuts }, dayNumber);
    try {
      return await api.submitRound({ roundIndex, cuts });
    } catch (err) {
      console.error('Round submit failed', err);
      return null;
    }
  };

  const handleSessionComplete = () => {
    if (!isLoggedIn) return;
    void api.completeDaily().catch((err: unknown) => {
      console.warn('Complete daily failed', err);
    });
  };

  const handleShare = () => {
    if (!isLoggedIn) {
      showLoginPrompt();
      return;
    }
    void api
      .shareComment()
      .then((result) => showToast(result.alreadyShared ? 'Already shared' : 'Score shared to comments'))
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Could not share right now');
      });
  };

  const handleJoin = () => {
    if (!isLoggedIn) {
      showLoginPrompt();
      return;
    }
    void api
      .subscribe()
      .then(() => showToast('Joined the subreddit'))
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Could not join right now');
      });
  };

  return (
    <GameScreen
      rounds={rounds}
      dayNumber={dayNumber}
      themeId={themeId}
      {...(data.userState.username ? { username: data.userState.username } : {})}
      streak={data.userState.streak}
      submitRound={handleRoundSubmit}
      onSessionComplete={handleSessionComplete}
      onShare={handleShare}
      onJoin={handleJoin}
      onBuild={(event) => requestExpandedMode(event.nativeEvent, 'editor')}
      {...(initialResults ? { initialResults } : {})}
    />
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game />
  </StrictMode>
);
