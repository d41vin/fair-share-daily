import { expect, test } from 'vitest';
import { flairTierFor, syncUserFlair, type FlairReddit } from './flairService';
import type { UserProfile } from './redisStore';

const PROFILE: UserProfile = {
  username: 'alice',
  streak: 8,
  bestStreak: 9,
  lastDayPlayed: 8,
  totalDays: 12,
  sumScore: 812,
  flairOptIn: true,
  subscribed: false,
};

type FlairCall = {
  subredditName: string;
  username: string;
  text: string;
  backgroundColor: string;
  textColor: 'dark' | 'light';
};

function recordingReddit(fail = false): FlairReddit & { calls: FlairCall[] } {
  const calls: FlairCall[] = [];
  return {
    calls,
    async setUserFlair(options: FlairCall): Promise<void> {
      calls.push(options);
      if (fail) throw new Error('flair service unavailable');
    },
  };
}

test('flairTierFor: ladder goes rookie -> divider -> precision -> master', () => {
  expect(flairTierFor(0, 0).label).toBe('Fair Share Rookie');
  expect(flairTierFor(3, 0).label).toContain('Fair Divider');
  expect(flairTierFor(7, 0).label).toContain('Precision Slicer');
  expect(flairTierFor(0, 14).label).toContain('Master Carver');
  expect(flairTierFor(3, 0).backgroundColor).toBe('#EFE4D1');
  expect(flairTierFor(7, 0).backgroundColor).toBe('#D6E8DC');
  expect(flairTierFor(14, 0).backgroundColor).toBe('#F6E2B3');
});

test('syncUserFlair: pushes the current tier', async () => {
  const reddit = recordingReddit();
  const result = await syncUserFlair(reddit, {
    subredditName: 'fairshare',
    username: 'alice',
    profile: PROFILE,
  });
  expect(result).toEqual({ updated: true });
  expect(reddit.calls).toHaveLength(1);
  expect(reddit.calls[0]?.username).toBe('alice');
  expect(reddit.calls[0]?.text).toContain('Precision Slicer');
});

test('syncUserFlair: respects the opt-out', async () => {
  const reddit = recordingReddit();
  const result = await syncUserFlair(reddit, {
    subredditName: 'fairshare',
    username: 'alice',
    profile: { ...PROFILE, flairOptIn: false },
  });
  expect(result).toEqual({ updated: false, reason: 'opted_out' });
  expect(reddit.calls).toHaveLength(0);
});

test('syncUserFlair: skips when the username is unknown', async () => {
  const reddit = recordingReddit();
  const result = await syncUserFlair(reddit, {
    subredditName: 'fairshare',
    username: undefined,
    profile: PROFILE,
  });
  expect(result).toEqual({ updated: false, reason: 'no_username' });
  expect(reddit.calls).toHaveLength(0);
});

test('syncUserFlair: never throws when Reddit fails', async () => {
  const reddit = recordingReddit(true);
  const result = await syncUserFlair(reddit, {
    subredditName: 'fairshare',
    username: 'alice',
    profile: PROFILE,
  });
  expect(result).toEqual({ updated: false, reason: 'reddit_error' });
});
