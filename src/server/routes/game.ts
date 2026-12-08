/**
 * Player-facing game API: bootstrap, round submission, daily completion,
 * guest-run sync and the archive drawer.
 *
 * Every score is recomputed on the server with the shared scorer. Client
 * submitted scores are never trusted.
 */
import type { JsonObject, T2, T3 } from '@devvit/web/shared';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import { angleFamily, binCenter, toHoughBin } from '../../shared/geometry/hough';
import {
  boardRadius,
  medalFor,
  scoreRound,
  type ScoreOptions,
  type ScoredRound,
} from '../../shared/geometry/scorer';
import type {
  BoardItem,
  CutLine,
  DailyPack,
  Polygon,
  RoundKind,
  RoundSpec,
  ThemeId,
} from '../../shared/types';
import type { FlairReddit } from '../services/flairService';
import { syncUserFlair } from '../services/flairService';
import {
  isThemeId,
  nextProfileAfterCasual,
  nextProfileAfterDaily,
  round1,
  type LockedRound,
  type PlayRecord,
  type PostMeta,
  type RedisStore,
} from '../services/redisStore';

// ---------------------------------------------------------------------------
// Request context
// ---------------------------------------------------------------------------

/**
 * Same shape as the platform `PostData` (a JSON object) but re-declared here
 * because `@devvit/shared` does not re-export the alias.
 */
export type PostData = JsonObject;

/**
 * The request-scoped values routes need. The real Devvit `context` object
 * satisfies this structurally; tests pass a plain object.
 */
export type RequestContext = {
  postId: T3 | undefined;
  userId: T2 | undefined;
  username: string | undefined;
  subredditName: string;
  postData: PostData | undefined;
};

export type GameDeps = {
  store: RedisStore;
  context: RequestContext;
  now: () => number;
  /** Flair is optional so unit tests can omit the Reddit boundary. */
  flair?: FlairReddit;
};

// ---------------------------------------------------------------------------
// Themes & fallback pack
// ---------------------------------------------------------------------------

export const THEME_LABELS: Record<ThemeId, string> = {
  bakery: 'Artisan Bakery',
  blueprints: 'Studio Blueprints',
  'stained-glass': 'Stained Glass',
  bento: 'Bento Craft',
  archipelago: 'Archipelago Maps',
  quilt: 'Patchwork Quilt',
  botanical: 'Botanical Studies',
};

const THEME_ORDER: readonly ThemeId[] = [
  'bakery',
  'blueprints',
  'stained-glass',
  'bento',
  'archipelago',
  'quilt',
  'botanical',
];

export function themeLabel(themeId: ThemeId | undefined): string {
  return themeId === undefined ? 'Tabletop Edition' : THEME_LABELS[themeId];
}

const BOARD: Polygon = [
  { x: 0, y: 0 },
  { x: 1000, y: 0 },
  { x: 1000, y: 1000 },
  { x: 0, y: 1000 },
];

/**
 * Deterministic placeholder pack used until the solver-generated
 * `src/shared/data/dailyPacks.json` bank lands. Same day number always yields
 * the same pack so posts and bootstrap stay in sync.
 */
