/**
 * Internal endpoints: triggers, moderator menu actions and the daily cron.
 * Paths must stay in sync with devvit.json.
 */
import type { T3, TriggerResponse, UiResponse } from '@devvit/web/shared';
import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import type { DailyPack } from '../../shared/types';
import { isRecord, type RedisStore } from '../services/redisStore';
import { themeLabel, type PostData, type RequestContext } from './game';

/** The slice of the Reddit client the internal routes need. */
export interface InternalReddit {
  submitCustomPost(options: {
    subredditName: string;
    title: string;
    entry?: string;
    postData?: PostData;
    textFallback?: { text: string };
  }): Promise<{ id: T3; url: string }>;
}

export type InternalDeps = {
  store: RedisStore;
  context: RequestContext;
  reddit: InternalReddit;
  now: () => number;
  getDailyPack: (dayNumber: number) => DailyPack;
};

export type DailyPostOutcome = {
  created: boolean;
  message: string;
  postId?: string;
};

/** UTC calendar stamp, used to make the daily post idempotent per day. */
export function utcYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function readEventPostId(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  const postId = body.postId;
  return typeof postId === 'string' && postId.length > 0 ? postId : undefined;
}

/**
 * Create today's daily post exactly once per UTC day. The `meta:daily_locks`
 * hash is claimed with HSETNX so a cron tick and a moderator click racing each
 * other cannot create two posts.
 */
export async function ensureDailyPost(deps: InternalDeps): Promise<DailyPostOutcome> {
  const ymd = utcYmd(deps.now());
  const existing = await deps.store.getDailyLock(ymd);
  if (existing !== undefined) {
    return { created: false, message: "Today's Fair Share is already posted." };
  }

  const dayNumber = (await deps.store.getDayCounter()) + 1;
  const claimed = await deps.store.claimDailyLock(ymd, `pending:${dayNumber}`);
  if (!claimed) {
    return { created: false, message: "Today's Fair Share is already being posted." };
  }

  try {
    const pack = deps.getDailyPack(dayNumber);
    const title = `Fair Share #${dayNumber} · ${themeLabel(pack.themeId)}`;
    const post = await deps.reddit.submitCustomPost({
      subredditName: deps.context.subredditName,
      title,
      entry: 'default',
      postData: {
        kind: 'daily',
        dayNumber,
        packId: `daily:${dayNumber}`,
        themeId: pack.themeId,
      },
      textFallback: {
        text: `${title} — a five-round tabletop slicing puzzle. Open on Reddit to play.`,
      },
    });
    await deps.store.setDayCounter(dayNumber);
    await deps.store.savePostMeta(post.id, {
      kind: 'daily',
      dayNumber,
      packId: `daily:${dayNumber}`,
      themeId: pack.themeId,
      title,
      author: 'Fair Share',
      createdAt: deps.now(),
      playCount: 0,
      isSeededDemo: false,
    });
    await deps.store.addDailyArchive(post.id, dayNumber);
    await deps.store.setDailyLock(ymd, post.id);
    return { created: true, message: `Posted ${title}`, postId: post.id };
  } catch (error) {
    await deps.store.releaseDailyLock(ymd);
    throw error;
  }
}

export function createInternalRouter(deps: InternalDeps): Hono {
  const internal = new Hono();

  internal.post('/triggers/on-app-install', (c) => {
    const response: TriggerResponse = {};
    return c.json(response, 200);
  });

  internal.post('/triggers/on-post-delete', async (c) => {
    const body: unknown = await c.req.json().catch(() => undefined);
    const postId = readEventPostId(body);
    if (postId !== undefined) {
      await deps.store.purgePost(postId);
    }
    const response: TriggerResponse = {};
    return c.json(response, 200);
  });

  internal.post('/menu/post-daily', async (c) => {
    const outcome = await ensureDailyPost(deps);
    const response: UiResponse = {
      showToast: {
        text: outcome.message,
        appearance: outcome.created ? 'success' : 'neutral',
      },
    };
    return c.json(response, 200);
  });

  internal.post('/menu/seed-demo', async (c) => {
    const seeded = await deps.store.getDemoSeeded();
    const response: UiResponse = {
      showToast: {
        text: seeded
          ? 'Demo content is already seeded.'
          : 'Demo seeding ships with the polish milestone. Nothing was changed.',
        appearance: 'neutral',
      },
    };
    return c.json(response, 200);
  });

  internal.post('/scheduler/daily-post', async (c) => {
    await ensureDailyPost(deps);
    const response: TaskResponse = {};
    return c.json(response, 200);
  });

  return internal;
}
