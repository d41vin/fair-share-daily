import { reddit, redis } from '@devvit/web/server';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { Hono } from 'hono';
import { expect } from 'vitest';
import { createRedisStore } from '../services/redisStore';
import { getDailyPack } from '../../shared/data/packs';
import { createInternalRouter, utcYmd, type InternalReddit } from './internal';

const test = createDevvitTest();

const NOW = 1_766_000_000_000;

function makeApp(redditClient: InternalReddit = reddit): {
  app: Hono;
  store: ReturnType<typeof createRedisStore>;
} {
  const store = createRedisStore(redis);
  const app = new Hono();
  app.route(
    '/internal',
    createInternalRouter({
      store,
      context: {
        postId: undefined,
        userId: 't2_mod',
        username: 'mod',
        subredditName: 'fairshare',
        postData: undefined,
      },
      reddit: redditClient,
      now: () => NOW,
      getDailyPack,
    })
  );
  return { app, store };
}

test('internal: utcYmd is a UTC calendar stamp', () => {
  expect(utcYmd(Date.UTC(2026, 11, 8, 23, 59))).toBe('2026-12-08');
  expect(utcYmd(Date.UTC(2026, 11, 9, 0, 1))).toBe('2026-12-09');
});

test('internal: on-app-install creates the first daily post', async () => {
  const { app, store } = makeApp();
  const res = await app.request('/internal/triggers/on-app-install', { method: 'POST' });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({});
  expect(await store.getDayCounter()).toBe(1);
  expect(await store.getDailyArchive(14)).toHaveLength(1);
});

test('internal: menu/post-daily creates one post per day and is idempotent', async () => {
  const { app, store } = makeApp();

  const first = await app.request('/internal/menu/post-daily', { method: 'POST' });
  expect(first.status).toBe(200);
  const firstBody: unknown = await first.json();
  expect(firstBody).toMatchObject({ showToast: { appearance: 'success' } });
  expect(await store.getDayCounter()).toBe(1);
  expect(await store.getDailyArchive(14)).toHaveLength(1);

  const second = await app.request('/internal/menu/post-daily', { method: 'POST' });
  expect(second.status).toBe(200);
  const secondBody: unknown = await second.json();
  expect(secondBody).toMatchObject({ showToast: { appearance: 'neutral' } });
  expect(await store.getDailyArchive(14)).toHaveLength(1);
  expect(await store.getDayCounter()).toBe(1);
});

test('internal: scheduler/daily-post respects the same daily lock', async () => {
  const { app, store } = makeApp();
  await app.request('/internal/scheduler/daily-post', { method: 'POST' });
  expect(await store.getDailyArchive(14)).toHaveLength(1);
  await app.request('/internal/scheduler/daily-post', { method: 'POST' });
  expect(await store.getDailyArchive(14)).toHaveLength(1);
});

test('internal: a failed post creation releases the daily lock for retry', async () => {
  const failing: InternalReddit = {
    async submitCustomPost() {
      throw new Error('reddit unavailable');
    },
    async submitComment() {
      throw new Error('reddit unavailable');
    },
  };
  const { app, store } = makeApp(failing);
  const failed = await app.request('/internal/menu/post-daily', { method: 'POST' });
  expect(failed.status).toBe(500);
  expect(await store.getDailyLock(utcYmd(NOW))).toBeUndefined();

  const retry = await makeApp().app.request('/internal/menu/post-daily', { method: 'POST' });
  expect(retry.status).toBe(200);
  expect(await store.getDailyArchive(14)).toHaveLength(1);
});

test('internal: on-post-delete purges all per-post data', async () => {
  const { app, store } = makeApp();
  await store.savePostMeta('t3_dead', {
    kind: 'daily',
    dayNumber: 3,
    title: 'Fair Share #3',
    createdAt: NOW,
    playCount: 2,
    isSeededDemo: false,
  });
  await store.addDailyArchive('t3_dead', 3);
  await store.lockRound(
    't3_dead',
    't2_alice',
    {
      roundIndex: 0,
      roundScore: 80,
      areaScore: 80,
      constraintScore: 80,
      cuts: [{ theta: 0, rho: 0 }],
      lockedAt: NOW,
    },
    ['1:1']
  );
  await store.addScore('t3_dead', 't2_alice', 80, 0);

  const res = await app.request('/internal/triggers/on-post-delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ postId: 't3_dead' }),
  });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({});
  expect(await store.getPostMeta('t3_dead')).toBeUndefined();
  expect(await store.getHeatmap('t3_dead', 1)).toEqual({});
  expect(await store.getPlayRecord('t3_dead', 't2_alice')).toBeUndefined();
  expect(await store.getScore('t3_dead', 't2_alice')).toBeUndefined();
  expect(await store.getDailyArchive(14)).toEqual([]);
});

test('internal: reset-demo is a no-op when nothing was seeded', async () => {
  const { app } = makeApp();
  const res = await app.request('/internal/menu/reset-demo', { method: 'POST' });
  expect(res.status).toBe(200);
  const body: unknown = await res.json();
  expect(body).toMatchObject({ showToast: { text: 'No demo data found.' } });
});