export function fallbackDailyPack(dayNumber: number): DailyPack {
  const themeId = THEME_ORDER[dayNumber % THEME_ORDER.length] ?? 'bakery';
  const rounds: [RoundSpec, RoundSpec, RoundSpec, RoundSpec, RoundSpec] = [
    {
      kind: 'ham_sandwich',
      cutBudget: 1,
      targets: [0.5, 0.5],
      shapes: [BOARD],
      items: [
        { id: 'fig-a', kind: 'topping', at: { x: 250, y: 250 }, radius: 36, group: 'fig' },
        { id: 'fig-b', kind: 'topping', at: { x: 750, y: 750 }, radius: 36, group: 'fig' },
        {
          id: 'rosemary-a',
          kind: 'topping',
          at: { x: 250, y: 750 },
          radius: 32,
          group: 'rosemary',
        },
        {
          id: 'rosemary-b',
          kind: 'topping',
          at: { x: 750, y: 250 },
          radius: 32,
          group: 'rosemary',
        },
      ],
      parCuts: [{ theta: 0, rho: 0 }],
    },
    {
      kind: 'pillar_split',
      cutBudget: 2,
      targets: [1 / 3, 1 / 3, 1 / 3],
      shapes: [BOARD],
      items: [{ id: 'pillar', kind: 'pillar', at: { x: 500, y: 500 }, radius: 40 }],
      parCuts: [
        { theta: Math.PI / 2, rho: -166.67 },
        { theta: Math.PI / 2, rho: 166.67 },
      ],
    },
    {
      kind: 'unequal_heirs',
      cutBudget: 2,
      targets: [0.5, 0.3, 0.2],
      shapes: [BOARD],
      items: [
        {
          id: 'crown',
          kind: 'treasure',
          at: { x: 250, y: 500 },
          radius: 26,
          targetPiece: 0,
        },
        {
          id: 'compass',
          kind: 'treasure',
          at: { x: 650, y: 500 },
          radius: 26,
          targetPiece: 1,
        },
        { id: 'key', kind: 'treasure', at: { x: 900, y: 500 }, radius: 26, targetPiece: 2 },
      ],
      parCuts: [
        { theta: 0, rho: 0 },
        { theta: 0, rho: 300 },
      ],
    },
    {
      kind: 'master_portion',
      cutBudget: 3,
      targets: [0.25, 0.25, 0.25, 0.25],
      shapes: [BOARD],
      items: [
        { id: 'g1', kind: 'garnish', at: { x: 250, y: 250 }, radius: 24 },
        { id: 'g2', kind: 'garnish', at: { x: 750, y: 250 }, radius: 24 },
        { id: 'g3', kind: 'garnish', at: { x: 250, y: 750 }, radius: 24 },
        { id: 'g4', kind: 'garnish', at: { x: 750, y: 750 }, radius: 24 },
      ],
      parCuts: [
        { theta: 0, rho: 0 },
        { theta: Math.PI / 2, rho: 0 },
        { theta: 0, rho: -500 },
      ],
    },
    {
      kind: 'reddit_split',
      cutBudget: 1,
      targets: [],
      shapes: [BOARD],
      items: [],
      priorCut: { theta: Math.PI / 2, rho: 0 },
    },
  ];
  return { dayNumber, themeId, rounds };
}

// ---------------------------------------------------------------------------
// Post resolution
// ---------------------------------------------------------------------------

export type PostView = {
  postId: T3;
  meta: PostMeta;
  rounds: RoundSpec[];
};

