import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Editor = () => {
  return (
    <main style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 20, minHeight: '100dvh' }}>
      <header>
        <span className="masthead" style={{ fontSize: 18 }}>
          Fair Share · Sculptor
        </span>
      </header>
      <section className="ink-frame" style={{ padding: 20, flex: 1 }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, marginTop: 0 }}>
          Build your own slice
        </h1>
        <p style={{ color: 'var(--ink-muted)', lineHeight: 1.5 }}>
          The polygon sculptor, token placement, and solver gate land here next.
        </p>
      </section>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Editor />
  </StrictMode>
);
