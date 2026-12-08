import { redis } from '@devvit/web/server';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { expect } from 'vitest';
import type { PostMeta, UserProfile } from './redisStore';
import {
  createRedisStore,
  nextProfileAfterDaily,
  playRecordFromHash,
  profileFromHash,
  profileToHash,
  redisKeys,
  round1,
} from './redisStore';

const test = createDevvitTest();

const META: PostMeta = {
  kind: 'daily',
  dayNumber: 8,
  packId: 'daily:8',
  themeId: 'bakery',
  title: 'Fair Share #8 · Artisan Bakery',
  author: 'Fair Share',
  createdAt: 1_766_000_000_000,
  playCount: 0,
  isSeededDemo: false,
};

test('redisStore: key schema matches the architecture spec', () => {
  expect(redisKeys.dayCounter).toBe('meta:day_counter');
  expect(redisKeys.archiveDaily).toBe('archive:daily');
  expect(redisKeys.archiveUgc).toBe('archive:ugc');
  expect(redisKeys.postMeta('t3_abc')).toBe('post:t3_abc:meta');
  expect(redisKeys.postUgcSpec('t3_abc')).toBe('post:t3_abc:ugc_spec');
  expect(redisKeys.postHeatmap('t3_abc', 3)).toBe('post:t3_abc:hm:r3');
  expect(redisKeys.postScores('t3_abc')).toBe('post:t3_abc:scores');
  expect(redisKeys.postPlay('t3_abc', 't2_user')).toBe('post:t3_abc:plays:t2_user');
  expect(redisKeys.postPlayUsers('t3_abc')).toBe('post:t3_abc:play_users');
  expect(redisKeys.userProfile('t2_user')).toBe('user:t2_user:profile');
  expect(redisKeys.ugcRateLimit('t2_user', '2026-12-08')).toBe(
    'ratelimit:ugc:t2_user:2026-12-08'
  );
  expect(redisKeys.usernameCache('t2_user')).toBe('cache:username:t2_user');
});

test('redisStore: post meta round trip and play counter', async () => {
  const store = createRedisStore(redis);
  await store.savePostMeta('t3_meta', META);
  const loaded = await store.getPostMeta('t3_meta');
  expect(loaded).toEqual(META);

  await store.incrementPostPlayCount('t3_meta');
  await store.incrementPostPlayCount('t3_meta');
  expect((await store.getPostMeta('t3_meta'))?.playCount).toBe(2);
});

test('redisStore: day counter is monotonic', async () => {
  const store = createRedisStore(redis);
  expect(await store.getDayCounter()).toBe(0);
  await store.setDayCounter(7);
  expect(await store.getDayCounter()).toBe(7);
});

test('redisStore: heatmap bins increment and read back as numbers', async () => {
  const store = createRedisStore(redis);
  await store.incrementHeatmap('t3_hm', 1, ['10:20', '10:20', '30:4']);
  const bins = await store.getHeatmap('t3_hm', 1);
  expect(bins).toEqual({ '10:20': 2, '30:4': 1 });
  expect(await store.getHeatmap('t3_hm', 2)).toEqual({});
});

test('redisStore: lockRound is idempotent and only counts heatmap once', async () => {
  const store = createRedisStore(redis);
  const locked = {
    roundIndex: 0,
    roundScore: 91.2,
    areaScore: 93,
    constraintScore: 87,
    cuts: [{ theta: 0.2, rho: 12 }],
    lockedAt: 1_766_000_000_000,
  };
  const first = await store.lockRound('t3_lock', 't2_alice', locked, ['3:4']);
  expect(first.locked).toBe(true);
  expect(first.record).toEqual(locked);

  const second = await store.lockRound(
    't3_lock',
    't2_alice',
    { ...locked, roundScore: 1 },
    ['3:4']
  );
  expect(second.locked).toBe(false);
  expect(second.record?.roundScore).toBe(91.2);

  const bins = await store.getHeatmap('t3_lock', 1);
  expect(bins).toEqual({ '3:4': 1 });
  const play = await store.getPlayRecord('t3_lock', 't2_alice');
  expect(play?.rounds).toHaveLength(1);
  expect(play?.rounds[0]?.roundScore).toBe(91.2);
});

test('redisStore: completion and share claims are one-shot', async () => {
  const store = createRedisStore(redis);
  expect(await store.claimCompletion('t3_claim', 't2_alice', 100)).toBe(true);
  expect(await store.claimCompletion('t3_claim', 't2_alice', 200)).toBe(false);
  await store.finalizeCompletion('t3_claim', 't2_alice', 88.8);
  const play = await store.getPlayRecord('t3_claim', 't2_alice');
  expect(play?.completed).toBe(true);
  expect(play?.compositeScore).toBe(88.8);

  expect(await store.claimShare('t3_claim', 't2_alice')).toBe(true);
  expect(await store.claimShare('t3_claim', 't2_alice')).toBe(false);
  await store.releaseShare('t3_claim', 't2_alice');
  expect(await store.claimShare('t3_claim', 't2_alice')).toBe(true);
});

test('redisStore: leaderboard ranks highest score first', async () => {
  const store = createRedisStore(redis);
  await store.addScore('t3_lb', 't2_a', 70, 10);
  await store.addScore('t3_lb', 't2_b', 95, 20);
  await store.addScore('t3_lb', 't2_c', 88, 30);

  const top = await store.getLeaderboard('t3_lb', 3);
  expect(top.map((row) => row.userId)).toEqual(['t2_b', 't2_c', 't2_a']);
  expect(top[0]?.rank).toBe(1);

  const rank = await store.getRankInfo('t3_lb', 't2_a');
  expect(rank).toEqual({ rank: 3, totalPlayers: 3, percentile: 0 });
  const middle = await store.getRankInfo('t3_lb', 't2_c');
  expect(middle?.rank).toBe(2);
  expect(middle?.percentile).toBe(33);
});

