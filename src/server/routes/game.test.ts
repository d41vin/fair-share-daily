import { redis } from '@devvit/web/server';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { Hono } from 'hono';
import { expect } from 'vitest';
import { createRedisStore, type RedisStore } from '../services/redisStore';
import { getDailyPack } from '../../shared/data/packs';
import { cutFromPoints } from '../../shared/geometry/hough';
import { boardOrigin } from '../../shared/geometry/scorer';
import { createGameRouter, type RequestContext } from './game';

const test = createDevvitTest();

const POST_ID = 't3_gamepost';
const NOW = 1_766_000_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function makeApp(overrides: Partial<RequestContext> = {}): Hono {
  const app = new Hono();
  app.route(
    '/api',
    createGameRouter({
      store: createRedisStore(redis),
      context: {
        postId: POST_ID,
        userId: 't2_alice',
        username: 'alice',
        subredditName: 'fairshare',
        postData: undefined,
        ...overrides,
      },
      now: () => NOW,
      flair: { setUserFlair: async () => {} },
    })
  );
  return app;
}

async function seedDailyMeta(store: RedisStore, title = 'Fair Share #8'): Promise<void> {
  await store.savePostMeta(POST_ID, {
    kind: 'daily',
    dayNumber: 8,
    packId: 'daily:8',
    themeId: 'bakery',
    title,
    createdAt: NOW,
    playCount: 0,
    isSeededDemo: false,
  });
}

async function postJson(app: Hono, path: string, body: unknown): Promise<Response> {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('game: bootstrap for a guest returns the pack without hidden par cuts', async () => {
  const app = makeApp({ userId: undefined, username: undefined });
  const res = await app.request('/api/bootstrap');
  expect(res.status).toBe(200);
  const body: unknown = await res.json();
  expect(body).toMatchObject({
    postId: POST_ID,
    puzzlePack: { kind: 'daily' },
    userState: { isLoggedIn: false, username: null, completedRounds: 0 },
  });
  if (!isRecord(body) || !isRecord(body.puzzlePack)) throw new Error('bad shape');
  expect(body.puzzlePack.rounds).toHaveLength(5);
  expect(JSON.stringify(body)).not.toContain('"parCuts"');
});

test('game: bootstrap reports locked rounds for a logged-in player', async () => {
  const store = createRedisStore(redis);
  await seedDailyMeta(store);
  await store.lockRound(
    POST_ID,
    't2_alice',
    {
      roundIndex: 0,
      roundScore: 97,
      areaScore: 100,
      constraintScore: 90,
      cuts: [{ theta: 0, rho: 0 }],
      lockedAt: NOW,
    },
    ['30:20']
  );

  const res = await makeApp().request('/api/bootstrap');
  expect(res.status).toBe(200);
  const body: unknown = await res.json();
  expect(body).toMatchObject({
    userState: { isLoggedIn: true, username: 'alice', completedRounds: 1 },
  });
  expect(JSON.stringify(body)).toContain('parCuts');
});

test('game: bootstrap is 404 without a post context', async () => {
  const res = await makeApp({ postId: undefined }).request('/api/bootstrap');
  expect(res.status).toBe(404);
});

test('game: submit-round scores on the server, locks once and counts the heatmap once', async () => {
  const store = createRedisStore(redis);
  await seedDailyMeta(store);
  const app = makeApp();
  const cuts = [{ theta: 0, rho: 0 }];

  const first = await postJson(app, '/api/submit-round', { roundIndex: 0, cuts });
  expect(first.status).toBe(200);
  const firstBody: unknown = await first.json();
  expect(firstBody).toMatchObject({ roundIndex: 0, recorded: true, locked: true });
  if (!isRecord(firstBody)) throw new Error('bad shape');
  expect(Array.isArray(firstBody.pieces)).toBe(true);
  expect(typeof firstBody.roundScore).toBe('number');

  const second = await postJson(app, '/api/submit-round', { roundIndex: 0, cuts });
  expect(second.status).toBe(200);
  const secondBody: unknown = await second.json();
  expect(secondBody).toMatchObject({ recorded: false, locked: true });

  const bins = await store.getHeatmap(POST_ID, 1);
  expect(Object.values(bins).reduce((sum, n) => sum + n, 0)).toBe(1);
});

test('game: guest submissions feed the heatmap but are not persisted', async () => {
  const store = createRedisStore(redis);
  await seedDailyMeta(store);
  const res = await postJson(makeApp({ userId: undefined, username: undefined }), '/api/submit-round', {
    roundIndex: 0,
    cuts: [{ theta: 0, rho: 0 }],
  });
  expect(res.status).toBe(200);
  const bins = await store.getHeatmap(POST_ID, 1);
  expect(Object.values(bins).reduce((sum, n) => sum + n, 0)).toBe(1);
  expect(await store.getPlayRecord(POST_ID, 't2_alice')).toBeUndefined();
});

test('game: practice rounds never touch the crowd heatmap', async () => {
  const store = createRedisStore(redis);
  await seedDailyMeta(store);
  const res = await postJson(makeApp(), '/api/submit-round', {
    roundIndex: 0,
    cuts: [{ theta: 0, rho: 0 }],
    isPractice: true,
  });
  expect(res.status).toBe(200);
  expect(await store.getHeatmap(POST_ID, 1)).toEqual({});
});

test('game: submit-round rejects a cut through a pillar', async () => {
  await seedDailyMeta(createRedisStore(redis));
  const round = getDailyPack(8).rounds[1];
  const pillar = round.items.find((item) => item.kind === 'pillar');
  expect(pillar).toBeDefined();
  if (!pillar) return;
  const cut = cutFromPoints(
    { x: pillar.at.x - 120, y: pillar.at.y + 40 },
    { x: pillar.at.x + 120, y: pillar.at.y - 40 },
    boardOrigin(round)
  );
  const res = await postJson(makeApp(), '/api/submit-round', {
    roundIndex: 1,
    cuts: [cut],
  });
  expect(res.status).toBe(400);
  const body: unknown = await res.json();
  expect(body).toMatchObject({ error: expect.stringContaining('protected') });
});

test('game: submit-round rejects malformed bodies', async () => {
  await seedDailyMeta(createRedisStore(redis));
  const app = makeApp();
  expect((await postJson(app, '/api/submit-round', { roundIndex: 9, cuts: [] })).status).toBe(400);
  const res = await app.request('/api/submit-round', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: 'not json',
  });
  expect(res.status).toBe(400);
});

