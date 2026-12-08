import './index.css';

import {
  getWebViewMode,
  requestExpandedMode,
  showToast,
} from '@devvit/web/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { BootstrapResponse } from '../server/routes/game';
import type { RoundSpec, ThemeId } from '../shared/types';
import { formatCount, formatPercent } from '../shared/format';
import { BoardPreview } from './canvas/BoardPreview';
import { getTheme } from './theme/themes';
import { api } from './lib/api';
import { useElementSize } from './game/useElementSize';

const InlineShell = ({ children }: { children: ReactNode }) => (
  <main
    style={{
      height: '100dvh',
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      padding: '10px 16px 14px',
      overflow: 'hidden',
      background: 'var(--paper-bg)',
    }}
  >
    {children}
  </main>
);

export const Splash = () => {
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrapRef);

  const load = useCallback(() => {
    api
      .bootstrap()
      .then((response) => {
        setData(response);
        setError(null);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Could not load today\u2019s board.');
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Returning from expanded mode refreshes the inline summary.
  useEffect(() => {
    const refresh = () => {
      if (getWebViewMode() === 'inline') load();
    };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [load]);

  if (error) {
    return (
      <InlineShell>
        <span className="masthead" style={{ fontSize: 18 }}>
          Fair Share
        </span>
        <p className="type-muted" style={{ margin: 0 }}>
          {error}
        </p>
        <button className="btn-primary" onClick={load}>
          Try Again
        </button>
      </InlineShell>
    );
  }

  if (!data) {
    return (
      <InlineShell>
        <span className="masthead" style={{ fontSize: 18 }}>
          Fair Share
        </span>
        <p className="type-muted" style={{ margin: 0 }}>
          Setting the table…
        </p>
      </InlineShell>
    );
  }

  const themeId: ThemeId = data.postMeta.themeId ?? 'bakery';
  const theme = getTheme(themeId);
  const dayNumber = data.postMeta.dayNumber ?? 1;
  const round: RoundSpec | undefined = data.puzzlePack.rounds[0];
  const previewSize = Math.max(120, Math.min(size.width, size.height, 300));
  const completed = data.userState.completed;

  return (
    <InlineShell>
      <header
        style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}
      >
        <span className="masthead" style={{ fontSize: 18 }}>
          Fair Share
        </span>
        <span className="chip" style={{ fontSize: 10 }}>
          #{dayNumber} · {theme.name}
        </span>
      </header>

      <div
        ref={wrapRef}
        style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center', position: 'relative' }}
      >
        {round ? (
          <BoardPreview
            round={round}
            themeId={themeId}
            width={previewSize}
            height={previewSize}
            label={`${theme.name} board preview`}
          />
        ) : null}
        {completed ? (
          <div
            className="ink-frame"
            style={{
              position: 'absolute',
              bottom: 6,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '6px 12px',
              whiteSpace: 'nowrap',
            }}
          >
            <span className="type-mono" style={{ fontSize: 12 }}>
              Today: {formatPercent(data.userState.compositeScore ?? 0)} · 🔥{' '}
              {data.userState.streak}
            </span>
          </div>
        ) : null}
      </div>

      <div
        className="type-mono type-muted"
        style={{ textAlign: 'center', fontSize: 11, letterSpacing: '0.04em' }}
      >
        {formatCount(data.postMeta.playCount)} sliced today
      </div>

      <button
        className="btn-primary"
        onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
      >
        {completed ? 'View My Results & Crowd Map' : "Play Today's 5 Cuts"}
      </button>

      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn-paper"
          style={{ flex: 1 }}
          onClick={(event) => requestExpandedMode(event.nativeEvent, 'editor')}
        >
          Create
        </button>
        <button
          className="btn-quiet"
          style={{ flex: 1 }}
          onClick={() => showToast('Past days open from the end card')}
        >
          Archive
        </button>
      </div>
    </InlineShell>
  );
};

createRoot(document.getElementById('root')!).render(<Splash />);
