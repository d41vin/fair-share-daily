import { describe, expect, it } from 'vitest';
import type { BoardItem, DailyPack, Polygon, RoundSpec } from '../types';
import {
  getDailyPack,
  packCount,
  packIndexForDay,
  parsePackBank,
  validatePackBank,
  type PackBank,
} from './packs';
import { THEME_META, THEME_ORDER } from './themes';

// ---------------------------------------------------------------------------
// Tiny hand-checked fixture (one pack, square board) - not the full bank
// ---------------------------------------------------------------------------

const SQUARE: Polygon = [
  { x: 100, y: 100 },
  { x: 900, y: 100 },
  { x: 900, y: 900 },
  { x: 100, y: 900 },
];

function board(): Polygon[] {
  return [SQUARE.map((point) => ({ x: point.x, y: point.y }))];
}

function item(
  id: string,
  kind: BoardItem['kind'],
  x: number,
  y: number,
  radius: number,
  extra: { group?: string; targetPiece?: number } = {}
): BoardItem {
  const entry: BoardItem = { id, kind, at: { x, y }, radius };
  if (extra.group !== undefined) entry.group = extra.group;
  if (extra.targetPiece !== undefined) entry.targetPiece = extra.targetPiece;
  return entry;
}

function fixtureRounds(): [RoundSpec, RoundSpec, RoundSpec, RoundSpec, RoundSpec] {
  const ham: RoundSpec = {
    kind: 'ham_sandwich',
    cutBudget: 1,
    targets: [0.5, 0.5],
    shapes: board(),
    items: [
      item('fig-a', 'topping', 300, 300, 14, { group: 'fig' }),
      item('fig-b', 'topping', 700, 300, 14, { group: 'fig' }),
      item('rosemary-a', 'topping', 300, 700, 14, { group: 'rosemary' }),
      item('rosemary-b', 'topping', 700, 700, 14, { group: 'rosemary' }),
    ],
    parCuts: [{ theta: 0, rho: 0 }],
  };

  const pillars: RoundSpec = {
    kind: 'pillar_split',
    cutBudget: 2,
    targets: [1 / 3, 1 / 3, 1 - 2 / 3],
    shapes: board(),
    items: [item('pillar', 'pillar', 500, 500, 20)],
    parCuts: [
      { theta: 0, rho: -400 / 3 },
      { theta: 0, rho: 400 / 3 },
    ],
  };

  const heirs: RoundSpec = {
    kind: 'unequal_heirs',
    cutBudget: 2,
    targets: [0.5, 0.3, 0.2],
    shapes: board(),
    items: [
      item('crown', 'treasure', 300, 500, 10, { targetPiece: 0 }),
      item('compass', 'treasure', 620, 500, 10, { targetPiece: 1 }),
      item('key', 'treasure', 820, 500, 10, { targetPiece: 2 }),
    ],
    parCuts: [
      { theta: 0, rho: 0 },
      { theta: 0, rho: 240 },
    ],
  };

  const master: RoundSpec = {
    kind: 'master_portion',
    cutBudget: 3,
    targets: [0.25, 0.25, 0.25, 0.25],
    shapes: board(),
    items: [
      item('g1', 'garnish', 300, 300, 10),
      item('g2', 'garnish', 700, 300, 10),
      item('g3', 'garnish', 300, 700, 10),
      item('g4', 'garnish', 700, 700, 10),
      item('egg', 'fragile', 400, 600, 15),
    ],
    parCuts: [
      { theta: 0, rho: 0 },
      { theta: Math.PI / 2, rho: 0 },
      { theta: 0, rho: 500 },
    ],
  };

  const split: RoundSpec = {
    kind: 'reddit_split',
    cutBudget: 1,
    targets: [],
    shapes: board(),
    items: [
      item('t1', 'topping', 300, 300, 14, { group: 'fig' }),
      item('t2', 'treasure', 700, 700, 10),
      item('g', 'garnish', 400, 700, 10),
    ],
    priorCut: { theta: 0.6, rho: 20 },
  };

  return [ham, pillars, heirs, master, split];
}

function fixtureBank(): PackBank {
  const pack: DailyPack = { dayNumber: 1, themeId: 'bakery', rounds: fixtureRounds() };
  return { version: 1, packs: [pack] };
}

function messagesOf(bank: PackBank): string[] {
  return validatePackBank(bank).map((issue) => issue.message);
}

// ---------------------------------------------------------------------------
// Loader
// ---------------------------------------------------------------------------

