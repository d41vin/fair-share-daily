/**
 * Deterministic demo subreddit seeder.
 *
 * A moderator clicks the "Seed Demo Subreddit" menu item once and gets a
 * believable archive: five daily posts (days N-4..N), two community puzzles,
 * multi-modal crowd heatmaps built from the real solver, a sample
 * leaderboard and one spoiler-free sample comment.
 *
 * Everything is driven by a fixed-seed mulberry32 PRNG, so the same seed
 * produces the same cuts and bins on every run. Every created item is
 * marked `isSeededDemo` so `resetDemo` can purge demo data without touching
 * real posts. Idempotency is the `meta:demo_seeded` marker.
 */
import type { JsonObject, T3 } from '@devvit/web/shared';
import { THEME_META } from '../../shared/data/themes';
import { normalizeCut, toHoughBin } from '../../shared/geometry/hough';
import { solveRound } from '../../shared/geometry/solver';
import { boardRadius } from '../../shared/geometry/scorer';
import { mulberry32, type Rng } from '../../shared/rng';
import type { CutLine, DailyPack, RoundSpec, ThemeId } from '../../shared/types';
import { validateUgcSpec } from '../../shared/ugc';
import type { RedisStore, UgcSpec } from './redisStore';

export const DEMO_SEED = 20261208;

const DEMO_DAILY_COUNT = 5;
/** Simulated players per round. */
const DEMO_CROWD_SIZE = 48;
/** How many of those players aim near a solver strategy (the rest are a messy tail). */
const DEMO_SKILLED_CROWD = 34;
const MAX_STRATEGIES = 3;
const MAX_ARCHIVE_SCAN = 1000;

// ---------------------------------------------------------------------------
// Boundaries
// ---------------------------------------------------------------------------

/** The slice of the Reddit client the seeder needs. */
export interface DemoReddit {
  submitCustomPost(options: {
    subredditName: string;
    title: string;
    entry?: string;
    postData?: JsonObject;
    textFallback?: { text: string };
  }): Promise<{ id: T3; url: string }>;
  submitComment(options: {
    id: T3;
    text: string;
    runAs?: 'USER' | 'APP';
  }): Promise<{ id?: string }>;
}

export type DemoSeederDeps = {
  store: RedisStore;
  context: { subredditName: string };
  reddit: DemoReddit;
  now: () => number;
  getDailyPack: (dayNumber: number) => DailyPack;
};

export type DemoSeedOutcome = {
  alreadySeeded: boolean;
  dailyPosts: number;
  ugcPosts: number;
  /** Hough bin increments written across all simulated rounds. */
  heatmapCuts: number;
  leaderboardEntries: number;
  sampleComment: boolean;
  failures: string[];
};

export type DemoResetDeps = { store: RedisStore };

export type DemoResetOutcome = {
  postsPurged: number;
};

// ---------------------------------------------------------------------------
// Sample cast
// ---------------------------------------------------------------------------

export type DemoPlayer = {
  id: string;
  username: string;
  /** Typical composite score for the sample leaderboard. */
  composite: number;
};

/** Clearly-labelled playtest handles. `demo:` ids cannot collide with real Reddit ids. */
export const DEMO_PLAYERS: readonly DemoPlayer[] = [
  { id: 'demo:playtest_carver_01', username: 'playtest_carver_01', composite: 97.9 },
  { id: 'demo:playtest_carver_02', username: 'playtest_carver_02', composite: 96.4 },
  { id: 'demo:playtest_carver_03', username: 'playtest_carver_03', composite: 95.1 },
  { id: 'demo:playtest_carver_04', username: 'playtest_carver_04', composite: 93.8 },
  { id: 'demo:playtest_carver_05', username: 'playtest_carver_05', composite: 92.2 },
  { id: 'demo:playtest_carver_06', username: 'playtest_carver_06', composite: 90.6 },
  { id: 'demo:playtest_carver_07', username: 'playtest_carver_07', composite: 88.9 },
  { id: 'demo:playtest_carver_08', username: 'playtest_carver_08', composite: 86.3 },
  { id: 'demo:playtest_carver_09', username: 'playtest_carver_09', composite: 83.7 },
  { id: 'demo:playtest_carver_10', username: 'playtest_carver_10', composite: 79.4 },
];

export const DEMO_USER_IDS: readonly string[] = DEMO_PLAYERS.map((player) => player.id);

