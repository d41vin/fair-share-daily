/**
 * Community puzzle publishing.
 *
 * The client sculptor posts one round's worth of geometry. The server never
 * trusts it: the body is narrowed with zod, the board is rebuilt from the
 * known round templates, the shared solver gate (`validateUgcSpec`) must pass,
 * and publishing is rate limited per user per UTC day before the solver runs.
 */
import type { T3 } from '@devvit/web/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { toHoughBin } from '../../shared/geometry/hough';
import { computePriorCut } from '../../shared/geometry/solver';
import { boardRadius, scoreRound } from '../../shared/geometry/scorer';
import type {
  BoardItemKind,
  CutLine,
  RoundKind,
  RoundSpec,
  ThemeId,
} from '../../shared/types';
import {
  sanitizeTitle,
  UGC_MAX_ITEMS,
  UGC_MIN_SOLVER_SCORE,
  validateUgcSpec,
} from '../../shared/ugc';
import type { RedisStore, UgcSpec } from '../services/redisStore';
import { utcYmd } from './internal';
import type { PostData, RequestContext } from './game';

export const UGC_DAILY_LIMIT = 3;

/** The slice of the Reddit client the UGC route needs. */
export interface UgcReddit {
  submitCustomPost(options: {
    subredditName: string;
    title: string;
    entry?: string;
    postData?: PostData;
    textFallback?: { text: string };
    runAs?: 'USER' | 'APP';
    userGeneratedContent?: { text: string; imageUrls?: string[] };
  }): Promise<{ id: T3; url: string }>;
}

export type UgcDeps = {
  store: RedisStore;
  context: RequestContext;
  reddit: UgcReddit;
  now: () => number;
};

// ---------------------------------------------------------------------------
// Body schema
// ---------------------------------------------------------------------------

const THEME_IDS: readonly [ThemeId, ...ThemeId[]] = [
  'bakery',
  'blueprints',
  'stained-glass',
  'bento',
  'archipelago',
  'quilt',
  'botanical',
];

const ROUND_KINDS: readonly [RoundKind, ...RoundKind[]] = [
  'ham_sandwich',
  'pillar_split',
  'unequal_heirs',
  'master_portion',
  'reddit_split',
];

const ITEM_KINDS: readonly [BoardItemKind, ...BoardItemKind[]] = [
  'topping',
  'pillar',
  'treasure',
  'garnish',
  'fragile',
];

const pointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

const polygonSchema = z.array(pointSchema).min(3).max(64);

const itemSchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(ITEM_KINDS),
  at: pointSchema,
  radius: z.number().positive().max(200),
  group: z.string().min(1).max(40).optional(),
  targetPiece: z.number().int().min(0).max(7).optional(),
});

const cutLineSchema = z.object({
  theta: z.number().finite(),
  rho: z.number().finite(),
});

const createUgcSchema = z.object({
  title: z.string().min(1).max(400),
  themeId: z.enum(THEME_IDS),
  mode: z.enum(ROUND_KINDS),
  shapes: z.array(polygonSchema).min(1).max(8),
  items: z.array(itemSchema).max(UGC_MAX_ITEMS),
  creatorCuts: z.array(cutLineSchema).min(1).max(3),
});

type UgcBody = z.infer<typeof createUgcSchema>;

// ---------------------------------------------------------------------------
// Round reconstruction
// ---------------------------------------------------------------------------

const ROUND_TEMPLATES: Record<RoundKind, { cutBudget: number; targets: number[] }> = {
  ham_sandwich: { cutBudget: 1, targets: [0.5, 0.5] },
  pillar_split: { cutBudget: 2, targets: [1 / 3, 1 / 3, 1 / 3] },
  unequal_heirs: { cutBudget: 2, targets: [0.5, 0.3, 0.2] },
  master_portion: { cutBudget: 3, targets: [0.25, 0.25, 0.25, 0.25] },
  reddit_split: { cutBudget: 1, targets: [] },
};

function buildRound(body: UgcBody): RoundSpec {
  const template = ROUND_TEMPLATES[body.mode];
  const round: RoundSpec = {
    kind: body.mode,
    cutBudget: template.cutBudget,
    targets: [...template.targets],
    shapes: body.shapes,
    items: body.items,
  };
  if (body.mode === 'reddit_split') {
    round.priorCut = computePriorCut(round);
  }
  return round;
}

