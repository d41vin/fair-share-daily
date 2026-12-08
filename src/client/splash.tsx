import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => {
  const username = context.username;

  return (
    <main
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: 20,
        minHeight: '100vh',
      }}
    >
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span className="masthead" style={{ fontSize: 20 }}>
          Fair Share
        </span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>
          DAILY #1
        </span>
      </header>

      <section className="ink-frame" style={{ padding: 20, flex: 1 }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, margin: 0 }}>
          Five cuts. One fair share.
        </h1>
        <p style={{ color: 'var(--ink-muted)', lineHeight: 1.5 }}>
          Slice today&apos;s tabletop artifacts under escalating fair-division rules, then see how all
          of Reddit sliced the same board.
        </p>
        <button
          className="btn-primary"
          onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
        >
          Play Today&apos;s 5 Cuts
        </button>
      </section>

      <footer style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
        {username ? `signed in as u/${username}` : 'playing as guest'}
      </footer>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