test('game: complete-daily requires every round', async () => {
  await seedDailyMeta(createRedisStore(redis));
  const res = await makeApp().request('/api/complete-daily', { method: 'POST' });
  expect(res.status).toBe(400);
});

test('game: complete-daily is idempotent and updates the leaderboard', async () => {
  const store = createRedisStore(redis);
  await seedDailyMeta(store);
  const scores = [80, 90, 100, 70, 60];
  for (let round = 0; round < 5; round++) {
    await store.lockRound(
      POST_ID,
      't2_alice',
      {
        roundIndex: round,
        roundScore: scores[round] ?? 0,
        areaScore: scores[round] ?? 0,
        constraintScore: 100,
        cuts: [{ theta: 0, rho: 0 }],
        lockedAt: NOW,
      },
      []
    );
  }

  const app = makeApp();
  const first = await app.request('/api/complete-daily', { method: 'POST' });
  expect(first.status).toBe(200);
  const firstBody: unknown = await first.json();
  expect(firstBody).toMatchObject({
    compositeScore: 80,
    rank: 1,
    totalPlayers: 1,
    streak: 1,
    bestStreak: 1,
  });
  if (!isRecord(firstBody)) throw new Error('bad shape');
  expect(firstBody.leaderboardTop10).toHaveLength(1);

  const second = await app.request('/api/complete-daily', { method: 'POST' });
  expect(second.status).toBe(200);
  expect(await second.json()).toMatchObject({ compositeScore: 80, rank: 1 });

  const meta = await store.getPostMeta(POST_ID);
  expect(meta?.playCount).toBe(1);
});

test('game: complete-daily requires login', async () => {
  await seedDailyMeta(createRedisStore(redis));
  const res = await makeApp({ userId: undefined, username: undefined }).request(
    '/api/complete-daily',
    { method: 'POST' }
  );
  expect(res.status).toBe(401);
});

test('game: sync-guest-run replays rounds, completes the run and reports the count', async () => {
  const store = createRedisStore(redis);
  await seedDailyMeta(store);
  const res = await postJson(makeApp(), '/api/sync-guest-run', {
    postId: POST_ID,
    rounds: getDailyPack(8).rounds.map((round, roundIndex) => ({
      roundIndex,
      cuts: round.parCuts ?? (round.priorCut ? [round.priorCut] : []),
    })),
  });
  expect(res.status).toBe(200);
  const body: unknown = await res.json();
  expect(body).toMatchObject({ syncedRounds: 5, totalPlayers: 1, streak: 1 });
  const play = await store.getPlayRecord(POST_ID, 't2_alice');
  expect(play?.completed).toBe(true);
  expect(play?.rounds).toHaveLength(5);
});

test('game: sync-guest-run rejects a run saved for another post', async () => {
  await seedDailyMeta(createRedisStore(redis));
  const res = await postJson(makeApp(), '/api/sync-guest-run', {
    postId: 't3_otherpost',
    rounds: [{ roundIndex: 0, cuts: [{ theta: 0, rho: 0 }] }],
  });
  expect(res.status).toBe(400);
});

test('game: archive lists daily and UGC posts with completion state', async () => {
  const store = createRedisStore(redis);
  await seedDailyMeta(store);
  await store.savePostMeta('t3_ugcpost', {
    kind: 'ugc',
    title: 'Community Cut: Croissant',
    themeId: 'bento',
    createdAt: NOW,
    playCount: 3,
    isSeededDemo: false,
  });
  await store.addDailyArchive(POST_ID, 8);
  await store.addUgcArchive('t3_ugcpost', NOW);

  const res = await makeApp().request('/api/archive');
  expect(res.status).toBe(200);
  const body: unknown = await res.json();
  expect(body).toMatchObject({
    daily: [{ postId: POST_ID, kind: 'daily', dayNumber: 8, completed: false }],
    ugc: [{ postId: 't3_ugcpost', kind: 'ugc', playCount: 3 }],
  });
});

test('game: daily packs are deterministic and shaped for all five round kinds', () => {
  const a = getDailyPack(8);
  const b = getDailyPack(8);
  expect(a).toEqual(b);
  expect(a.rounds.map((round) => round.kind)).toEqual([
    'ham_sandwich',
    'pillar_split',
    'unequal_heirs',
    'master_portion',
    'reddit_split',
  ]);
  expect(getDailyPack(9).themeId).not.toBe(a.themeId);
});
