import { navigateTo } from '@devvit/web/client';
import { useEffect, useState } from 'react';
import type { ArchiveEntry, ArchiveResponse } from '../../server/routes/game';
import { api } from '../lib/api';

export type ArchiveDrawerProps = {
  onClose: () => void;
};

// The archive carries raw T3 ids; navigateToPost wants the branded type, so a
// plain Reddit URL keeps this boundary cast-free.
function openEntry(entry: ArchiveEntry): void {
  const id = entry.postId.replace(/^t3_/, '');
  navigateTo(`https://www.reddit.com/comments/${id}`);
}

const EntryRow = ({ entry }: { entry: ArchiveEntry }) => (
  <button
    onClick={() => openEntry(entry)}
    className="ink-frame ink-frame--flat"
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      width: '100%',
      padding: '10px 12px',
      background: 'var(--paper-elevated)',
      textAlign: 'left',
      cursor: 'pointer',
    }}
  >
    <span className="type-label" style={{ flex: '0 0 auto', color: 'var(--ink-muted)' }}>
      {entry.kind === 'daily' ? `#${entry.dayNumber ?? '?'}` : 'CUT'}
    </span>
    <span
      style={{
        flex: 1,
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        fontSize: 13,
      }}
    >
      {entry.title}
    </span>
    <span className="type-mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
      {entry.playCount}
    </span>
    {entry.completed ? (
      <span className="type-mono" style={{ color: 'var(--sage)' }}>
        ✓
      </span>
    ) : null}
  </button>
);

const Section = ({
  title,
  entries,
}: {
  title: string;
  entries: ArchiveEntry[];
}) => (
  <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <h2 className="type-label" style={{ margin: 0 }}>
      {title}
    </h2>
    {entries.length === 0 ? (
      <p className="type-muted" style={{ margin: 0, fontSize: 13 }}>
        Nothing here yet.
      </p>
    ) : (
      entries.map((entry) => <EntryRow key={entry.postId} entry={entry} />)
    )}
  </section>
);

export const ArchiveDrawer = ({ onClose }: ArchiveDrawerProps) => {
  const [data, setData] = useState<ArchiveResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .archive()
      .then((response) => {
        if (alive) setData(response);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : 'Could not load the archive.');
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Past days and community puzzles"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        background: 'rgba(31, 36, 33, 0.35)',
      }}
    >
      <aside
        onClick={(event) => event.stopPropagation()}
        className="ink-frame"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(92vw, 380px)',
          background: 'var(--paper-elevated)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <header
          className="row"
          style={{
            justifyContent: 'space-between',
            padding: 14,
            borderBottom: 'var(--border-ink)',
          }}
        >
          <span className="masthead" style={{ fontSize: 15 }}>
            Past Cuts
          </span>
          <button className="icon-button" aria-label="Close archive" onClick={onClose}>
            ✕
          </button>
        </header>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            padding: 14,
            overscrollBehavior: 'contain',
          }}
        >
          {error ? (
            <p className="type-muted" style={{ margin: 0 }}>
              {error}
            </p>
          ) : data ? (
            <>
              <Section title="Daily Cuts" entries={data.daily} />
              <Section title="Community Cuts" entries={data.ugc} />
            </>
          ) : (
            <p className="type-muted" style={{ margin: 0 }}>
              Loading the drawer…
            </p>
          )}
        </div>
      </aside>
    </div>
  );
};
