/**
 * User flair progression for Fair Share.
 *
 * Flair is a nice-to-have: the Reddit flair API can be unavailable in
 * playtest or under missing moderator permissions, so every call is
 * best-effort and never fails the main game flow.
 */
import type { UserProfile } from './redisStore';

export type FlairTextColor = 'dark' | 'light';

export type FlairTier = {
  /** Short badge text shown next to the username. */
  label: string;
  backgroundColor: string;
  textColor: FlairTextColor;
};

/** The slice of the Reddit client the flair service needs. */
export interface FlairReddit {
  setUserFlair(options: {
    subredditName: string;
    username: string;
    text: string;
    backgroundColor: string;
    textColor: FlairTextColor;
  }): Promise<void>;
}

export type FlairSyncResult = {
  updated: boolean;
  reason?: 'opted_out' | 'no_username' | 'reddit_error';
};

const PARCHMENT = '#EFE4D1';
const SAGE = '#D6E8DC';
const WARM_GOLD = '#F6E2B3';

/** Tier ladder shared by the flair service and the end card. */
export function flairTierFor(streak: number, bestStreak: number): FlairTier {
  const high = Math.max(streak, bestStreak);
  if (high >= 14) {
    return { label: `Master Carver · ${high}d`, backgroundColor: WARM_GOLD, textColor: 'dark' };
  }
  if (high >= 7) {
    return { label: `Precision Slicer · ${high}d`, backgroundColor: SAGE, textColor: 'dark' };
  }
  if (high >= 3) {
    return { label: `Fair Divider · ${high}d`, backgroundColor: PARCHMENT, textColor: 'dark' };
  }
  return { label: 'Fair Share Rookie', backgroundColor: PARCHMENT, textColor: 'dark' };
}

export function flairForProfile(profile: UserProfile): FlairTier {
  return flairTierFor(profile.streak, profile.bestStreak);
}

/**
 * Push the user's current tier to Reddit. Swallows every failure and
 * reports it instead of throwing.
 */
export async function syncUserFlair(
  reddit: FlairReddit,
  options: {
    subredditName: string;
    username: string | undefined;
    profile: UserProfile;
  }
): Promise<FlairSyncResult> {
  if (!options.profile.flairOptIn) return { updated: false, reason: 'opted_out' };
  if (options.username === undefined || options.username.length === 0) {
    return { updated: false, reason: 'no_username' };
  }
  const tier = flairForProfile(options.profile);
  try {
    await reddit.setUserFlair({
      subredditName: options.subredditName,
      username: options.username,
      text: tier.label,
      backgroundColor: tier.backgroundColor,
      textColor: tier.textColor,
    });
    return { updated: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error';
    console.warn(`Fair Share flair sync failed for u/${options.username}: ${message}`);
    return { updated: false, reason: 'reddit_error' };
  }
}
