import { context } from '@devvit/web/server';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { Hono } from 'hono';

export const internal = new Hono();

internal.post('/triggers/on-app-install', async (c) => {
  return c.json<TriggerResponse>(
    {
      status: 'success',
      message: `Fair Share installed on r/${context.subredditName}`,
    },
    200
  );
});

internal.post('/triggers/on-post-delete', async (c) => {
  const event = await c.req.json<{ postId?: string }>();
  // Per-post Redis cleanup is wired in the server milestone.
  console.log(`onPostDelete: ${event.postId ?? 'unknown'}`);
  return c.json({ status: 'ok' });
});

internal.post('/menu/post-daily', async (c) => {
  return c.json<UiResponse>({ showToast: 'Daily post creator is not wired yet.' }, 200);
});

internal.post('/menu/seed-demo', async (c) => {
  return c.json<UiResponse>({ showToast: 'Demo seeder is not wired yet.' }, 200);
});

internal.post('/scheduler/daily-post', async (c) => {
  return c.json({ status: 'ok' });
});
