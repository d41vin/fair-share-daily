import './index.css';

import { context } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Game = () => {
  return (
    <main
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: 20,
        minHeight: '100dvh',
        overflow: 'hidden',
        overscrollBehavior: 'none',
      }}
    >
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span className="masthead" style={{ fontSize: 18 }}>
          Fair Share
        </span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>
          R1/5
        </span>
      </header>

      <section
        className="ink-frame"
        style={{
          flex: 1,
          display: 'grid',
          placeItems: 'center',
          padding: 20,
          textAlign: 'center',
        }}
      >
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginTop: 0 }}>
            The table is being set
          </h1>
          <p style={{ color: 'var(--ink-muted)', lineHeight: 1.5 }}>
            Game canvas, slicing controls, and the crowd heatmap land here next.
          </p>
        </div>
      </section>

      <footer style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
        {context.postId ? `post ${context.postId}` : 'no post context'}
      </footer>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game />
  </StrictMode>
);