// ---------------------------------------------------------------------------
// Hand-authored community puzzles (validated before they are posted)
// ---------------------------------------------------------------------------

const DEMO_SQUARE = [
  { x: 120, y: 120 },
  { x: 880, y: 120 },
  { x: 880, y: 880 },
  { x: 120, y: 880 },
];

type DemoUgcPuzzle = {
  title: string;
  themeId: ThemeId;
  round: RoundSpec;
};

const DEMO_UGC_PUZZLES: readonly DemoUgcPuzzle[] = [
  {
    title: 'The Impossible Croissant',
    themeId: 'bakery',
    round: {
      kind: 'ham_sandwich',
      cutBudget: 1,
      targets: [0.5, 0.5],
      shapes: [DEMO_SQUARE],
      items: [
        { id: 'fig-a', kind: 'topping', at: { x: 340, y: 340 }, radius: 34, group: 'fig' },
        { id: 'fig-b', kind: 'topping', at: { x: 660, y: 660 }, radius: 34, group: 'fig' },
        { id: 'sprig-a', kind: 'topping', at: { x: 660, y: 340 }, radius: 28, group: 'sprig' },
        { id: 'sprig-b', kind: 'topping', at: { x: 340, y: 660 }, radius: 28, group: 'sprig' },
      ],
    },
  },
  {
    title: 'Twin-Pillar Courtyard',
    themeId: 'blueprints',
    round: {
      kind: 'pillar_split',
      cutBudget: 2,
      targets: [1 / 3, 1 / 3, 1 / 3],
      shapes: [DEMO_SQUARE],
      items: [
        { id: 'pillar-a', kind: 'pillar', at: { x: 300, y: 500 }, radius: 30 },
        { id: 'pillar-b', kind: 'pillar', at: { x: 700, y: 500 }, radius: 30 },
      ],
    },
  },
];

