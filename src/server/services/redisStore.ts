/**
 * Fair Share server data layer.
 *
 * Every Redis key from the architecture spec §3.4 is created here through
 * typed helpers. No `KEYS` / `SCAN` is ever used: per-post cleanup walks the
 * `post:{postId}:play_users` hash instead.
 *
 * The store talks to a narrow structural interface (`RedisLike`) so the real
 * Devvit Redis client can be injected at runtime and the handlers stay
 * testable.
 */
import type { ZMember, ZRangeOptions } from '@devvit/web/server';
import type { CutLine, RoundSpec, ThemeId } from '../../shared/types';

// ---------------------------------------------------------------------------
// Redis surface
// ---------------------------------------------------------------------------

/** The subset of the Devvit Redis client this store is allowed to use. */
export interface RedisLike {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<string>;
  del(...keys: string[]): Promise<void>;
  exists(...keys: string[]): Promise<number>;
  incrBy(key: string, value: number): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  hDel(key: string, fields: string[]): Promise<number>;
  hKeys(key: string): Promise<string[]>;
  zAdd(key: string, ...members: ZMember[]): Promise<number>;
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: ZRangeOptions
  ): Promise<{ member: string; score: number }[]>;
  zRem(key: string, members: string[]): Promise<number>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  zRank(key: string, member: string): Promise<number | undefined>;
  mGet(keys: string[]): Promise<(string | null)[]>;
  mSet(keyValues: Record<string, string>): Promise<void>;
}

// ---------------------------------------------------------------------------
// Key schema (architecture spec §3.4)
// ---------------------------------------------------------------------------

export const ROUND_NUMBERS = [1, 2, 3, 4, 5] as const;

export const redisKeys = {
  dayCounter: 'meta:day_counter',
  dailyLocks: 'meta:daily_locks',
  demoSeeded: 'meta:demo_seeded',
  archiveDaily: 'archive:daily',
  archiveUgc: 'archive:ugc',
  postMeta: (postId: string): string => `post:${postId}:meta`,
  postUgcSpec: (postId: string): string => `post:${postId}:ugc_spec`,
  postHeatmap: (postId: string, roundNumber: number): string =>
    `post:${postId}:hm:r${roundNumber}`,
  postScores: (postId: string): string => `post:${postId}:scores`,
  postPlay: (postId: string, userId: string): string => `post:${postId}:plays:${userId}`,
  postPlayUsers: (postId: string): string => `post:${postId}:play_users`,
  userProfile: (userId: string): string => `user:${userId}:profile`,
  ugcRateLimit: (userId: string, ymd: string): string => `ratelimit:ugc:${userId}:${ymd}`,
  usernameCache: (userId: string): string => `cache:username:${userId}`,
} as const;

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

export type PostKind = 'daily' | 'ugc';

export type PostMeta = {
  kind: PostKind;
  dayNumber?: number;
  packId?: string;
  themeId?: ThemeId;
  title: string;
  author?: string;
  createdAt: number;
  playCount: number;
  isSeededDemo: boolean;
};

export type LockedRound = {
  roundIndex: number;
  roundScore: number;
  areaScore: number;
  constraintScore: number;
  cuts: CutLine[];
  lockedAt: number;
};

export type PlayRecord = {
  userId: string;
  rounds: LockedRound[];
  completed: boolean;
  compositeScore?: number;
  completedAt?: number;
  sharedComment: boolean;
};

export type UserProfile = {
  username?: string;
  streak: number;
  bestStreak: number;
  lastDayPlayed?: number;
  totalDays: number;
  sumScore: number;
  flairOptIn: boolean;
  subscribed: boolean;
};

export type UgcSpec = {
  ugcId: string;
  title: string;
  themeId: ThemeId;
  round: RoundSpec;
  parCut?: CutLine;
  creatorUserId: string;
  createdAt: number;
};

export type LeaderboardRow = {
  userId: string;
  rawScore: number;
  rank: number;
};

export type RankInfo = {
  rank: number;
  totalPlayers: number;
  percentile: number;
};

export type LockRoundOutcome =
  | { locked: true; record: LockedRound }
  | { locked: false; record: LockedRound | undefined };

export const DEFAULT_PROFILE: UserProfile = {
  streak: 0,
  bestStreak: 0,
  totalDays: 0,
  sumScore: 0,
  flairOptIn: true,
  subscribed: false,
};

