import { serve } from '@hono/node-server';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import { Hono } from 'hono';
import { getDailyPack } from '../shared/data/packs';
import { createGameRouter } from './routes/game';
import { createInternalRouter } from './routes/internal';
import { createSocialRouter } from './routes/social';
import { createUgcRouter } from './routes/ugc';
import { createRedisStore } from './services/redisStore';

const app = new Hono();
const store = createRedisStore(redis);
const now = (): number => Date.now();

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api', createGameRouter({ store, context, now, flair: reddit }));
app.route('/api', createSocialRouter({ store, context, reddit, now }));
app.route('/api', createUgcRouter({ store, context, reddit, now }));
app.route(
  '/internal',
  createInternalRouter({ store, context, reddit, now, getDailyPack })
);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