test('redisStore: archive is ordered newest first', async () => {
  const store = createRedisStore(redis);
  await store.addDailyArchive('t3_one', 1);
  await store.addDailyArchive('t3_two', 2);
  await store.addDailyArchive('t3_three', 3);
  expect(await store.getDailyArchive(2)).toEqual(['t3_three', 't3_two']);
  await store.addUgcArchive('t3_ugc', 500);
  expect(await store.getUgcArchive(14)).toEqual(['t3_ugc']);
});

test('redisStore: profile round trip keeps defaults sane', async () => {
  const store = createRedisStore(redis);
  const empty = await store.getProfile('t2_new');
  expect(empty.streak).toBe(0);
  expect(empty.flairOptIn).toBe(true);
  expect(empty.subscribed).toBe(false);

  const profile: UserProfile = {
    username: 'alice',
    streak: 4,
    bestStreak: 9,
    lastDayPlayed: 8,
    totalDays: 12,
    sumScore: 812.5,
    flairOptIn: false,
    subscribed: true,
  };
  await store.saveProfile('t2_new', profile);
  expect(await store.getProfile('t2_new')).toEqual(profile);
  expect(profileFromHash(profileToHash(profile))).toEqual(profile);
});

test('redisStore: daily profile math extends streaks and is idempotent', () => {
  const profile: UserProfile = {
    streak: 3,
    bestStreak: 3,
    lastDayPlayed: 7,
    totalDays: 5,
    sumScore: 300,
    flairOptIn: true,
    subscribed: false,
  };
  const next = nextProfileAfterDaily(profile, 8, 90);
  expect(next.streak).toBe(4);
  expect(next.bestStreak).toBe(4);
  expect(next.totalDays).toBe(6);
  expect(next.sumScore).toBe(390);

  expect(nextProfileAfterDaily(next, 8, 90)).toEqual(next);

  const reset = nextProfileAfterDaily(profile, 10, 50);
  expect(reset.streak).toBe(1);
  expect(round1(reset.sumScore)).toBe(350);
});

test('redisStore: username cache and UGC rate limit', async () => {
  const store = createRedisStore(redis);
  expect(await store.getCachedUsername('t2_cache')).toBeUndefined();
  await store.cacheUsername('t2_cache', 'cached_user');
  expect(await store.getCachedUsername('t2_cache')).toBe('cached_user');

  expect(await store.consumeUgcRateLimit('t2_rate', '2026-12-08', 3)).toBe(true);
  expect(await store.consumeUgcRateLimit('t2_rate', '2026-12-08', 3)).toBe(true);
  expect(await store.consumeUgcRateLimit('t2_rate', '2026-12-08', 3)).toBe(true);
  expect(await store.consumeUgcRateLimit('t2_rate', '2026-12-08', 3)).toBe(false);
  expect(await store.consumeUgcRateLimit('t2_rate', '2026-12-09', 3)).toBe(true);
});

test('redisStore: purgePost removes every per-post key without KEYS', async () => {
  const store = createRedisStore(redis);
  await store.savePostMeta('t3_purge', META);
  await store.saveUgcSpec('t3_purge', {
    ugcId: 'ugc_1',
    title: 'A puzzle',
    themeId: 'bento',
    round: {
      kind: 'ham_sandwich',
      cutBudget: 1,
      targets: [0.5, 0.5],
      shapes: [
        [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
          { x: 0, y: 10 },
        ],
      ],
      items: [],
    },
    creatorUserId: 't2_alice',
    createdAt: 1,
  });
  for (const round of [1, 2, 3, 4, 5]) {
    await store.incrementHeatmap('t3_purge', round, ['1:1']);
  }
  await store.addScore('t3_purge', 't2_alice', 90, 1);
  await store.lockRound(
    't3_purge',
    't2_alice',
    {
      roundIndex: 0,
      roundScore: 90,
      areaScore: 90,
      constraintScore: 90,
      cuts: [{ theta: 0, rho: 0 }],
      lockedAt: 1,
    },
    ['1:1']
  );
  await store.addDailyArchive('t3_purge', 8);
  await store.addUgcArchive('t3_purge', 1);

  // A second post must survive the purge.
  await store.savePostMeta('t3_keep', { ...META, title: 'Keep me' });
  await store.addDailyArchive('t3_keep', 9);

  await store.purgePost('t3_purge');

  expect(await store.getPostMeta('t3_purge')).toBeUndefined();
  expect(await store.getUgcSpec('t3_purge')).toBeUndefined();
  expect(await store.getHeatmap('t3_purge', 1)).toEqual({});
  expect(await store.getPlayRecord('t3_purge', 't2_alice')).toBeUndefined();
  expect(await store.getScore('t3_purge', 't2_alice')).toBeUndefined();
  expect(await store.getDailyArchive(14)).toEqual(['t3_keep']);
  expect(await store.getUgcArchive(14)).toEqual([]);

  expect((await store.getPostMeta('t3_keep'))?.title).toBe('Keep me');
});

test('redisStore: play record hash parsing tolerates junk fields', () => {
  const record = playRecordFromHash('t2_alice', {
    r0: JSON.stringify({
      roundIndex: 0,
      roundScore: 88,
      areaScore: 90,
      constraintScore: 80,
      cuts: [{ theta: 0, rho: 0 }],
      lockedAt: 5,
    }),
    r1: 'not json',
    completed: '1',
    composite: '88',
    sharedComment: '1',
    unrelated: 'x',
  });
  expect(record.rounds).toHaveLength(1);
  expect(record.completed).toBe(true);
  expect(record.compositeScore).toBe(88);
  expect(record.sharedComment).toBe(true);
});