// ---------------------------------------------------------------------------
// Runtime validation helpers (JSON from Redis is untrusted)
// ---------------------------------------------------------------------------

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isCutLine(value: unknown): value is CutLine {
  if (!isRecord(value)) return false;
  return (
    typeof value.theta === 'number' &&
    Number.isFinite(value.theta) &&
    typeof value.rho === 'number' &&
    Number.isFinite(value.rho)
  );
}

export function parseCutLines(value: unknown): CutLine[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const lines: CutLine[] = [];
  for (const entry of value) {
    if (!isCutLine(entry)) return undefined;
    lines.push(entry);
  }
  return lines;
}

function parseJson(raw: string): unknown {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    return undefined;
  }
}

function numberFrom(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function parseLockedRound(raw: string | undefined): LockedRound | undefined {
  if (raw === undefined) return undefined;
  const parsed = parseJson(raw);
  if (!isRecord(parsed)) return undefined;
  const cuts = parseCutLines(parsed.cuts);
  if (cuts === undefined || typeof parsed.roundIndex !== 'number') return undefined;
  return {
    roundIndex: parsed.roundIndex,
    roundScore: numberValue(parsed.roundScore, 0),
    areaScore: numberValue(parsed.areaScore, 0),
    constraintScore: numberValue(parsed.constraintScore, 0),
    cuts,
    lockedAt: numberValue(parsed.lockedAt, 0),
  };
}

export function playRecordFromHash(
  userId: string,
  fields: Record<string, string>
): PlayRecord {
  const rounds: LockedRound[] = [];
  for (const field of Object.keys(fields)) {
    if (!field.startsWith('r')) continue;
    const parsed = parseLockedRound(fields[field]);
    if (parsed !== undefined) rounds.push(parsed);
  }
  rounds.sort((a, b) => a.roundIndex - b.roundIndex);
  const composite = numberFrom(fields.composite);
  const completedAt = numberFrom(fields.completedAt);
  const record: PlayRecord = {
    userId,
    rounds,
    completed: fields.completed === '1',
    sharedComment: fields.sharedComment === '1',
  };
  if (composite !== undefined) record.compositeScore = composite;
  if (completedAt !== undefined) record.completedAt = completedAt;
  return record;
}

export function parsePostMeta(fields: Record<string, string>): PostMeta | undefined {
  const kind = fields.kind;
  if (kind !== 'daily' && kind !== 'ugc') return undefined;
  const meta: PostMeta = {
    kind,
    title: fields.title ?? 'Fair Share',
    createdAt: numberFrom(fields.createdAt) ?? 0,
    playCount: numberFrom(fields.playCount) ?? 0,
    isSeededDemo: fields.isSeededDemo === '1',
  };
  const dayNumber = numberFrom(fields.dayNumber);
  if (dayNumber !== undefined) meta.dayNumber = dayNumber;
  if (fields.packId !== undefined) meta.packId = fields.packId;
  if (fields.themeId !== undefined && isThemeId(fields.themeId)) meta.themeId = fields.themeId;
  if (fields.author !== undefined) meta.author = fields.author;
  return meta;
}

export function postMetaToHash(meta: PostMeta): Record<string, string> {
  const fields: Record<string, string> = {
    kind: meta.kind,
    title: meta.title,
    createdAt: String(meta.createdAt),
    playCount: String(meta.playCount),
    isSeededDemo: meta.isSeededDemo ? '1' : '0',
  };
  if (meta.dayNumber !== undefined) fields.dayNumber = String(meta.dayNumber);
  if (meta.packId !== undefined) fields.packId = meta.packId;
  if (meta.themeId !== undefined) fields.themeId = meta.themeId;
  if (meta.author !== undefined) fields.author = meta.author;
  return fields;
}

export function profileFromHash(fields: Record<string, string>): UserProfile {
  const profile: UserProfile = {
    streak: numberFrom(fields.streak) ?? 0,
    bestStreak: numberFrom(fields.bestStreak) ?? 0,
    totalDays: numberFrom(fields.totalDays) ?? 0,
    sumScore: numberFrom(fields.sumScore) ?? 0,
    flairOptIn: fields.flairOptIn !== '0',
    subscribed: fields.subscribed === '1',
  };
  if (fields.username !== undefined) profile.username = fields.username;
  const lastDay = numberFrom(fields.lastDayPlayed);
  if (lastDay !== undefined) profile.lastDayPlayed = lastDay;
  return profile;
}

export function profileToHash(profile: UserProfile): Record<string, string> {
  const fields: Record<string, string> = {
    streak: String(profile.streak),
    bestStreak: String(profile.bestStreak),
    totalDays: String(profile.totalDays),
    sumScore: String(profile.sumScore),
    flairOptIn: profile.flairOptIn ? '1' : '0',
    subscribed: profile.subscribed ? '1' : '0',
  };
  if (profile.username !== undefined) fields.username = profile.username;
  if (profile.lastDayPlayed !== undefined) {
    fields.lastDayPlayed = String(profile.lastDayPlayed);
  }
  return fields;
}

const THEME_IDS: readonly ThemeId[] = [
  'bakery',
  'blueprints',
  'stained-glass',
  'bento',
  'archipelago',
  'quilt',
  'botanical',
];

export function isThemeId(value: string): value is ThemeId {
  return THEME_IDS.some((theme) => theme === value);
}

/** Round a score to the single decimal the API exposes. */
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Streak/aggregate bookkeeping for a completed daily run. Idempotent for the
 * same day so retries never inflate the streak.
 */
export function nextProfileAfterDaily(
  profile: UserProfile,
  dayNumber: number,
  composite: number
): UserProfile {
  if (profile.lastDayPlayed === dayNumber) return profile;
  const streak = profile.lastDayPlayed === dayNumber - 1 ? profile.streak + 1 : 1;
  return {
    ...profile,
    streak,
    bestStreak: Math.max(profile.bestStreak, streak),
    lastDayPlayed: dayNumber,
    totalDays: profile.totalDays + 1,
    sumScore: round1(profile.sumScore + composite),
  };
}

/** Aggregate bookkeeping for a completed UGC run (no daily streak). */
export function nextProfileAfterCasual(profile: UserProfile, composite: number): UserProfile {
  return {
    ...profile,
    totalDays: profile.totalDays + 1,
    sumScore: round1(profile.sumScore + composite),
  };
}

/**
 * Parse a UGC spec written by this server. The sculpted geometry is
 * re-validated structurally before it can ever reach the scorer.
 */
export function parseUgcSpec(raw: string | undefined): UgcSpec | undefined {
  if (raw === undefined) return undefined;
  const parsed = parseJson(raw);
  if (!isRecord(parsed)) return undefined;
  const themeId = parsed.themeId;
  const round = parsed.round;
  if (typeof parsed.title !== 'string') return undefined;
  if (typeof themeId !== 'string' || !isThemeId(themeId)) return undefined;
  if (!isRoundSpec(round)) return undefined;
  const spec: UgcSpec = {
    ugcId: typeof parsed.ugcId === 'string' ? parsed.ugcId : '',
    title: parsed.title,
    themeId,
    round,
    creatorUserId: typeof parsed.creatorUserId === 'string' ? parsed.creatorUserId : '',
    createdAt: numberValue(parsed.createdAt, 0),
  };
  if (isCutLine(parsed.parCut)) spec.parCut = parsed.parCut;
  return spec;
}

const ROUND_KINDS: readonly string[] = [
  'ham_sandwich',
  'pillar_split',
  'unequal_heirs',
  'master_portion',
  'reddit_split',
];

const ITEM_KINDS: readonly string[] = ['topping', 'pillar', 'treasure', 'garnish', 'fragile'];

function isPoint(value: unknown): value is { x: number; y: number } {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y)
  );
}