function readPostDataNumber(data: PostData | undefined, field: string): number | undefined {
  const value = data?.[field];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function readPostDataString(data: PostData | undefined, field: string): string | undefined {
  const value = data?.[field];
  return typeof value === 'string' ? value : undefined;
}

async function resolvePostMeta(deps: GameDeps, postId: T3): Promise<PostMeta> {
  const stored = await deps.store.getPostMeta(postId);
  if (stored !== undefined) return stored;
  const data = deps.context.postData;
  const kind = readPostDataString(data, 'kind') === 'ugc' ? 'ugc' : 'daily';
  const dayNumber = readPostDataNumber(data, 'dayNumber') ?? 1;
  const themeRaw = readPostDataString(data, 'themeId');
  const meta: PostMeta = {
    kind,
    title: kind === 'ugc' ? 'Community Cut' : `Fair Share #${dayNumber}`,
    createdAt: deps.now(),
    playCount: 0,
    isSeededDemo: false,
  };
  if (kind === 'daily') meta.dayNumber = dayNumber;
  if (themeRaw !== undefined && isThemeId(themeRaw)) meta.themeId = themeRaw;
  const packId = readPostDataString(data, 'packId');
  if (packId !== undefined) meta.packId = packId;
  return meta;
}

async function resolveRounds(
  deps: GameDeps,
  postId: T3,
  meta: PostMeta
): Promise<RoundSpec[]> {
  if (meta.kind === 'ugc') {
    const spec = await deps.store.getUgcSpec(postId);
    return spec !== undefined ? [spec.round] : [];
  }
  const pack = fallbackDailyPack(meta.dayNumber ?? 1);
  return [...pack.rounds];
}

export async function loadPostView(deps: GameDeps): Promise<PostView | undefined> {
  const postId = deps.context.postId;
  if (postId === undefined) return undefined;
  const meta = await resolvePostMeta(deps, postId);
  const rounds = await resolveRounds(deps, postId, meta);
  if (rounds.length === 0) return undefined;
  return { postId, meta, rounds };
}

// ---------------------------------------------------------------------------
// Public round payload (never leaks hidden par cuts)
// ---------------------------------------------------------------------------

export type PublicRound = {
  kind: RoundKind;
  cutBudget: number;
  targets: number[];
  shapes: Polygon[];
  items: BoardItem[];
  priorCut?: CutLine;
};

export function toPublicRound(round: RoundSpec): PublicRound {
  const publicRound: PublicRound = {
    kind: round.kind,
    cutBudget: round.cutBudget,
    targets: [...round.targets],
    shapes: round.shapes.map((shape) => shape.map((point) => ({ ...point }))),
    items: round.items.map((item) => ({ ...item, at: { ...item.at } })),
  };
  if (round.priorCut !== undefined) publicRound.priorCut = round.priorCut;
  return publicRound;
}

export function parCutsFor(round: RoundSpec): CutLine[] {
  if (round.parCuts !== undefined && round.parCuts.length > 0) return round.parCuts;
  return round.priorCut !== undefined ? [round.priorCut] : [];
}

// ---------------------------------------------------------------------------
// Crowd heatmap helpers
// ---------------------------------------------------------------------------

export type CrowdCluster = {
  key: string;
  label: string;
  share: number;
  count: number;
  theta: number;
  rho: number;
};

export type CrowdConsensus = {
  theta: number;
  rho: number;
  totalWeight: number;
  splitVerdict: boolean;
  hasData: boolean;
};

export type HeatmapSummary = {
  totalCuts: number;
  topBins: { key: string; count: number; label: string }[];
  consensus: CrowdConsensus;
};

type BinEntry = { key: string; theta: number; rho: number; count: number };

function signedAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI / 2) d -= Math.PI;
  while (d < -Math.PI / 2) d += Math.PI;
  return d;
}

function binEntries(bins: Record<string, number>, radius: number): BinEntry[] {
  const entries: BinEntry[] = [];
  for (const key of Object.keys(bins)) {
    const count = bins[key];
    if (count === undefined || count <= 0) continue;
    const parts = key.split(':');
    const t = Number(parts[0]);
    const r = Number(parts[1]);
    if (!Number.isInteger(t) || !Number.isInteger(r)) continue;
    const center = binCenter(t, r, radius);
    entries.push({ key, theta: center.theta, rho: center.rho, count });
  }
  entries.sort((a, b) => b.count - a.count);
  return entries;
}

function weightedMedian(values: { value: number; weight: number }[]): number {
  const sorted = [...values].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, entry) => sum + entry.weight, 0);
  if (total === 0) return 0;
  let accumulated = 0;
  for (const entry of sorted) {
    accumulated += entry.weight;
    if (accumulated >= total / 2) return entry.value;
  }
  return sorted[sorted.length - 1]?.value ?? 0;
}

const PRIOR_WEIGHT = 6;

/** Weighted circular mean orientation + weighted median offset. */
export function computeCrowdConsensus(
  bins: Record<string, number>,
  priorCut: CutLine | undefined,
  radius: number
): CrowdConsensus {
  const entries = binEntries(bins, radius);
  if (entries.length === 0 && priorCut === undefined) {
    return { theta: 0, rho: 0, totalWeight: 0, splitVerdict: false, hasData: false };
  }
  let cos2 = 0;
  let sin2 = 0;
  let weight = 0;
  for (const entry of entries) {
    cos2 += entry.count * Math.cos(2 * entry.theta);
    sin2 += entry.count * Math.sin(2 * entry.theta);
    weight += entry.count;
  }
  if (priorCut !== undefined) {
    cos2 += PRIOR_WEIGHT * Math.cos(2 * priorCut.theta);
    sin2 += PRIOR_WEIGHT * Math.sin(2 * priorCut.theta);
    weight += PRIOR_WEIGHT;
  }
  const rawTheta = Math.atan2(sin2, cos2) / 2;
  const theta = ((rawTheta % Math.PI) + Math.PI) % Math.PI;

  const projections: { value: number; weight: number }[] = [];
  for (const entry of entries) {
    const aligned = Math.cos(signedAngleDiff(entry.theta, theta)) >= 0 ? 1 : -1;
    projections.push({ value: aligned * entry.rho, weight: entry.count });
  }
  if (priorCut !== undefined) {
    const aligned = Math.cos(signedAngleDiff(priorCut.theta, theta)) >= 0 ? 1 : -1;
    projections.push({ value: aligned * priorCut.rho, weight: PRIOR_WEIGHT });
  }
  const rho = weightedMedian(projections);

  const totalCuts = entries.reduce((sum, entry) => sum + entry.count, 0);
  let opposing = 0;
  for (const entry of entries) {
    if (Math.abs(signedAngleDiff(entry.theta, theta)) > Math.PI / 4) {
      opposing += entry.count;
    }
  }
  return {
    theta,
    rho,
    totalWeight: weight,
    splitVerdict: totalCuts > 0 && opposing / totalCuts > 0.3,
    hasData: true,
  };
}