describe('daily pack loader', () => {
  it('exposes a non-empty bank', () => {
    expect(packCount()).toBeGreaterThan(0);
  });

  it('wraps deterministically after the bank ends', () => {
    const count = packCount();
    const first = getDailyPack(1);
    const wrapped = getDailyPack(1 + count);
    expect(wrapped.themeId).toBe(first.themeId);
    expect(wrapped.rounds).toEqual(first.rounds);
    expect(wrapped.dayNumber).toBe(1 + count);
    expect(getDailyPack(0).themeId).toBe(getDailyPack(count).themeId);
  });

  it('returns a fresh copy carrying the requested day number', () => {
    const a = getDailyPack(3);
    const b = getDailyPack(3);
    expect(b).toEqual(a);
    expect(a.dayNumber).toBe(3);
    a.rounds[0].items.length = 0;
    expect(getDailyPack(3).rounds[0].items.length).toBeGreaterThan(0);
  });

  it('rotates to the weekday theme when the bank is not a multiple of 7', () => {
    const packs: DailyPack[] = Array.from({ length: 10 }, (_, index) => ({
      dayNumber: index + 1,
      themeId: THEME_ORDER[index % 7]!,
      rounds: fixtureRounds(),
    }));
    // Day 11 is a Thursday (bento); plain modulo would land on pack 0 (bakery).
    expect(packIndexForDay(11, packs)).toBe(3);
    // Day 12 is a Friday (archipelago); plain modulo would land on pack 1.
    expect(packIndexForDay(12, packs)).toBe(4);
    // Day 8 is a Monday and pack 7 is already bakery.
    expect(packIndexForDay(8, packs)).toBe(7);
    // Aligned banks keep the plain modulo order.
    expect(packIndexForDay(1, packs)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Theme metadata
// ---------------------------------------------------------------------------

describe('theme metadata', () => {
  it('covers seven themes in Monday-to-Sunday order', () => {
    expect(THEME_ORDER).toHaveLength(7);
    expect(THEME_ORDER.map((id) => THEME_META[id].weekday)).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ]);
    for (const id of THEME_ORDER) {
      expect(THEME_META[id].id).toBe(id);
      expect(THEME_META[id].name.length).toBeGreaterThan(0);
      expect(THEME_META[id].blurb.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Verifier smoke test over the tiny fixture
// ---------------------------------------------------------------------------

describe('validatePackBank', () => {
  it('accepts the hand-checked fixture', () => {
    expect(validatePackBank(fixtureBank())).toEqual([]);
  });

  it('rejects a target set that does not sum to 1', () => {
    const bank = fixtureBank();
    bank.packs[0]!.rounds[2].targets = [0.5, 0.3, 0.3];
    expect(messagesOf(bank).some((message) => message.includes('targets sum'))).toBe(true);
  });

  it('rejects a missing par solution', () => {
    const bank = fixtureBank();
    delete bank.packs[0]!.rounds[0].parCuts;
    expect(messagesOf(bank)).toContain('missing parCuts');
  });

  it('rejects a par solution that re-scores below the gate', () => {
    const bank = fixtureBank();
    bank.packs[0]!.rounds[0].parCuts = [{ theta: 0, rho: 300 }];
    expect(messagesOf(bank).some((message) => message.includes('par re-scores'))).toBe(true);
  });

  it('rejects a self-intersecting board polygon', () => {
    const bank = fixtureBank();
    bank.packs[0]!.rounds[0].shapes = [
      [
        { x: 100, y: 100 },
        { x: 900, y: 900 },
        { x: 900, y: 100 },
        { x: 100, y: 900 },
      ],
    ];
    expect(messagesOf(bank).some((message) => message.includes('not simple'))).toBe(true);
  });

  it('rejects an odd topping group', () => {
    const bank = fixtureBank();
    bank.packs[0]!.rounds[0].items.pop();
    expect(messagesOf(bank).some((message) => message.includes('odd count'))).toBe(true);
  });

  it('rejects an item outside the board', () => {
    const bank = fixtureBank();
    bank.packs[0]!.rounds[3].items[0]!.at = { x: 50, y: 50 };
    expect(messagesOf(bank).some((message) => message.includes('not fully inside'))).toBe(true);
  });

  it('rejects malformed JSON shapes before semantic checks', () => {
    expect(() => parsePackBank({ version: 2 })).toThrow();
    expect(() => parsePackBank(null)).toThrow();
    expect(() => parsePackBank({ version: 1, packs: [] })).toThrow();
  });
});
