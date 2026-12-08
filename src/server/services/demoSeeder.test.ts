import { redis } from '@devvit/web/server';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { expect } from 'vitest';
import { getDailyPack } from '../../shared/data/packs';
import { DEMO_PLAYERS, resetDemo, seedDemo, type DemoReddit } from './demoSeeder';
import { createRedisStore, DEFAULT_PROFILE } from './redisStore';

const test = createDevvitTest();

const NOW = 1_766_000_000_000;

const POST_IDS = [
  't3_demo1',
  't3_demo2',
  't3_demo3',
  't3_demo4',
  't3_demo5',
  't3_demo6',
  't3_demo7',
] as const;

type CreatedPost = { id: string; title: string };
type CreatedComment = { id: string; text: string };

function makeReddit(): {
  client: DemoReddit;
  posts: CreatedPost[];
  comments: CreatedComment[];
} {
  const posts: CreatedPost[] = [];
  const comments: CreatedComment[] = [];
  let counter = 0;
  const client: DemoReddit = {
    async submitCustomPost(options) {
      const id = POST_IDS[counter] ?? 't3_demo9';
      counter += 1;
      posts.push({ id, title: options.title });
      return { id, url: `https://www.reddit.com/r/fairshare/comments/${id}` };
    },
    async submitComment(options) {
      comments.push({ id: options.id, text: options.text });
      return { id: 't1_demo' };
    },
  };
  return { client, posts, comments };
}

function makeDeps(reddit: DemoReddit): Parameters<typeof seedDemo>[0] {
  return {
    store: createRedisStore(redis),
    context: { subredditName: 'fairshare' },
    reddit,
    now: () => NOW,
    getDailyPack,
  };
}

test(
  'demoSeeder: seeds five dailies, two UGC posts, heatmaps, leaderboard and one comment',
  async () => {
    const reddit = makeReddit();
    const deps = makeDeps(reddit.client);

    const outcome = await seedDemo(deps);
    expect(outcome.alreadySeeded).toBe(false);
    expect(outcome.failures).toEqual([]);
    expect(outcome.dailyPosts).toBe(5);
    expect(outcome.ugcPosts).toBe(2);
    expect(outcome.heatmapCuts).toBeGreaterThan(0);
    expect(outcome.leaderboardEntries).toBe(DEMO_PLAYERS.length * 7);
    expect(outcome.sampleComment).toBe(true);

    expect(reddit.posts).toHaveLength(7);
    expect(reddit.comments).toHaveLength(1);
    const comment = reddit.comments[0];
    expect(comment?.id).toBe('t3_demo5');
    expect(comment?.text).toContain('Sample');
    expect(comment?.text).not.toMatch(/theta|rho/i);

    expect(await deps.store.getDemoSeeded()).toBe(true);
    expect(await deps.store.getDayCounter()).toBe(5);
    expect(await deps.store.getDailyArchive(14)).toHaveLength(5);
    expect(await deps.store.getUgcArchive(14)).toHaveLength(2);

    const dailyIds = await deps.store.getDailyArchive(14);
    const seededThemes = new Set<string>();
    for (const postId of dailyIds) {
      const meta = await deps.store.getPostMeta(postId);
      expect(meta).toMatchObject({
        kind: 'daily',
        isSeededDemo: true,
      });
      if (meta?.themeId !== undefined) seededThemes.add(meta.themeId);
      for (const roundNumber of [1, 2, 3, 4, 5]) {
        const bins = await deps.store.getHeatmap(postId, roundNumber);
        expect(Object.keys(bins).length).toBeGreaterThan(0);
      }
      expect(await deps.store.getLeaderboard(postId, 10)).toHaveLength(DEMO_PLAYERS.length);
    }
    expect(seededThemes.size).toBe(5);

    const ugcIds = await deps.store.getUgcArchive(14);
    for (const postId of ugcIds) {
      expect(await deps.store.getPostMeta(postId)).toMatchObject({
        kind: 'ugc',
        isSeededDemo: true,
      });
      expect(await deps.store.getUgcSpec(postId)).toBeDefined();
      expect(Object.keys(await deps.store.getHeatmap(postId, 1)).length).toBeGreaterThan(0);
    }

    for (const player of DEMO_PLAYERS) {
      expect((await deps.store.getProfile(player.id)).username).toBe(player.username);
    }

    const second = await seedDemo(deps);
    expect(second.alreadySeeded).toBe(true);
    expect(reddit.posts).toHaveLength(7);
    expect(await deps.store.getDailyArchive(14)).toHaveLength(5);
    expect(await deps.store.getUgcArchive(14)).toHaveLength(2);
  },
  120_000
);

test('demoSeeder: reset purges demo posts and sample players but keeps real posts', async () => {
  const store = createRedisStore(redis);
  const demoPlayer = DEMO_PLAYERS[0];
  if (demoPlayer === undefined) throw new Error('demo cast is empty');

  await store.savePostMeta('t3_demo1', {
    kind: 'daily',
    dayNumber: 1,
    title: 'Fair Share #1 · Artisan Bakery',
    createdAt: NOW,
    playCount: 48,
    isSeededDemo: true,
  });
  await store.addDailyArchive('t3_demo1', 1);
  await store.saveProfile(demoPlayer.id, { ...DEFAULT_PROFILE, username: demoPlayer.username });
  await store.markDemoSeeded();

  await store.savePostMeta('t3_real', {
    kind: 'daily',
    dayNumber: 2,
    title: 'Fair Share #2 · Studio Blueprints',
    createdAt: NOW + 1,
    playCount: 1,
    isSeededDemo: false,
  });
  await store.addDailyArchive('t3_real', 2);

  const outcome = await resetDemo({ store });
  expect(outcome.postsPurged).toBe(1);
  expect(await store.getPostMeta('t3_demo1')).toBeUndefined();
  expect(await store.getPostMeta('t3_real')).toBeDefined();
  expect(await store.getDailyArchive(14)).toEqual(['t3_real']);
  expect(await store.getDemoSeeded()).toBe(false);
  expect((await store.getProfile(demoPlayer.id)).username).toBeUndefined();
});