/** Top distinct strategy clusters, labelled with a human angle family. */
export function clusterBins(bins: Record<string, number>, radius: number): CrowdCluster[] {
  const entries = binEntries(bins, radius);
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  if (total === 0) return [];
  const picked: BinEntry[] = [];
  for (const entry of entries) {
    if (picked.length >= 3) break;
    const distinct = picked.every((other) => {
      const angleDiff = Math.abs(signedAngleDiff(entry.theta, other.theta));
      const rhoDiff = Math.abs(entry.rho - other.rho) / (radius || 1);
      return angleDiff >= (20 * Math.PI) / 180 || rhoDiff >= 0.25;
    });
    if (distinct) picked.push(entry);
  }
  return picked.map((entry) => ({
    key: entry.key,
    label: angleFamily(entry.theta),
    share: entry.count / total,
    count: entry.count,
    theta: entry.theta,
    rho: entry.rho,
  }));
}

export function summarizeHeatmap(
  bins: Record<string, number>,
  priorCut: CutLine | undefined,
  radius: number
): HeatmapSummary {
  const clusters = clusterBins(bins, radius);
  return {
    totalCuts: Object.values(bins).reduce((sum, count) => sum + count, 0),
    topBins: clusters.map((cluster) => ({
      key: cluster.key,
      count: cluster.count,
      label: cluster.label,
    })),
    consensus: computeCrowdConsensus(bins, priorCut, radius),
  };
}

// ---------------------------------------------------------------------------
// Response payloads
// ---------------------------------------------------------------------------

export type LockedRoundView = {
  roundIndex: number;
  roundScore: number;
  cuts: CutLine[];
  parCuts: CutLine[];
};

export type UserState = {
  isLoggedIn: boolean;
  username: string | null;
  streak: number;
  bestStreak: number;
  completedRounds: number;
  lockedResults: LockedRoundView[];
  flairOptIn: boolean;
  subscribed: boolean;
  completed: boolean;
  compositeScore: number | null;
};

export type BootstrapResponse = {
  postId: string;
  postMeta: {
    kind: 'daily' | 'ugc';
    dayNumber: number | null;
    themeId: ThemeId | null;
    title: string;
    playCount: number;
    isSeededDemo: boolean;
  };
  puzzlePack: { kind: 'daily' | 'ugc'; rounds: PublicRound[] };
  userState: UserState;
  inlinePreview: {
    heatmap: HeatmapSummary | null;
    topPlayers: string[];
  };
};

export type SubmitRoundResponse = {
  roundIndex: number;
  roundScore: number;
  areaScore: number;
  constraintScore: number;
  pieces: Polygon[];
  constraintsMet: boolean;
  notes: string[];
  parCuts: CutLine[];
  heatmapBins: Record<string, number>;
  clusters: CrowdCluster[];
  crowdConsensus: CrowdConsensus;
  percentile: number | null;
  /** True when this request incremented the crowd heatmap. */
  recorded: boolean;
  /** True when the round is locked for this player after this request. */
  locked: boolean;
};

export type LeaderboardPlayer = {
  rank: number;
  userId: string;
  username: string;
  score: number;
};

export type CompleteDailyResponse = {
  compositeScore: number;
  medal: { title: string; icon: string };
  rank: number | null;
  totalPlayers: number;
  percentile: number;
  streak: number;
  bestStreak: number;
  leaderboardTop10: LeaderboardPlayer[];
};

