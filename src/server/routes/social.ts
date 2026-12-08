/**
 * Social actions: one-click spoiler-free score comment and subreddit join.
 */
import type { T3 } from '@devvit/web/shared';
import { Hono } from 'hono';
import { medalFor } from '../../shared/geometry/scorer';
import type { FlairReddit } from '../services/flairService';
import type { RedisStore } from '../services/redisStore';
import type { RequestContext } from './game';

/** The slice of the Reddit client the social routes need. */
export interface SocialReddit extends FlairReddit {
  submitComment(options: {
    id: T3;
    text: string;
    runAs?: 'USER' | 'APP';
  }): Promise<{ id?: string }>;
  subscribeToCurrentSubreddit(): Promise<void>;
}

export type SocialDeps = {
  store: RedisStore;
  context: RequestContext;
  reddit: SocialReddit;
  now: () => number;
};

export type ShareCardInput = {
  dayNumber: number | null;
  compositeScore: number;
  streak: number;
  rank: number | null;
  totalPlayers: number;
  username: string;
};

/**
 * Spoiler-free comment card. Never mentions cuts, answers or round details;
 * always credits the submitting player explicitly.
 */
export function formatShareCard(input: ShareCardInput): string {
  const issue = input.dayNumber !== null ? `Fair Share #${input.dayNumber}` : 'Fair Share';
  const medal = medalFor(input.compositeScore).title;
  const rankLine =
    input.rank !== null ? ` · Rank #${input.rank} of ${input.totalPlayers}` : '';
  const streakLine = input.streak > 0 ? `${input.streak}-day streak` : "Today's run";
  return [
    `${issue} · ${input.compositeScore.toFixed(1)}/100 (${medal})`,
    `${streakLine}${rankLine}`,
    `Sliced by u/${input.username}`,
  ].join('\n');
}

export function createSocialRouter(deps: SocialDeps): Hono {
  const social = new Hono();

  social.post('/share-comment', async (c) => {
    const { postId, userId, username } = deps.context;
    if (postId === undefined) {
      return c.json({ error: 'No post in context.' }, 400);
    }
    if (userId === undefined) {
      return c.json({ error: 'Log in to share your score.', code: 'login_required' }, 401);
    }
    const play = await deps.store.getPlayRecord(postId, userId);
    if (play === undefined || !play.completed || play.compositeScore === undefined) {
      return c.json({ error: 'Finish your run first.' }, 400);
    }
    if (play.sharedComment) {
      return c.json({ shared: true, alreadyShared: true, commentId: null });
    }
    const claimed = await deps.store.claimShare(postId, userId);
    if (!claimed) {
      return c.json({ shared: true, alreadyShared: true, commentId: null });
    }

    const profile = await deps.store.getProfile(userId);
    const displayName = username ?? profile.username ?? 'anonymous';
    const rankInfo = await deps.store.getRankInfo(postId, userId);
    const meta = await deps.store.getPostMeta(postId);
    const text = formatShareCard({
      dayNumber: meta?.dayNumber ?? null,
      compositeScore: play.compositeScore,
      streak: profile.streak,
      rank: rankInfo?.rank ?? null,
      totalPlayers: rankInfo?.totalPlayers ?? 0,
      username: displayName,
    });

    try {
      const comment = await deps.reddit.submitComment({
        id: postId,
        text,
        runAs: 'USER',
      });
      return c.json({
        shared: true,
        alreadyShared: false,
        commentId: comment.id ?? null,
      });
    } catch (error) {
      await deps.store.releaseShare(postId, userId);
      const message = error instanceof Error ? error.message : 'unknown error';
      console.warn(`Fair Share share-comment failed: ${message}`);
      return c.json(
        { error: 'Could not post your comment right now. Try again in a moment.' },
        502
      );
    }
  });

  social.post('/subscribe', async (c) => {
    const { userId, username, subredditName } = deps.context;
    if (userId === undefined) {
      return c.json({ error: 'Log in to join the subreddit.', code: 'login_required' }, 401);
    }
    try {
      await deps.reddit.subscribeToCurrentSubreddit();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      console.warn(`Fair Share subscribe failed: ${message}`);
      return c.json({ error: 'Could not subscribe right now. Try again later.' }, 502);
    }
    const profile = await deps.store.getProfile(userId);
    profile.subscribed = true;
    if (profile.username === undefined && username !== undefined) {
      profile.username = username;
    }
    await deps.store.saveProfile(userId, profile);
    return c.json({ subscribed: true, subredditName });
  });

  return social;
}
