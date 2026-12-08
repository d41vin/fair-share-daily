import './index.css';

import { navigateTo, showToast } from '@devvit/web/client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { BoardItem, BoardItemKind, CutLine, Polygon, RoundSpec, ThemeId } from '../shared/types';
import { hashString, mulberry32 } from '../shared/rng';
import { isIslandGroup, pickShape } from '../shared/data/shapes';
import { THEME_META, THEME_ORDER } from '../shared/data/themes';
import { circleInsidePolygon } from '../shared/geometry/intersections';
import { cutPointsInBox } from '../shared/geometry/hough';
import { boardOrigin } from '../shared/geometry/scorer';
import { solveRound } from '../shared/geometry/solver';
import { formatPercent } from '../shared/format';
import { BoardPreview } from './canvas/BoardPreview';
import { createBoardTransform } from './canvas/transform';
import { getTheme } from './theme/themes';
import { useElementSize } from './game/useElementSize';
import { api } from './lib/api';

const CANVAS_INSET = 12;
const BOARD_BOX = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };

type RuleMode = 'ham_sandwich' | 'pillar_split' | 'unequal_heirs' | 'reddit_split';

const RULES: { mode: RuleMode; label: string; budget: number; targets: number[] }[] = [
  { mode: 'ham_sandwich', label: 'Ham-Sandwich · 1 cut', budget: 1, targets: [0.5, 0.5] },
  { mode: 'pillar_split', label: 'Pillar Split · 2 cuts', budget: 2, targets: [1 / 3, 1 / 3, 1 / 3] },
  { mode: 'unequal_heirs', label: 'Unequal Heirs · 2 cuts', budget: 2, targets: [0.5, 0.3, 0.2] },
  { mode: 'reddit_split', label: 'Crowd Poll · 1 cut', budget: 1, targets: [] },
];

const TOOL_FOR_RULE: Record<RuleMode, BoardItemKind> = {
  ham_sandwich: 'topping',
  pillar_split: 'pillar',
  unequal_heirs: 'treasure',
  reddit_split: 'topping',
};

const ITEM_RADIUS: Record<BoardItemKind, number> = {
  topping: 12,
  pillar: 22,
  treasure: 14,
  garnish: 14,
  fragile: 20,
};

function shapesFor(themeId: ThemeId, variant: number): Polygon[] {
  const rng = mulberry32(hashString(`editor:${themeId}:${variant}`));
  const picked = pickShape(themeId, rng, variant);
  return isIslandGroup(picked) ? picked : [picked];
}