export type ArchiveEntry = {
  postId: string;
  kind: 'daily' | 'ugc';
  title: string;
  themeId: ThemeId | null;
  dayNumber: number | null;
  playCount: number;
  completed: boolean;
  createdAt: number;
};

export type ArchiveResponse = {
  daily: ArchiveEntry[];
  ugc: ArchiveEntry[];
};

// ---------------------------------------------------------------------------
// Body validation
// ---------------------------------------------------------------------------

const cutLineSchema = z.object({ theta: z.number(), rho: z.number() });

const submitRoundSchema = z.object({
  roundIndex: z.number().int().min(0).max(4),
  cuts: z.array(cutLineSchema).min(1).max(3),
  isPractice: z.boolean().optional(),
});

const syncGuestRunSchema = z.object({
  postId: z.string().optional(),
  rounds: z
    .array(
      z.object({
        roundIndex: z.number().int().min(0).max(4),
        cuts: z.array(cutLineSchema).min(1).max(3),
      })
    )
    .min(1),
});

type ParsedBody<T> = { ok: true; value: T } | { ok: false; error: string };

async function readJson<T>(c: Context, schema: z.ZodType<T>): Promise<ParsedBody<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return { ok: false, error: 'Request body must be valid JSON.' };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue !== undefined && issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
    return { ok: false, error: `${path}${issue?.message ?? 'Invalid request body.'}` };
  }
  return { ok: true, value: parsed.data };
}

export function validateCuts(cuts: CutLine[], budget: number): string | undefined {
  if (cuts.length === 0) return 'Make at least one cut.';
  if (cuts.length > budget) {
    return `This round allows ${budget} cut${budget === 1 ? '' : 's'}.`;
  }
  for (const cut of cuts) {
    if (!Number.isFinite(cut.theta) || !Number.isFinite(cut.rho)) {
      return 'Cut coordinates must be finite numbers.';
    }
  }
  return undefined;
}

