import { redis } from '@devvit/web/server';
import { createDevvitTest } from '@devvit/test/server/vitest';
import { Hono } from 'hono';
import { expect } from 'vitest';
import { createRedisStore } from '../services/redisStore';
import type { RequestContext } from './game';
import { createUgcRouter, UGC_DAILY_LIMIT, type UgcReddit } from './ugc';

const test = createDevvitTest();

const NOW = 1_766_000_000_000;

const POST_IDS = ['t3_ugc1', 't3_ugc2', 't3_ugc3'] as const;

const SQUARE = [
  { x: 120, y: 120 },
  { x: 880, y: 120 },
  { x: 880, y: 880 },
  { x: 120, y: 880 },
];

type Submitted = { title: string; options: Parameters<UgcReddit['submitCustomPost']>[0] };

function makeReddit(): { client: UgcReddit; submitted: Submitted[] } {
  const submitted: Submitted[] = [];
  let counter = 0;
  const client: UgcReddit = {
    async submitCustomPost(options) {
      const id = POST_IDS[counter] ?? 't3_ugc9';
      counter += 1;
      submitted.push({ title: options.title, options });
      return { id, url: `https://www.reddit.com/r/fairshare/comments/${id}` };
    },
  };
  return { client, submitted };
}

function makeApp(
  redditClient: UgcReddit,
  overrides: Partial<RequestContext> = {}
): { app: Hono; store: ReturnType<typeof createRedisStore> } {
  const store = createRedisStore(redis);
  const app = new Hono();
  app.route(
    '/api',
    createUgcRouter({
      store,
      context: {
        postId: undefined,
        userId: 't2_maker',
        username: 'maker',
        subredditName: 'fairshare',
        postData: undefined,
        ...overrides,
      },
      reddit: redditClient,
      now: () => NOW,
    })
  );
  return { app, store };
}

function validBody(overrides: Record<string, unknown> = {}): unknown {
  return {
    title: 'My Crowd Split',
    themeId: 'bento',
    mode: 'reddit_split',
    shapes: [SQUARE],
    items: [{ id: 'treat-1', kind: 'topping', at: { x: 500, y: 500 }, radius: 30 }],
    creatorCuts: [{ theta: 0, rho: 0 }],
    ...overrides,
  };
}

async function postJson(app: Hono, body: unknown): Promise<Response> {
  return app.request('/api/ugc/create', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('ugc: guests are rejected before anything else', async () => {
  const reddit = makeReddit();
  const { app } = makeApp(reddit.client, { userId: undefined, username: undefined });
  const res = await postJson(app, validBody());
  expect(res.status).toBe(401);
  expect(await res.json()).toMatchObject({ code: 'login_required' });
  expect(reddit.submitted).toHaveLength(0);
});

test('ugc: creates a playable post, stores the spec, heatmap and archive entry', async () => {
  const reddit = makeReddit();
  const { app, store } = makeApp(reddit.client);
  const res = await postJson(app, validBody({ title: '  My\n Crowd\tSplit  ' }));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    postId: 't3_ugc1',
    postUrl: 'https://www.reddit.com/r/fairshare/comments/t3_ugc1',
  });

  expect(reddit.submitted).toHaveLength(1);
  const submitted = reddit.submitted[0];
  expect(submitted?.options).toMatchObject({
    subredditName: 'fairshare',
    title: '[Community Cut] My Crowd Split',
    entry: 'default',
    runAs: 'USER',
    postData: { kind: 'ugc', themeId: 'bento' },
  });

  const spec = await store.getUgcSpec('t3_ugc1');
  expect(spec).toMatchObject({
    title: 'My Crowd Split',
    themeId: 'bento',
    creatorUserId: 't2_maker',
    round: { kind: 'reddit_split', cutBudget: 1 },
  });
  expect(spec?.round.priorCut).toBeDefined();
  expect(await store.getPostMeta('t3_ugc1')).toMatchObject({
    kind: 'ugc',
    title: '[Community Cut] My Crowd Split',
    author: 'maker',
  });
  expect(Object.keys(await store.getHeatmap('t3_ugc1', 1)).length).toBeGreaterThan(0);
  expect(await store.getUgcArchive(14)).toContain('t3_ugc1');
});

test('ugc: an objective puzzle is accepted and keeps a verified creator par', async () => {
  const reddit = makeReddit();
  const { app, store } = makeApp(reddit.client);
  const res = await postJson(
    app,
    validBody({
      mode: 'ham_sandwich',
      items: [
        { id: 'fig-a', kind: 'topping', at: { x: 340, y: 340 }, radius: 34, group: 'fig' },
        { id: 'fig-b', kind: 'topping', at: { x: 660, y: 660 }, radius: 34, group: 'fig' },
        { id: 'sprig-a', kind: 'topping', at: { x: 660, y: 340 }, radius: 28, group: 'sprig' },
        { id: 'sprig-b', kind: 'topping', at: { x: 340, y: 660 }, radius: 28, group: 'sprig' },
      ],
    })
  );
  expect(res.status).toBe(200);
  const spec = await store.getUgcSpec('t3_ugc1');
  expect(spec?.round.kind).toBe('ham_sandwich');
  expect(spec?.round.parCuts).toHaveLength(1);
  expect(spec?.parCut).toBeDefined();
});

test('ugc: malformed bodies are rejected with a field path', async () => {
  const reddit = makeReddit();
  const { app } = makeApp(reddit.client);

  const emptyTitle = await postJson(app, validBody({ title: '   ' }));
  expect(emptyTitle.status).toBe(400);
  expect(await emptyTitle.json()).toMatchObject({ code: 'invalid_body' });

  const badPolygon = await postJson(
    app,
    validBody({ shapes: [[{ x: 0, y: 0 }, { x: 10, y: 10 }]] })
  );
  expect(badPolygon.status).toBe(400);
  expect(await badPolygon.json()).toMatchObject({ code: 'invalid_body' });

  expect(reddit.submitted).toHaveLength(0);
});

test('ugc: geometry that fails the shared gate is rejected', async () => {
  const reddit = makeReddit();
  const { app } = makeApp(reddit.client);
  const res = await postJson(
    app,
    validBody({ items: [{ id: 'outside', kind: 'topping', at: { x: 10, y: 10 }, radius: 30 }] })
  );
  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ code: 'invalid_puzzle' });
  expect(reddit.submitted).toHaveLength(0);
});

test('ugc: publishing is limited per user per UTC day', async () => {
  const reddit = makeReddit();
  const { app } = makeApp(reddit.client);
  const statuses: number[] = [];
  for (let attempt = 0; attempt < UGC_DAILY_LIMIT + 1; attempt++) {
    const res = await postJson(app, validBody());
    statuses.push(res.status);
  }
  expect(statuses).toEqual([200, 200, 200, 429]);
  expect(reddit.submitted).toHaveLength(UGC_DAILY_LIMIT);
});

test('ugc: a Reddit failure answers 502 without pretending success', async () => {
  const failing: UgcReddit = {
    async submitCustomPost() {
      throw new Error('reddit unavailable');
    },
  };
  const { app } = makeApp(failing);
  const res = await postJson(app, validBody());
  expect(res.status).toBe(502);
  expect(await res.json()).toMatchObject({ code: 'reddit_failed' });
});