// ---------------------------------------------------------------------------
// Deterministic sampling helpers
// ---------------------------------------------------------------------------

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Box-Muller, deterministic for a given rng stream. */
function gaussian(rng: Rng): number {
  const u = Math.max(rng(), 1e-9);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function jitterCut(rng: Rng, cut: CutLine, radius: number, spread: number): CutLine {
  return normalizeCut({
    theta: cut.theta + gaussian(rng) * 0.03 * spread,
    rho: clamp(cut.rho + gaussian(rng) * radius * 0.04 * spread, -radius, radius),
  });
}

/** Pick a strategy with a long-tail preference: best is most likely. */
function strategyIndex(rng: Rng, count: number): number {
  const weights = [0.55, 0.3, 0.15];
  const roll = rng();
  let acc = 0;
  for (let index = 0; index < count; index++) {
    acc += weights[index] ?? 0.1;
    if (roll <= acc) return index;
  }
  return count - 1;
}

/** Real solver strategies for a round, with a safe deterministic fallback. */
function strategiesFor(round: RoundSpec): CutLine[][] {
  try {
    const solved = solveRound(round, { restarts: 3, maxEvals: 150, seed: DEMO_SEED });
    const strategies = solved.strategies
      .slice(0, MAX_STRATEGIES)
      .map((candidate) => candidate.cuts);
    if (strategies.length > 0) return strategies;
    return [solved.best.cuts];
  } catch {
    if (round.parCuts !== undefined && round.parCuts.length > 0) return [round.parCuts];
    if (round.priorCut !== undefined) return [[round.priorCut]];
    return [];
  }
}

function sampleCuts(
  rng: Rng,
  round: RoundSpec,
  strategies: readonly CutLine[][],
  radius: number,
  skilled: boolean
): CutLine[] {
  const budget = Math.max(1, round.cutBudget);

  if (skilled && strategies.length > 0) {
    const base = strategies[strategyIndex(rng, strategies.length)];
    if (base !== undefined) {
      return base.slice(0, budget).map((cut) => jitterCut(rng, cut, radius, 1));
    }
  }

  // Imperfect tail: half sloppy near a real strategy, half fully random.
  if (strategies.length > 0 && rng() < 0.5) {
    const index = Math.min(strategies.length - 1, Math.floor(rng() * strategies.length));
    const base = strategies[index];
    if (base !== undefined) {
      return base.slice(0, budget).map((cut) => jitterCut(rng, cut, radius, 4));
    }
  }

  return Array.from({ length: budget }, () =>
    normalizeCut({ theta: rng() * Math.PI, rho: (rng() * 2 - 1) * radius * 0.6 })
  );
}

// ---------------------------------------------------------------------------
// Seeding steps
// ---------------------------------------------------------------------------

async function seedProfiles(deps: DemoSeederDeps, latestDay: number): Promise<void> {
  for (let index = 0; index < DEMO_PLAYERS.length; index++) {
    const player = DEMO_PLAYERS[index];
    if (player === undefined) continue;
    const days = 12 + DEMO_PLAYERS.length - index;
    await deps.store.saveProfile(player.id, {
      username: player.username,
      streak: DEMO_PLAYERS.length - index,
      bestStreak: DEMO_PLAYERS.length - index + 4,
      lastDayPlayed: latestDay,
      totalDays: days,
      sumScore: Math.round(player.composite * days * 10) / 10,
      flairOptIn: false,
      subscribed: true,
    });
  }
}

async function seedRoundHeatmap(
  deps: DemoSeederDeps,
  rng: Rng,
  postId: T3,
  roundNumber: number,
  round: RoundSpec
): Promise<number> {
  const radius = boardRadius(round);
  const strategies = strategiesFor(round);
  let increments = 0;
  for (let player = 0; player < DEMO_CROWD_SIZE; player++) {
    const cuts = sampleCuts(rng, round, strategies, radius, player < DEMO_SKILLED_CROWD);
    const binKeys = cuts.map((cut) => toHoughBin(cut, radius).key);
    await deps.store.incrementHeatmap(postId, roundNumber, binKeys);
    increments += binKeys.length;
  }
  return increments;
}

async function seedPostHeatmaps(
  deps: DemoSeederDeps,
  rng: Rng,
  postId: T3,
  rounds: readonly RoundSpec[],
  label: string,
  failures: string[]
): Promise<number> {
  let increments = 0;
  for (let index = 0; index < rounds.length; index++) {
    const round = rounds[index];
    if (round === undefined) continue;
    try {
      increments += await seedRoundHeatmap(deps, rng, postId, index + 1, round);
    } catch (error) {
      failures.push(`${label} round ${index + 1}: ${errorMessage(error)}`);
    }
  }
  return increments;
}

async function seedLeaderboard(
  deps: DemoSeederDeps,
  rng: Rng,
  postId: T3
): Promise<number> {
  for (const player of DEMO_PLAYERS) {
    const composite = Math.round((player.composite - rng() * 0.8) * 10) / 10;
    await deps.store.addScore(postId, player.id, composite, 0);
  }
  return DEMO_PLAYERS.length;
}

function sampleComment(day: number): string {
  return [
    `Sample score card · Fair Share #${day} · 96.4/100 (Precision Artisan)`,
    'Sliced by u/playtest_carver_01 · seeded demo data, not a real player',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

export async function seedDemo(deps: DemoSeederDeps): Promise<DemoSeedOutcome> {
  const outcome: DemoSeedOutcome = {
    alreadySeeded: false,
    dailyPosts: 0,
    ugcPosts: 0,
    heatmapCuts: 0,
    leaderboardEntries: 0,
    sampleComment: false,
    failures: [],
  };

  if (await deps.store.getDemoSeeded()) {
    outcome.alreadySeeded = true;
    return outcome;
  }

  const rng = mulberry32(DEMO_SEED);
  const counter = await deps.store.getDayCounter();
  const latestDay = Math.max(counter, DEMO_DAILY_COUNT);
  const firstDay = latestDay - DEMO_DAILY_COUNT + 1;

  await seedProfiles(deps, latestDay);

  let mainPostId: T3 | undefined;
  for (let day = firstDay; day <= latestDay; day++) {
    try {
      const pack = deps.getDailyPack(day);
      const isToday = day === latestDay;
      const title = `Fair Share #${day} · ${THEME_META[pack.themeId].name}${
        isToday ? " · Today's Cut" : ''
      }`;
      const post = await deps.reddit.submitCustomPost({
        subredditName: deps.context.subredditName,
        title,
        entry: 'default',
        postData: {
          kind: 'daily',
          dayNumber: day,
          packId: `daily:${day}`,
          themeId: pack.themeId,
        },
        textFallback: {
          text: `${title} — a five-round tabletop slicing puzzle. Open on Reddit to play.`,
        },
      });
      await deps.store.savePostMeta(post.id, {
        kind: 'daily',
        dayNumber: day,
        packId: `daily:${day}`,
        themeId: pack.themeId,
        title,
        author: 'Fair Share',
        createdAt: deps.now() + day,
        playCount: DEMO_CROWD_SIZE,
        isSeededDemo: true,
      });
      await deps.store.addDailyArchive(post.id, day);
      outcome.heatmapCuts += await seedPostHeatmaps(
        deps,
        rng,
        post.id,
        pack.rounds,
        `daily #${day}`,
        outcome.failures
      );
      outcome.leaderboardEntries += await seedLeaderboard(deps, rng, post.id);
      outcome.dailyPosts += 1;
      if (isToday) mainPostId = post.id;
    } catch (error) {
      outcome.failures.push(`daily #${day}: ${errorMessage(error)}`);
    }
  }

  for (let index = 0; index < DEMO_UGC_PUZZLES.length; index++) {
    const puzzle = DEMO_UGC_PUZZLES[index];
    if (puzzle === undefined) continue;
    try {
      const validation = validateUgcSpec(puzzle.round);
      if (!validation.ok) {
        outcome.failures.push(`ugc "${puzzle.title}": ${validation.errors.join(' ')}`);
        continue;
      }
      const ugcId = `demo:ugc:${index + 1}`;
      const creator = DEMO_PLAYERS[0];
      const post = await deps.reddit.submitCustomPost({
        subredditName: deps.context.subredditName,
        title: `[Community Cut] ${puzzle.title}`,
        entry: 'default',
        postData: { kind: 'ugc', ugcId, themeId: puzzle.themeId },
        textFallback: {
          text: `${puzzle.title} — a community slicing puzzle. Open on Reddit to play.`,
        },
      });
      await deps.store.savePostMeta(post.id, {
        kind: 'ugc',
        packId: ugcId,
        themeId: puzzle.themeId,
        title: `[Community Cut] ${puzzle.title}`,
        author: creator?.username ?? 'Fair Share',
        createdAt: deps.now() + index,
        playCount: DEMO_CROWD_SIZE,
        isSeededDemo: true,
      });
      const spec: UgcSpec = {
        ugcId,
        title: puzzle.title,
        themeId: puzzle.themeId,
        round: puzzle.round,
        creatorUserId: creator?.id ?? 'demo:creator',
        createdAt: deps.now() + index,
      };
      const parCut = puzzle.round.parCuts?.[0];
      if (parCut !== undefined) spec.parCut = parCut;
      await deps.store.saveUgcSpec(post.id, spec);
      await deps.store.addUgcArchive(post.id, deps.now() + index);
      outcome.heatmapCuts += await seedPostHeatmaps(
        deps,
        rng,
        post.id,
        [puzzle.round],
        `ugc "${puzzle.title}"`,
        outcome.failures
      );
      outcome.leaderboardEntries += await seedLeaderboard(deps, rng, post.id);
      outcome.ugcPosts += 1;
    } catch (error) {
      outcome.failures.push(`ugc "${puzzle.title}": ${errorMessage(error)}`);
    }
  }

  if (mainPostId !== undefined) {
    try {
      await deps.reddit.submitComment({
        id: mainPostId,
        text: sampleComment(latestDay),
        runAs: 'APP',
      });
      outcome.sampleComment = true;
    } catch (error) {
      outcome.failures.push(`sample comment: ${errorMessage(error)}`);
    }
  }

  // A completely failed run stays unmarked so a plain retry works. Partial
  // runs are marked; the moderator can Reset Demo and seed again.
  if (outcome.dailyPosts + outcome.ugcPosts > 0) {
    if (counter < latestDay) await deps.store.setDayCounter(latestDay);
    await deps.store.markDemoSeeded();
  }

  return outcome;
}

export async function resetDemo(deps: DemoResetDeps): Promise<DemoResetOutcome> {
  const dailyIds = await deps.store.getDailyArchive(MAX_ARCHIVE_SCAN);
  const ugcIds = await deps.store.getUgcArchive(MAX_ARCHIVE_SCAN);
  const seen = new Set<string>([...dailyIds, ...ugcIds]);
  let postsPurged = 0;
  for (const postId of seen) {
    const meta = await deps.store.getPostMeta(postId);
    if (meta?.isSeededDemo !== true) continue;
    await deps.store.purgePost(postId);
    postsPurged += 1;
  }
  await deps.store.purgeDemoState([...DEMO_USER_IDS]);
  return { postsPurged };
}