function scoreSafely(
  round: RoundSpec,
  cuts: CutLine[],
  options: ScoreOptions
): ScoredRound | undefined {
  try {
    return scoreRound(round, cuts, options);
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Round recording (shared by submit-round and sync-guest-run)
// ---------------------------------------------------------------------------

type RecordRoundOutcome =
  | { ok: true; response: SubmitRoundResponse }
  | { ok: false; error: string; notes?: string[] };

async function recordRound(
  deps: GameDeps,
  view: PostView,
  input: { roundIndex: number; cuts: CutLine[]; isPractice: boolean }
): Promise<RecordRoundOutcome> {
  const round = view.rounds[input.roundIndex];
  if (round === undefined) {
    return { ok: false, error: 'That round does not exist on this post.' };
  }
  const cutError = validateCuts(input.cuts, round.cutBudget);
  if (cutError !== undefined) return { ok: false, error: cutError };

  const radius = boardRadius(round);
  const binsBefore = await deps.store.getHeatmap(view.postId, input.roundIndex + 1);
  const consensusBefore = computeCrowdConsensus(binsBefore, round.priorCut, radius);
  const options: ScoreOptions = { roundIndex: input.roundIndex };
  if (round.kind === 'reddit_split' && consensusBefore.hasData) {
    options.consensusCut = { theta: consensusBefore.theta, rho: consensusBefore.rho };
  }
  const scored = scoreSafely(round, input.cuts, options);
  if (scored === undefined) {
    return { ok: false, error: 'These cuts could not be scored.' };
  }
  if (scored.invalidCuts) {
    return {
      ok: false,
      error: 'A cut crosses a protected element. Try a different line.',
      notes: scored.notes,
    };
  }

  const binKeys = input.cuts.map((cut) => toHoughBin(cut, radius).key);
  const lockedRound: LockedRound = {
    roundIndex: input.roundIndex,
    roundScore: scored.roundScore,
    areaScore: scored.areaScore,
    constraintScore: scored.constraintScore,
    cuts: input.cuts,
    lockedAt: deps.now(),
  };

  let served = lockedRound;
  let display = scored;
  let recorded = false;
  let locked = false;

  if (!input.isPractice) {
    const userId = deps.context.userId;
    if (userId !== undefined) {
      const outcome = await deps.store.lockRound(view.postId, userId, lockedRound, binKeys);
      if (outcome.record !== undefined) {
        served = outcome.record;
        if (!outcome.locked) {
          display = scoreSafely(round, served.cuts, options) ?? scored;
        }
      }
      recorded = outcome.locked;
      locked = true;
    } else {
      await deps.store.incrementHeatmap(view.postId, input.roundIndex + 1, binKeys);
      recorded = true;
    }
  }

  const heatmapBins = await deps.store.getHeatmap(view.postId, input.roundIndex + 1);
  const clusters = clusterBins(heatmapBins, radius);
  const crowdConsensus = computeCrowdConsensus(heatmapBins, round.priorCut, radius);
  const rankInfo =
    deps.context.userId !== undefined
      ? await deps.store.getRankInfo(view.postId, deps.context.userId)
      : undefined;

  return {
    ok: true,
    response: {
      roundIndex: input.roundIndex,
      roundScore: served.roundScore,
      areaScore: served.areaScore,
      constraintScore: served.constraintScore,
      pieces: display.pieces,
      constraintsMet: !display.invalidCuts && display.constraintScore >= 99.9,
      notes: display.notes,
      parCuts: parCutsFor(round),
      heatmapBins,
      clusters,
      crowdConsensus,
      percentile: rankInfo?.percentile ?? null,
      recorded,
      locked,
    },
  };
}

// ---------------------------------------------------------------------------
// Completion (shared by complete-daily and sync-guest-run)
// ---------------------------------------------------------------------------

async function completionPayload(
  deps: GameDeps,
  view: PostView,
  userId: T2,
  composite: number
): Promise<CompleteDailyResponse> {
  const rankInfo = await deps.store.getRankInfo(view.postId, userId);
  const profile = await deps.store.getProfile(userId);
  const rows = await deps.store.getLeaderboard(view.postId, 10);
  const leaderboardTop10: LeaderboardPlayer[] = [];
  for (const row of rows) {
    const rowProfile = await deps.store.getProfile(row.userId);
    const rowPlay = await deps.store.getPlayRecord(view.postId, row.userId);
    leaderboardTop10.push({
      rank: row.rank,
      userId: row.userId,
      username: rowProfile.username ?? 'anonymous',
      score: rowPlay?.compositeScore ?? Math.round(row.rawScore / 100) / 10,
    });
  }
  return {
    compositeScore: composite,
    medal: medalFor(composite),
    rank: rankInfo?.rank ?? null,
    totalPlayers: rankInfo?.totalPlayers ?? 0,
    percentile: rankInfo?.percentile ?? 0,
    streak: profile.streak,
    bestStreak: profile.bestStreak,
    leaderboardTop10,
  };
}

type CompletionOutcome =
  | { ok: true; body: CompleteDailyResponse }
  | { ok: false; status: 400 | 401 | 409; error: string; code?: string };

async function completeRun(
  deps: GameDeps,
  view: PostView,
  userId: T2
): Promise<CompletionOutcome> {
  const play = await deps.store.getPlayRecord(view.postId, userId);
  if (play === undefined) return { ok: false, status: 400, error: 'Play a round first.' };
  if (play.rounds.length < view.rounds.length) {
    return {
      ok: false,
      status: 400,
      error: `Finish all ${view.rounds.length} rounds first.`,
    };
  }
  if (play.completed && play.compositeScore !== undefined) {
    return { ok: true, body: await completionPayload(deps, view, userId, play.compositeScore) };
  }

  const claimedOnce = await deps.store.claimCompletion(view.postId, userId, deps.now());
  if (!claimedOnce) {
    const fresh = await deps.store.getPlayRecord(view.postId, userId);
    if (fresh?.completed === true && fresh.compositeScore !== undefined) {
      return { ok: true, body: await completionPayload(deps, view, userId, fresh.compositeScore) };
    }
    const startedAt = fresh?.completedAt;
    const stale = startedAt !== undefined && deps.now() - startedAt > 60_000;
    if (!stale) {
      return { ok: false, status: 409, error: 'Completion is already in progress. Try again.' };
    }
    await deps.store.releaseCompletion(view.postId, userId);
    const reclaimed = await deps.store.claimCompletion(view.postId, userId, deps.now());
    if (!reclaimed) {
      return { ok: false, status: 409, error: 'Completion is already in progress. Try again.' };
    }
  }

  try {
    const total = play.rounds.reduce((sum, round) => sum + round.roundScore, 0);
    const composite = round1(total / play.rounds.length);
    const tieBreak = Math.round(
      play.rounds.reduce((sum, round) => sum + round.areaScore, 0)
    );
    await deps.store.addScore(view.postId, userId, composite, tieBreak);
    await deps.store.incrementPostPlayCount(view.postId);

    let profile = await deps.store.getProfile(userId);
    if (view.meta.kind === 'daily' && view.meta.dayNumber !== undefined) {
      profile = nextProfileAfterDaily(profile, view.meta.dayNumber, composite);
    } else {
      profile = nextProfileAfterCasual(profile, composite);
    }
    if (profile.username === undefined && deps.context.username !== undefined) {
      profile.username = deps.context.username;
    }
    await deps.store.saveProfile(userId, profile);

    if (deps.flair !== undefined && profile.flairOptIn) {
      await syncUserFlair(deps.flair, {
        subredditName: deps.context.subredditName,
        username: deps.context.username ?? profile.username,
        profile,
      });
    }

    await deps.store.finalizeCompletion(view.postId, userId, composite);
    return { ok: true, body: await completionPayload(deps, view, userId, composite) };
  } catch (error) {
    await deps.store.releaseCompletion(view.postId, userId);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// User state for bootstrap
// ---------------------------------------------------------------------------

async function buildUserState(
  deps: GameDeps,
  rounds: RoundSpec[],
  play: PlayRecord | undefined
): Promise<UserState> {
  const userId = deps.context.userId;
  const locked = play?.rounds ?? [];
  const lockedResults: LockedRoundView[] = locked.map((round) => {
    const spec = rounds[round.roundIndex];
    return {
      roundIndex: round.roundIndex,
      roundScore: round.roundScore,
      cuts: round.cuts,
      parCuts: spec !== undefined ? parCutsFor(spec) : [],
    };
  });
  if (userId === undefined) {
    return {
      isLoggedIn: false,
      username: null,
      streak: 0,
      bestStreak: 0,
      completedRounds: locked.length,
      lockedResults,
      flairOptIn: true,
      subscribed: false,
      completed: false,
      compositeScore: null,
    };
  }
  const profile = await deps.store.getProfile(userId);
  return {
    isLoggedIn: true,
    username: deps.context.username ?? profile.username ?? null,
    streak: profile.streak,
    bestStreak: profile.bestStreak,
    completedRounds: locked.length,
    lockedResults,
    flairOptIn: profile.flairOptIn,
    subscribed: profile.subscribed,
    completed: play?.completed ?? false,
    compositeScore: play?.compositeScore ?? null,
  };
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export function createGameRouter(deps: GameDeps): Hono {
  const game = new Hono();

  game.get('/bootstrap', async (c) => {
    const view = await loadPostView(deps);
    if (view === undefined) {
      return c.json({ error: 'This post is not configured for Fair Share yet.' }, 404);
    }
    const userId = deps.context.userId;
    const play = userId !== undefined ? await deps.store.getPlayRecord(view.postId, userId) : undefined;
    const userState = await buildUserState(deps, view.rounds, play);

    const crowdRound = view.rounds[4];
    let heatmap: HeatmapSummary | null = null;
    if (userState.completedRounds > 0 && crowdRound !== undefined) {
      const bins = await deps.store.getHeatmap(view.postId, 5);
      if (Object.keys(bins).length > 0) {
        heatmap = summarizeHeatmap(bins, crowdRound.priorCut, boardRadius(crowdRound));
      }
    }

    const rows = await deps.store.getLeaderboard(view.postId, 3);
    const topPlayers: string[] = [];
    for (const row of rows) {
      const profile = await deps.store.getProfile(row.userId);
      topPlayers.push(profile.username ?? 'anonymous');
    }

    const response: BootstrapResponse = {
      postId: view.postId,
      postMeta: {
        kind: view.meta.kind,
        dayNumber: view.meta.dayNumber ?? null,
        themeId: view.meta.themeId ?? null,
        title: view.meta.title,
        playCount: view.meta.playCount,
        isSeededDemo: view.meta.isSeededDemo,
      },
      puzzlePack: {
        kind: view.meta.kind === 'ugc' ? 'ugc' : 'daily',
        rounds: view.rounds.map(toPublicRound),
      },
      userState,
      inlinePreview: { heatmap, topPlayers },
    };
    return c.json(response);
  });

  game.post('/submit-round', async (c) => {
    const view = await loadPostView(deps);
    if (view === undefined) {
      return c.json({ error: 'This post is not configured for Fair Share yet.' }, 404);
    }
    const body = await readJson(c, submitRoundSchema);
    if (!body.ok) return c.json({ error: body.error }, 400);
    const outcome = await recordRound(deps, view, {
      roundIndex: body.value.roundIndex,
      cuts: body.value.cuts,
      isPractice: body.value.isPractice === true,
    });
    if (!outcome.ok) {
      return c.json(
        outcome.notes !== undefined
          ? { error: outcome.error, notes: outcome.notes }
          : { error: outcome.error },
        400
      );
    }
    return c.json(outcome.response);
  });

  game.post('/complete-daily', async (c) => {
    const view = await loadPostView(deps);
    if (view === undefined) {
      return c.json({ error: 'This post is not configured for Fair Share yet.' }, 404);
    }
    const userId = deps.context.userId;
    if (userId === undefined) {
      return c.json({ error: 'Log in to save your run.', code: 'login_required' }, 401);
    }
    const outcome = await completeRun(deps, view, userId);
    if (!outcome.ok) {
      return c.json(
        outcome.code !== undefined
          ? { error: outcome.error, code: outcome.code }
          : { error: outcome.error },
        outcome.status
      );
    }
    return c.json(outcome.body);
  });

  game.post('/sync-guest-run', async (c) => {
    const view = await loadPostView(deps);
    if (view === undefined) {
      return c.json({ error: 'This post is not configured for Fair Share yet.' }, 404);
    }
    const userId = deps.context.userId;
    if (userId === undefined) {
      return c.json({ error: 'Log in to sync your run.', code: 'login_required' }, 401);
    }
    const body = await readJson(c, syncGuestRunSchema);
    if (!body.ok) return c.json({ error: body.error }, 400);
    if (body.value.postId !== undefined && body.value.postId !== view.postId) {
      return c.json({ error: 'This saved run belongs to a different post.' }, 400);
    }
    const ordered = [...body.value.rounds].sort((a, b) => a.roundIndex - b.roundIndex);
    for (const round of ordered) {
      const outcome = await recordRound(deps, view, {
        roundIndex: round.roundIndex,
        cuts: round.cuts,
        isPractice: false,
      });
      if (!outcome.ok) {
        return c.json(
          { error: outcome.error, roundIndex: round.roundIndex },
          400
        );
      }
    }
    const completion = await completeRun(deps, view, userId);
    if (!completion.ok) {
      return c.json({ error: completion.error }, completion.status);
    }
    return c.json({ ...completion.body, syncedRounds: ordered.length });
  });

  game.get('/archive', async (c) => {
    const userId = deps.context.userId;
    const dailyIds = await deps.store.getDailyArchive(14);
    const ugcIds = await deps.store.getUgcArchive(14);

    const toEntry = async (postId: string, kind: 'daily' | 'ugc'): Promise<ArchiveEntry | undefined> => {
      const meta = await deps.store.getPostMeta(postId);
      if (meta === undefined) return undefined;
      const play = userId !== undefined ? await deps.store.getPlayRecord(postId, userId) : undefined;
      return {
        postId,
        kind,
        title: meta.title,
        themeId: meta.themeId ?? null,
        dayNumber: meta.dayNumber ?? null,
        playCount: meta.playCount,
        completed: play?.completed ?? false,
        createdAt: meta.createdAt,
      };
    };

    const daily: ArchiveEntry[] = [];
    for (const postId of dailyIds) {
      const entry = await toEntry(postId, 'daily');
      if (entry !== undefined) daily.push(entry);
    }
    const ugc: ArchiveEntry[] = [];
    for (const postId of ugcIds) {
      const entry = await toEntry(postId, 'ugc');
      if (entry !== undefined) ugc.push(entry);
    }
    const response: ArchiveResponse = { daily, ugc };
    return c.json(response);
  });

  return game;
}