function isPolygon(value: unknown): value is { x: number; y: number }[] {
  if (!Array.isArray(value) || value.length < 3) return false;
  return value.every(isPoint);
}

function isBoardItem(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string') return false;
  if (typeof value.kind !== 'string' || !ITEM_KINDS.includes(value.kind)) return false;
  if (!isPoint(value.at)) return false;
  if (typeof value.radius !== 'number' || !Number.isFinite(value.radius)) return false;
  if (value.group !== undefined && typeof value.group !== 'string') return false;
  if (value.targetPiece !== undefined && typeof value.targetPiece !== 'number') return false;
  return true;
}

export function isRoundSpec(value: unknown): value is RoundSpec {
  if (!isRecord(value)) return false;
  if (typeof value.kind !== 'string' || !ROUND_KINDS.includes(value.kind)) return false;
  if (typeof value.cutBudget !== 'number') return false;
  if (!Array.isArray(value.targets) || !value.targets.every((t) => typeof t === 'number')) {
    return false;
  }
  if (!Array.isArray(value.shapes) || !value.shapes.every(isPolygon)) return false;
  if (!Array.isArray(value.items) || !value.items.every(isBoardItem)) return false;
  if (value.parCuts !== undefined && parseCutLines(value.parCuts) === undefined) return false;
  if (value.priorCut !== undefined && !isCutLine(value.priorCut)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export type RedisStore = {
  getDayCounter(): Promise<number>;
  setDayCounter(value: number): Promise<void>;
  getDailyLock(ymd: string): Promise<string | undefined>;
  claimDailyLock(ymd: string, value: string): Promise<boolean>;
  setDailyLock(ymd: string, value: string): Promise<void>;
  releaseDailyLock(ymd: string): Promise<void>;
  getPostMeta(postId: string): Promise<PostMeta | undefined>;
  savePostMeta(postId: string, meta: PostMeta): Promise<void>;
  incrementPostPlayCount(postId: string): Promise<void>;
  addDailyArchive(postId: string, dayNumber: number): Promise<void>;
  addUgcArchive(postId: string, createdAtMs: number): Promise<void>;
  getDailyArchive(limit: number): Promise<string[]>;
  getUgcArchive(limit: number): Promise<string[]>;
  getUgcSpec(postId: string): Promise<UgcSpec | undefined>;
  saveUgcSpec(postId: string, spec: UgcSpec): Promise<void>;
  incrementHeatmap(postId: string, roundNumber: number, binKeys: string[]): Promise<void>;
  getHeatmap(postId: string, roundNumber: number): Promise<Record<string, number>>;
  getPlayRecord(postId: string, userId: string): Promise<PlayRecord | undefined>;
  lockRound(
    postId: string,
    userId: string,
    round: LockedRound,
    binKeys: string[]
  ): Promise<LockRoundOutcome>;
  claimCompletion(postId: string, userId: string, at: number): Promise<boolean>;
  finalizeCompletion(postId: string, userId: string, composite: number): Promise<void>;
  releaseCompletion(postId: string, userId: string): Promise<void>;
  claimShare(postId: string, userId: string): Promise<boolean>;
  releaseShare(postId: string, userId: string): Promise<void>;
  addScore(postId: string, userId: string, composite: number, tieBreak: number): Promise<void>;
  getScore(postId: string, userId: string): Promise<number | undefined>;
  getRankInfo(postId: string, userId: string): Promise<RankInfo | undefined>;
  getLeaderboard(postId: string, count: number): Promise<LeaderboardRow[]>;
  getProfile(userId: string): Promise<UserProfile>;
  saveProfile(userId: string, profile: UserProfile): Promise<void>;
  getCachedUsername(userId: string): Promise<string | undefined>;
  cacheUsername(userId: string, username: string): Promise<void>;
  consumeUgcRateLimit(userId: string, ymd: string, limit: number): Promise<boolean>;
  getDemoSeeded(): Promise<boolean>;
  markDemoSeeded(): Promise<void>;
  purgePost(postId: string): Promise<void>;
  /** Remove the demo marker plus the sample players' profile/cache keys. */
  purgeDemoState(demoUserIds: string[]): Promise<void>;
};

const USERNAME_CACHE_SECONDS = 604800;
const UGC_RATE_LIMIT_SECONDS = 86400;

export function createRedisStore(redis: RedisLike): RedisStore {
  async function incrementHeatmap(
    postId: string,
    roundNumber: number,
    binKeys: string[]
  ): Promise<void> {
    if (binKeys.length === 0) return;
    const key = redisKeys.postHeatmap(postId, roundNumber);
    // Independent, commutative increments: send them together.
    await Promise.all(binKeys.map((bin) => redis.hIncrBy(key, bin, 1)));
  }

  async function getHeatmap(
    postId: string,
    roundNumber: number
  ): Promise<Record<string, number>> {
    const raw = await redis.hGetAll(redisKeys.postHeatmap(postId, roundNumber));
    const bins: Record<string, number> = {};
    for (const field of Object.keys(raw)) {
      const count = numberFrom(raw[field]);
      if (count !== undefined && count > 0) bins[field] = count;
    }
    return bins;
  }

  async function getPlayRecord(
    postId: string,
    userId: string
  ): Promise<PlayRecord | undefined> {
    const key = redisKeys.postPlay(postId, userId);
    const exists = await redis.exists(key);
    if (exists === 0) return undefined;
    const fields = await redis.hGetAll(key);
    return playRecordFromHash(userId, fields);
  }

  return {
    async getDayCounter(): Promise<number> {
      return numberFrom(await redis.get(redisKeys.dayCounter)) ?? 0;
    },

    async setDayCounter(value: number): Promise<void> {
      await redis.set(redisKeys.dayCounter, String(value));
    },

    async getDailyLock(ymd: string): Promise<string | undefined> {
      return redis.hGet(redisKeys.dailyLocks, ymd);
    },

    async claimDailyLock(ymd: string, value: string): Promise<boolean> {
      const claimed = await redis.hSetNX(redisKeys.dailyLocks, ymd, value);
      return claimed === 1;
    },

    async setDailyLock(ymd: string, value: string): Promise<void> {
      await redis.hSet(redisKeys.dailyLocks, { [ymd]: value });
    },

    async releaseDailyLock(ymd: string): Promise<void> {
      await redis.hDel(redisKeys.dailyLocks, [ymd]);
    },

    async getPostMeta(postId: string): Promise<PostMeta | undefined> {
      const fields = await redis.hGetAll(redisKeys.postMeta(postId));
      return parsePostMeta(fields);
    },

    async savePostMeta(postId: string, meta: PostMeta): Promise<void> {
      await redis.hSet(redisKeys.postMeta(postId), postMetaToHash(meta));
    },

    async incrementPostPlayCount(postId: string): Promise<void> {
      await redis.hIncrBy(redisKeys.postMeta(postId), 'playCount', 1);
    },

    async addDailyArchive(postId: string, dayNumber: number): Promise<void> {
      await redis.zAdd(redisKeys.archiveDaily, { member: postId, score: dayNumber });
    },

    async addUgcArchive(postId: string, createdAtMs: number): Promise<void> {
      await redis.zAdd(redisKeys.archiveUgc, { member: postId, score: createdAtMs });
    },

    async getDailyArchive(limit: number): Promise<string[]> {
      if (limit <= 0) return [];
      const rows = await redis.zRange(redisKeys.archiveDaily, 0, limit - 1, {
        reverse: true,
        by: 'rank',
      });
      return rows.map((row) => row.member);
    },

    async getUgcArchive(limit: number): Promise<string[]> {
      if (limit <= 0) return [];
      const rows = await redis.zRange(redisKeys.archiveUgc, 0, limit - 1, {
        reverse: true,
        by: 'rank',
      });
      return rows.map((row) => row.member);
    },

    async getUgcSpec(postId: string): Promise<UgcSpec | undefined> {
      return parseUgcSpec(await redis.get(redisKeys.postUgcSpec(postId)));
    },

    async saveUgcSpec(postId: string, spec: UgcSpec): Promise<void> {
      await redis.set(redisKeys.postUgcSpec(postId), JSON.stringify(spec));
    },

    incrementHeatmap,

    getHeatmap,

    getPlayRecord,

    async lockRound(
      postId: string,
      userId: string,
      round: LockedRound,
      binKeys: string[]
    ): Promise<LockRoundOutcome> {
      const playKey = redisKeys.postPlay(postId, userId);
      const field = `r${round.roundIndex}`;
      const existing = await redis.hGet(playKey, field);
      if (existing !== undefined) {
        return { locked: false, record: parseLockedRound(existing) };
      }
      const acquired = await redis.hSetNX(playKey, field, JSON.stringify(round));
      if (acquired === 0) {
        const current = await redis.hGet(playKey, field);
        return { locked: false, record: parseLockedRound(current) };
      }
      await incrementHeatmap(postId, round.roundIndex + 1, binKeys);
      await redis.hSet(redisKeys.postPlayUsers(postId), { [userId]: '1' });
      return { locked: true, record: round };
    },

    async claimCompletion(postId: string, userId: string, at: number): Promise<boolean> {
      const claimed = await redis.hSetNX(
        redisKeys.postPlay(postId, userId),
        'completedAt',
        String(at)
      );
      return claimed === 1;
    },

    async finalizeCompletion(
      postId: string,
      userId: string,
      composite: number
    ): Promise<void> {
      await redis.hSet(redisKeys.postPlay(postId, userId), {
        completed: '1',
        composite: String(composite),
      });
    },

    async releaseCompletion(postId: string, userId: string): Promise<void> {
      await redis.hDel(redisKeys.postPlay(postId, userId), ['completedAt']);
    },

    async claimShare(postId: string, userId: string): Promise<boolean> {
      const claimed = await redis.hSetNX(
        redisKeys.postPlay(postId, userId),
        'sharedComment',
        '1'
      );
      return claimed === 1;
    },

    async releaseShare(postId: string, userId: string): Promise<void> {
      await redis.hDel(redisKeys.postPlay(postId, userId), ['sharedComment']);
    },

    async addScore(
      postId: string,
      userId: string,
      composite: number,
      tieBreak: number
    ): Promise<void> {
      await redis.zAdd(redisKeys.postScores(postId), {
        member: userId,
        score: composite * 1000 + tieBreak,
      });
    },

    async getScore(postId: string, userId: string): Promise<number | undefined> {
      return redis.zScore(redisKeys.postScores(postId), userId);
    },

    async getRankInfo(postId: string, userId: string): Promise<RankInfo | undefined> {
      const key = redisKeys.postScores(postId);
      const zeroBased = await redis.zRank(key, userId);
      if (zeroBased === undefined) return undefined;
      const totalPlayers = await redis.zCard(key);
      const rank = totalPlayers - zeroBased;
      const percentile =
        totalPlayers > 0 ? Math.round((100 * (totalPlayers - rank)) / totalPlayers) : 0;
      return { rank, totalPlayers, percentile };
    },

    async getLeaderboard(postId: string, count: number): Promise<LeaderboardRow[]> {
      if (count <= 0) return [];
      const rows = await redis.zRange(redisKeys.postScores(postId), 0, count - 1, {
        reverse: true,
        by: 'rank',
      });
      return rows.map((row, index) => ({
        userId: row.member,
        rawScore: row.score,
        rank: index + 1,
      }));
    },

    async getProfile(userId: string): Promise<UserProfile> {
      const fields = await redis.hGetAll(redisKeys.userProfile(userId));
      if (Object.keys(fields).length === 0) return { ...DEFAULT_PROFILE };
      return profileFromHash(fields);
    },

    async saveProfile(userId: string, profile: UserProfile): Promise<void> {
      await redis.hSet(redisKeys.userProfile(userId), profileToHash(profile));
    },

    async getCachedUsername(userId: string): Promise<string | undefined> {
      return redis.get(redisKeys.usernameCache(userId));
    },

    async cacheUsername(userId: string, username: string): Promise<void> {
      const key = redisKeys.usernameCache(userId);
      await redis.set(key, username);
      await redis.expire(key, USERNAME_CACHE_SECONDS);
    },

    async consumeUgcRateLimit(userId: string, ymd: string, limit: number): Promise<boolean> {
      const key = redisKeys.ugcRateLimit(userId, ymd);
      const count = await redis.incrBy(key, 1);
      if (count === 1) await redis.expire(key, UGC_RATE_LIMIT_SECONDS);
      return count <= limit;
    },

    async getDemoSeeded(): Promise<boolean> {
      return (await redis.get(redisKeys.demoSeeded)) === '1';
    },

    async markDemoSeeded(): Promise<void> {
      await redis.set(redisKeys.demoSeeded, '1');
    },

    async purgePost(postId: string): Promise<void> {
      const playUsers = await redis.hKeys(redisKeys.postPlayUsers(postId));
      const perPlayerKeys = playUsers.map((userId) => redisKeys.postPlay(postId, userId));
      await redis.del(
        redisKeys.postMeta(postId),
        redisKeys.postUgcSpec(postId),
        ...ROUND_NUMBERS.map((round) => redisKeys.postHeatmap(postId, round)),
        redisKeys.postScores(postId),
        redisKeys.postPlayUsers(postId),
        ...perPlayerKeys
      );
      await redis.zRem(redisKeys.archiveDaily, [postId]);
      await redis.zRem(redisKeys.archiveUgc, [postId]);
    },

    async purgeDemoState(demoUserIds: string[]): Promise<void> {
      const keys: string[] = [redisKeys.demoSeeded];
      for (const userId of demoUserIds) {
        keys.push(redisKeys.userProfile(userId), redisKeys.usernameCache(userId));
      }
      await redis.del(...keys);
    },
  };
}
