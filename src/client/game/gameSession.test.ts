import { describe, expect, it } from 'vitest';
import type { CutLine, Polygon, RoundSpec } from '../../shared/types';
import { cutFromPoints } from '../../shared/geometry/hough';
import { scoreRound } from '../../shared/geometry/scorer';
import { currentRound, resumeSession, sessionReducer, startSession } from './gameSession';

const square: Polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];
const origin = { x: 5, y: 5 };
const cut = (a: { x: number; y: number }, b: { x: number; y: number }): CutLine =>
  cutFromPoints(a, b, origin);

const hamSandwich: RoundSpec = {
  kind: 'ham_sandwich',
  cutBudget: 1,
  targets: [0.5, 0.5],
  shapes: [square],
  items: [],
};
const pillarSplit: RoundSpec = {
  kind: 'pillar_split',
  cutBudget: 2,
  targets: [1 / 3, 1 / 3, 1 / 3],
  shapes: [square],
  items: [{ id: 'p', kind: 'pillar', at: { x: 5, y: 1 }, radius: 0.3 }],
};
const unequalHeirs: RoundSpec = {
  kind: 'unequal_heirs',
  cutBudget: 2,
  targets: [0.5, 0.3, 0.2],
  shapes: [square],
  items: [
    { id: 'crown', kind: 'treasure', at: { x: 2, y: 5 }, radius: 0.3, targetPiece: 0 },
    { id: 'compass', kind: 'treasure', at: { x: 6.5, y: 5 }, radius: 0.3, targetPiece: 1 },
    { id: 'key', kind: 'treasure', at: { x: 9, y: 5 }, radius: 0.3, targetPiece: 2 },
  ],
};
const masterPortion: RoundSpec = {
  kind: 'master_portion',
  cutBudget: 3,
  targets: [0.25, 0.25, 0.25, 0.25],
  shapes: [square],
  items: [
    { id: 'g1', kind: 'garnish', at: { x: 2, y: 2 }, radius: 0.2 },
    { id: 'g2', kind: 'garnish', at: { x: 8, y: 2 }, radius: 0.2 },
    { id: 'g3', kind: 'garnish', at: { x: 2, y: 8 }, radius: 0.2 },
    { id: 'g4', kind: 'garnish', at: { x: 8, y: 8 }, radius: 0.2 },
  ],
};
const prior = { theta: 0.4, rho: 2 };
const redditSplit: RoundSpec = {
  kind: 'reddit_split',
  cutBudget: 1,
  targets: [],
  shapes: [square],
  items: [{ id: 't', kind: 'topping', at: { x: 2, y: 5 }, radius: 0.5 }],
  priorCut: prior,
};

const rounds: RoundSpec[] = [
  hamSandwich,
  pillarSplit,
  unequalHeirs,
  masterPortion,
  redditSplit,
];

const cutsPerRound: CutLine[][] = [
  [cut({ x: 5, y: 0 }, { x: 5, y: 10 })],
  [cut({ x: 0, y: 3 }, { x: 10, y: 3 }), cut({ x: 0, y: 6.5 }, { x: 10, y: 6.5 })],
  [cut({ x: 5, y: 0 }, { x: 5, y: 10 }), cut({ x: 8, y: 0 }, { x: 8, y: 10 })],
  [
    cut({ x: 5, y: 0 }, { x: 5, y: 10 }),
    cut({ x: 0, y: 5 }, { x: 10, y: 5 }),
    cut({ x: 0, y: 0 }, { x: 0, y: 10 }),
  ],
  [prior],
];

describe('game session', () => {
  it('starts on round 1 in playing phase', () => {
    const session = startSession(rounds);
    expect(session.roundIndex).toBe(0);
    expect(session.phase).toBe('playing');
    expect(currentRound(session).kind).toBe('ham_sandwich');
    expect(session.results).toEqual([null, null, null, null, null]);
  });

  it('plays all five rounds through to the end card', () => {
    let session = startSession(rounds);
    for (let round = 0; round < 5; round++) {
      session = sessionReducer(session, {
        type: 'commitRound',
        cuts: cutsPerRound[round]!,
        ...(round === 4 ? { consensusCut: prior } : {}),
      });
      expect(session.phase).toBe('roundReveal');
      expect(session.results[round]).not.toBeNull();
      session = sessionReducer(session, { type: 'nextRound', now: 123456 });
    }
    expect(session.phase).toBe('endCard');
    expect(session.finishedAt).toBe(123456);
    expect(session.composite).toBeGreaterThan(0);
    expect(session.medal.title.length).toBeGreaterThan(0);
  });

  it('ignores commits outside the playing phase', () => {
    let session = startSession(rounds);
    session = sessionReducer(session, { type: 'commitRound', cuts: cutsPerRound[0]! });
    const again = sessionReducer(session, { type: 'commitRound', cuts: cutsPerRound[0]! });
    expect(again).toBe(session);
  });

  it('ignores nextRound outside the reveal phase', () => {
    const session = startSession(rounds);
    expect(sessionReducer(session, { type: 'nextRound' })).toBe(session);
  });

  it('does not advance past the end card', () => {
    let session = startSession(rounds);
    for (let round = 0; round < 5; round++) {
      session = sessionReducer(session, {
        type: 'commitRound',
        cuts: cutsPerRound[round]!,
        ...(round === 4 ? { consensusCut: prior } : {}),
      });
      session = sessionReducer(session, { type: 'nextRound' });
    }
    const after = sessionReducer(session, { type: 'nextRound' });
    expect(after).toBe(session);
  });
});

describe('resumeSession', () => {
  it('resumes at the first unlocked round', () => {
    const first = scoreRound(hamSandwich, cutsPerRound[0]!, { roundIndex: 0 });
    const session = resumeSession(rounds, [first, null, null, null, null]);
    expect(session.roundIndex).toBe(1);
    expect(session.phase).toBe('playing');
    expect(session.composite).toBeCloseTo(first.roundScore, 9);
  });

  it('goes straight to the end card when every round is locked', () => {
    const locked = rounds.map((spec, index) =>
      scoreRound(spec, cutsPerRound[index]!, {
        roundIndex: index,
        ...(index === 4 ? { consensusCut: prior } : {}),
      })
    );
    const session = resumeSession(rounds, locked);
    expect(session.phase).toBe('endCard');
    expect(session.roundIndex).toBe(4);
    expect(session.composite).toBeGreaterThan(0);
  });
});
