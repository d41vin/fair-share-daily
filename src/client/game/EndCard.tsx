import { useEffect } from 'react';
import type { MouseEvent } from 'react';
import { formatPercent } from '../../shared/format';
import { playSound } from '../audio/synth';

export type EndCardProps = {
  dayNumber: number;
  themeName: string;
  roundScores: number[];
  composite: number;
  medal: { title: string; icon: string };
  streak: number;
  username?: string;
  onShare: () => void;
  onJoin: () => void;
  onBuild: (event: MouseEvent<HTMLButtonElement>) => void;
  onArchive: () => void;
};

function chipColor(score: number): string {
  if (score >= 95) return 'var(--sage)';
  if (score >= 85) return 'var(--ochre)';
  return 'var(--terracotta)';
}

export const EndCard = ({
  dayNumber,
  themeName,
  roundScores,
  composite,
  medal,
  streak,
  username,
  onShare,
  onJoin,
  onBuild,
  onArchive,
}: EndCardProps) => {
  useEffect(() => {
    playSound('dailyComplete');
  }, []);

  return (
    <main
      className="app-shell"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: 18,
        paddingBottom: 'max(18px, env(safe-area-inset-bottom, 0px))',
        overflowY: 'auto',
      }}
    >
      <header className="row" style={{ justifyContent: 'space-between' }}>
        <span className="masthead" style={{ fontSize: 16 }}>
          Fair Share
        </span>
        <span className="chip">
          #{dayNumber} · {themeName}
        </span>
      </header>

      <section className="ink-frame" style={{ padding: 18, textAlign: 'center' }}>
        <div style={{ fontSize: 44, lineHeight: 1 }} aria-hidden="true">
          {medal.icon}
        </div>
        <div className="type-mono" style={{ fontSize: 40, fontWeight: 700, marginTop: 6 }}>
          {formatPercent(composite)}
        </div>
        <div className="type-label" style={{ color: 'var(--ink-muted)' }}>
          {medal.title}
        </div>
        <div className="type-mono" style={{ marginTop: 8, color: 'var(--terracotta)' }}>
          🔥 {streak}-day streak
        </div>
      </section>

      <section className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
        {roundScores.map((score, i) => (
          <div
            key={i}
            className="ink-frame ink-frame--flat"
            style={{ flex: 1, padding: '8px 2px', textAlign: 'center', minWidth: 0 }}
          >
            <div className="type-label" style={{ fontSize: 10, color: 'var(--ink-muted)' }}>
              R{i + 1}
            </div>
            <div className="type-mono" style={{ fontSize: 12, color: chipColor(score) }}>
              {Math.round(score)}
            </div>
          </div>
        ))}
      </section>

      <button className="btn-primary" onClick={onShare}>
        Share Score to Comments
      </button>

      <div className="row" style={{ gap: 10 }}>
        <button className="btn-paper" style={{ flex: 1 }} onClick={onJoin}>
          Join Subreddit
        </button>
        <button className="btn-paper" style={{ flex: 1 }} onClick={onBuild}>
          Build a Puzzle
        </button>
      </div>

      <footer
        className="row"
        style={{ justifyContent: 'space-between', marginTop: 'auto', paddingTop: 6 }}
      >
        <button
          className="btn-quiet"
          style={{ border: 'none', padding: 6, minHeight: 0 }}
          onClick={onArchive}
        >
          Past Days &amp; Community Cuts
        </button>
        <span className="type-mono type-muted" style={{ fontSize: 11 }}>
          {username ? `u/${username}` : 'guest'}
        </span>
      </footer>
    </main>
  );
};