/** Keep the creator's cut as the reveal only when it really is a good solution. */
function attachPar(round: RoundSpec, creatorCuts: CutLine[]): void {
  if (round.kind === 'reddit_split') return;
  try {
    const scored = scoreRound(round, creatorCuts, { roundIndex: 0 });
    if (!scored.invalidCuts && scored.roundScore >= UGC_MIN_SOLVER_SCORE) {
      round.parCuts = creatorCuts;
    }
  } catch {
    // Creator cuts are a bonus; the solver gate below is the real acceptance test.
  }
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export function createUgcRouter(deps: UgcDeps): Hono {
  const ugc = new Hono();

  ugc.post('/ugc/create', async (c) => {
    const { userId, username, subredditName } = deps.context;
    if (userId === undefined) {
      return c.json({ error: 'Log in to publish a puzzle.', code: 'login_required' }, 401);
    }

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: 'Request body must be valid JSON.' }, 400);
    }
    const parsed = createUgcSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const path = issue !== undefined && issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      return c.json(
        { error: `${path}${issue?.message ?? 'Invalid request body.'}`, code: 'invalid_body' },
        400
      );
    }
    const body = parsed.data;

    const title = sanitizeTitle(body.title);
    if (title.length === 0) {
      return c.json({ error: 'Give your puzzle a title.', code: 'invalid_body' }, 400);
    }

    const round = buildRound(body);
    if (body.creatorCuts.length > round.cutBudget) {
      return c.json(
        {
          error: `This round allows ${round.cutBudget} cut${round.cutBudget === 1 ? '' : 's'}.`,
          code: 'invalid_body',
        },
        400
      );
    }

    // Consume before the solver gate: a logged-in user cannot spam solves.
    const ymd = utcYmd(deps.now());
    const allowed = await deps.store.consumeUgcRateLimit(userId, ymd, UGC_DAILY_LIMIT);
    if (!allowed) {
      return c.json(
        {
          error: `You can publish ${UGC_DAILY_LIMIT} community puzzles a day.`,
          code: 'rate_limited',
        },
        429
      );
    }

    const validation = validateUgcSpec(round);
    if (!validation.ok) {
      return c.json(
        {
          error: validation.errors.join(' '),
          code: 'invalid_puzzle',
          ...(validation.solverScore !== undefined
            ? { solverScore: validation.solverScore }
            : {}),
        },
        400
      );
    }
    attachPar(round, body.creatorCuts);

    const ugcId = `ugc:${userId}:${deps.now().toString(36)}`;
    const displayTitle = `[Community Cut] ${title}`;
    let post: { id: T3; url: string };
    try {
      post = await deps.reddit.submitCustomPost({
        subredditName,
        title: displayTitle,
        entry: 'default',
        runAs: 'USER',
        userGeneratedContent: {
          text: `${title} — Fair Share custom slicing puzzle by u/${username ?? 'a player'}`,
        },
        postData: { kind: 'ugc', ugcId, themeId: body.themeId },
        textFallback: {
          text: `${displayTitle} — a community slicing puzzle. Open on Reddit to play.`,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      console.warn(`Fair Share ugc create failed: ${message}`);
      return c.json(
        { error: 'Could not create your post right now. Try again in a moment.', code: 'reddit_failed' },
        502
      );
    }

    try {
      const spec: UgcSpec = {
        ugcId,
        title,
        themeId: body.themeId,
        round,
        creatorUserId: userId,
        createdAt: deps.now(),
      };
      const parCut = round.parCuts?.[0] ?? body.creatorCuts[0];
      if (parCut !== undefined) spec.parCut = parCut;

      await deps.store.savePostMeta(post.id, {
        kind: 'ugc',
        packId: ugcId,
        themeId: body.themeId,
        title: displayTitle,
        author: username ?? 'Fair Share',
        createdAt: deps.now(),
        playCount: 0,
        isSeededDemo: false,
      });
      await deps.store.saveUgcSpec(post.id, spec);

      const radius = boardRadius(round);
      const binKeys = body.creatorCuts.map((cut) => toHoughBin(cut, radius).key);
      await deps.store.incrementHeatmap(post.id, 1, binKeys);
      await deps.store.addUgcArchive(post.id, deps.now());
    } catch (error) {
      await deps.store.purgePost(post.id).catch(() => undefined);
      const message = error instanceof Error ? error.message : 'unknown error';
      console.warn(`Fair Share ugc create could not persist: ${message}`);
      return c.json(
        { error: 'Your puzzle was created but could not be saved. Try again.', code: 'server_error' },
        500
      );
    }

    return c.json({ postId: post.id, postUrl: post.url });
  });

  return ugc;
}