export const Editor = () => {
  const [themeId, setThemeId] = useState<ThemeId>('bakery');
  const [variant, setVariant] = useState(0);
  const [mode, setMode] = useState<RuleMode>('ham_sandwich');
  const [items, setItems] = useState<BoardItem[]>([]);
  const [title, setTitle] = useState('');
  const [publishing, setPublishing] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrapRef);
  const square = Math.max(0, Math.min(size.width, size.height));

  const rule = RULES.find((entry) => entry.mode === mode) ?? RULES[0]!;
  const shapes = useMemo(() => shapesFor(themeId, variant), [themeId, variant]);

  const spec: RoundSpec = useMemo(
    () => ({
      kind: mode,
      cutBudget: rule.budget,
      targets: rule.targets,
      shapes,
      items,
      ...(mode === 'reddit_split'
        ? { priorCut: { theta: Math.PI / 2, rho: 0 } }
        : {}),
    }),
    [mode, rule, shapes, items]
  );

  const solved = useMemo(() => {
    try {
      return solveRound(spec, { targetScore: 99, restarts: 4, maxEvals: 250 });
    } catch {
      return null;
    }
  }, [spec]);

  const solvable = solved !== null && solved.best.score >= 95;
  const previewCut: CutLine | null = solved?.best.cuts[0] ?? null;

  // Items are board-specific: changing theme, shape, or rule clears them.
  useEffect(() => {
    setItems([]);
  }, [themeId, variant, mode]);

  const origin = useMemo(() => boardOrigin(spec), [spec]);
  const segment = useMemo(
    () => (previewCut ? cutPointsInBox(previewCut, origin, BOARD_BOX) : null),
    [previewCut, origin]
  );

  const handlePlace = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (square <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const transform = createBoardTransform(square, square, 1, CANVAS_INSET);
    const board = {
      x: (event.clientX - rect.left - transform.offsetX) / transform.scale,
      y: (event.clientY - rect.top - transform.offsetY) / transform.scale,
    };
    const kind = TOOL_FOR_RULE[mode];
    const radius = ITEM_RADIUS[kind];
    const inside = shapes.some((shape) => circleInsidePolygon(board, radius, shape));
    if (!inside) return;
    if (items.length >= 8) {
      showToast('8 items max');
      return;
    }
    const treasureCount = items.filter((item) => item.kind === 'treasure').length;
    setItems((previous) => [
      ...previous,
      {
        id: `${kind}-${previous.length}`,
        kind,
        at: board,
        radius,
        ...(kind === 'treasure'
          ? { group: 'treasure', targetPiece: treasureCount % Math.max(1, rule.targets.length) }
          : {}),
        ...(kind === 'topping' ? { group: previous.length % 2 === 0 ? 'fig' : 'sprig' } : {}),
      },
    ]);
  };

  const handlePublish = () => {
    if (publishing || !solvable || title.trim().length === 0) return;
    setPublishing(true);
    api
      .ugcCreate({
        title: title.trim(),
        themeId,
        mode,
        shapes,
        items,
        creatorCuts: solved?.best.cuts ?? [],
      })
      .then((response) => {
        showToast('Puzzle published');
        navigateTo(response.postUrl);
      })
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Could not publish right now');
      })
      .finally(() => setPublishing(false));
  };

  const theme = getTheme(themeId);

  return (
    <main
      className="app-shell"
      style={{ display: 'flex', flexDirection: 'column', padding: 14, gap: 10 }}
    >
      <header style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <span className="masthead" style={{ fontSize: 17 }}>
          Puzzle Sculptor
        </span>
        <span className="chip" style={{ fontSize: 10 }}>
          {theme.name}
        </span>
      </header>

      <div className="row" style={{ gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        {THEME_ORDER.map((id) => (
          <button
            key={id}
            className="chip"
            aria-pressed={id === themeId}
            onClick={() => setThemeId(id)}
            style={{
              cursor: 'pointer',
              background: id === themeId ? 'var(--ink-primary)' : undefined,
              color: id === themeId ? 'var(--paper-elevated)' : undefined,
            }}
          >
            {THEME_META[id].name.split(' ')[0]}
          </button>
        ))}
      </div>

      <div className="row" style={{ gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        {RULES.map((entry) => (
          <button
            key={entry.mode}
            className="chip"
            aria-pressed={entry.mode === mode}
            onClick={() => setMode(entry.mode)}
            style={{
              cursor: 'pointer',
              background: entry.mode === mode ? 'var(--terracotta)' : undefined,
              color: entry.mode === mode ? 'var(--paper-elevated)' : undefined,
            }}
          >
            {entry.label}
          </button>
        ))}
        <button className="chip" onClick={() => setVariant((value) => value + 1)}>
          ↻ Shape
        </button>
      </div>

      <div
        ref={wrapRef}
        onPointerDown={handlePlace}
        style={{
          flex: 1,
          minHeight: 180,
          display: 'grid',
          placeItems: 'center',
          position: 'relative',
          touchAction: 'manipulation',
        }}
      >
        {square > 0 ? (
          <BoardPreview
            round={{ ...spec, shapes }}
            themeId={themeId}
            width={square}
            height={square}
            inset={CANVAS_INSET}
            {...(segment ? { cut: { a: segment.a, b: segment.b, state: 'valid' as const } } : {})}
            label="Puzzle sculptor board"
          />
        ) : null}
      </div>

      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <span className="type-mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
          {items.length}/8 · {mode === 'reddit_split' ? 'tap to place a treat' : `tap to place ${TOOL_FOR_RULE[mode]}`}
        </span>
        <button
          className="btn-quiet"
          style={{ minHeight: 40 }}
          onClick={() => setItems((previous) => previous.slice(0, -1))}
          disabled={items.length === 0}
        >
          Undo item
        </button>
      </div>

      <div className="row" style={{ gap: 8 }}>
        <span
          className="chip"
          style={{
            background: solvable ? 'var(--sage)' : 'var(--paper-elevated)',
            color: solvable ? 'var(--paper-elevated)' : 'var(--ink-muted)',
            fontSize: 10,
          }}
        >
          {solved ? `${solvable ? 'Solvable' : 'Weak'} ${formatPercent(solved.best.score)}` : 'No solution yet'}
        </span>
        <input
          value={title}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Name your cursed croissant…"
          aria-label="Puzzle title"
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 44,
            padding: '8px 10px',
            background: 'var(--paper-elevated)',
            border: 'var(--border-ink)',
            font: 'inherit',
          }}
        />
      </div>

      <button
        className="btn-primary"
        onClick={handlePublish}
        disabled={!solvable || title.trim().length === 0 || publishing}
        style={{ opacity: !solvable || title.trim().length === 0 ? 0.55 : 1 }}
      >
        {publishing ? 'Publishing…' : 'Publish as a Reddit Post'}
      </button>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(<Editor />);
