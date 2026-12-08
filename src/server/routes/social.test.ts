import { redis } from '@devvit/web/server';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { Hono } from 'hono';
import { expect } from 'vitest';
import { createRedisStore, type RedisStore } from '../services/redisStore';
import type { RequestContext } from './game';
import { createSocialRouter, formatShareCard, type SocialReddit } from './social';

const test = createDevvitTest();

const POST_ID = 't3_socialpost';
const NOW = 1_766_000_000_000;

type Call =
  | { kind: 'comment'; id: string; text: string }
  | { kind: 'subscribe' };

function fakeReddit(options: { failComment?: boolean } = {}): SocialReddit & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async submitComment(input) {
      calls.push({ kind: 'comment', id: input.id, text: input.text });
      if (options.failComment === true) throw new Error('comment failed');
      return { id: 't1_comment' };
    },
    async subscribeToCurrentSubreddit() {
      calls.push({ kind: 'subscribe' });
    },
    async setUserFlair() {
      // no-op
    },
  };
}

function makeApp(reddit: SocialReddit, overrides: Partial<RequestContext> = {}): Hono {
  const app = new Hono();
  app.route(
    '/api',
    createSocialRouter({
      store: createRedisStore(redis),
      context: {
        postId: POST_ID,
        userId: 't2_alice',
        username: 'alice',
        subredditName: 'fairshare',
        postData: undefined,
        ...overrides,
      },
      reddit,
      now: () => NOW,
    })
  );
  return app;
}

async function seedCompletedPlay(store: RedisStore): Promise<void> {
  await store.savePostMeta(POST_ID, {
    kind: 'daily',
    dayNumber: 8,
    title: 'Fair Share #8',
    createdAt: NOW,
    playCount: 0,
    isSeededDemo: false,
  });
  await store.lockRound(
    POST_ID,
    't2_alice',
    {
      roundIndex: 0,
      roundScore: 91.3,
      areaScore: 93,
      constraintScore: 88,
      cuts: [{ theta: 0.4, rho: 12 }],
      lockedAt: NOW,
    },
    []
  );
  await store.claimCompletion(POST_ID, 't2_alice', NOW);
  await store.finalizeCompletion(POST_ID, 't2_alice', 91.3);
  await store.addScore(POST_ID, 't2_alice', 91.3, 100);
}

test('social: share card is spoiler-free and always credits u/username', () => {
  const card = formatShareCard({
    dayNumber: 8,
    compositeScore: 91.3,
    streak: 4,
    rank: 7,
    totalPlayers: 42,
    username: 'alice',
  });
  expect(card).toContain('u/alice');
  expect(card).toContain('91.3/100');
  expect(card).toContain('Rank #7 of 42');
  expect(card).not.toContain('theta');
  expect(card).not.toContain('cut');
});

test('social: share-comment posts once and guards duplicates', async () => {
  const store = createRedisStore(redis);
  await seedCompletedPlay(store);
  const reddit = fakeReddit();
  const app = makeApp(reddit);

  const first = await app.request('/api/share-comment', { method: 'POST' });
  expect(first.status).toBe(200);
  expect(await first.json()).toMatchObject({ shared: true, alreadyShared: false });
  expect(reddit.calls).toHaveLength(1);
  const call = reddit.calls[0];
  expect(call?.kind).toBe('comment');
  if (call?.kind === 'comment') {
    expect(call.text).toContain('u/alice');
    expect(call.id).toBe(POST_ID);
  }

  const second = await app.request('/api/share-comment', { method: 'POST' });
  expect(second.status).toBe(200);
  expect(await second.json()).toMatchObject({ shared: true, alreadyShared: true });
  expect(reddit.calls).toHaveLength(1);
});

test('social: share-comment requires login and a finished run', async () => {
  const store = createRedisStore(redis);
  await seedCompletedPlay(store);

  const guest = await makeApp(fakeReddit(), {
    userId: undefined,
    username: undefined,
  }).request('/api/share-comment', { method: 'POST' });
  expect(guest.status).toBe(401);

  const unfinished = await makeApp(fakeReddit(), {
    postId: 't3_otherpost',
  }).request('/api/share-comment', { method: 'POST' });
  expect(unfinished.status).toBe(400);
});

test('social: a failed comment releases the share claim for a retry', async () => {
  const store = createRedisStore(redis);
  await seedCompletedPlay(store);
  const failing = fakeReddit({ failComment: true });
  const app = makeApp(failing);

  const res = await app.request('/api/share-comment', { method: 'POST' });
  expect(res.status).toBe(502);
  expect(failing.calls).toHaveLength(1);

  const retryReddit = fakeReddit();
  const retry = await makeApp(retryReddit).request('/api/share-comment', { method: 'POST' });
  expect(retry.status).toBe(200);
  expect(retryReddit.calls).toHaveLength(1);
});

test('social: subscribe calls Reddit and remembers the state', async () => {
  const store = createRedisStore(redis);
  const reddit = fakeReddit();
  const res = await makeApp(reddit).request('/api/subscribe', { method: 'POST' });
  expect(res.status).toBe(200);
  expect(reddit.calls).toEqual([{ kind: 'subscribe' }]);
  const profile = await store.getProfile('t2_alice');
  expect(profile.subscribed).toBe(true);
  expect(profile.username).toBe('alice');
});

test('social: subscribe requires login', async () => {
  const res = await makeApp(fakeReddit(), {
    userId: undefined,
    username: undefined,
  }).request('/api/subscribe', { method: 'POST' });
  expect(res.status).toBe(401);
});
