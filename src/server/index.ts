import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { Hono } from 'hono';
import { internal } from './routes/internal';

const app = new Hono();

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
