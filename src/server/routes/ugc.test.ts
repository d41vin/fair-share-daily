import { Hono } from 'hono';
import { expect, test } from 'vitest';
import { createUgcRouter, UGC_NOT_READY_MESSAGE } from './ugc';

test('ugc: create answers 501 until sculptor validation ships', async () => {
  const app = new Hono();
  app.route('/api', createUgcRouter());
  const res = await app.request('/api/ugc/create', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'My puzzle', themeId: 'bento' }),
  });
  expect(res.status).toBe(501);
  const body: unknown = await res.json();
  expect(body).toMatchObject({ error: UGC_NOT_READY_MESSAGE, code: 'not_implemented' });
});
