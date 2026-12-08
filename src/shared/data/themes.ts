/**
 * Editorial metadata for the seven rotating daily themes.
 *
 * Pure data: no rendering, no geometry, no rng. The weekday order is the
 * canonical Mon–Sun rotation used by the daily post scheduler and pack
 * generation; `THEME_ORDER` is the deterministic iteration order everywhere.
 */

import type { ThemeId } from '../types';

export type ThemeMeta = {
  id: ThemeId;
  name: string;
  /** Weekday this theme is posted on. */
  weekday: string;
  /** One-line flavour copy for the post title card. */
  blurb: string;
};

export const THEME_META: Record<ThemeId, ThemeMeta> = {
  bakery: {
    id: 'bakery',
    name: 'Artisan Bakery',
    weekday: 'Monday',
    blurb: 'Warm sourdough, berry galettes and a counter full of crumbs.',
  },
  blueprints: {
    id: 'blueprints',
    name: 'Studio Blueprints',
    weekday: 'Tuesday',
    blurb: 'Drafting-table courtyards, skylights and load-bearing lines.',
  },
  'stained-glass': {
    id: 'stained-glass',
    name: 'Stained Glass',
    weekday: 'Wednesday',
    blurb: 'Cathedral panes, lead medallions and light through ruby glass.',
  },
  bento: {
    id: 'bento',
    name: 'Bento Craft',
    weekday: 'Thursday',
    blurb: 'Lacquered trays, rice mounds and a very serious soft-boiled egg.',
  },
  archipelago: {
    id: 'archipelago',
    name: 'Archipelago Maps',
    weekday: 'Friday',
    blurb: 'Ink coastlines, hidden coves and a lighthouse that never sleeps.',
  },
  quilt: {
    id: 'quilt',
    name: 'Heirloom Quilt',
    weekday: 'Saturday',
    blurb: 'Patchwork stars, brass buttons and three generations of stitches.',
  },
  botanical: {
    id: 'botanical',
    name: 'Botanical Press',
    weekday: 'Sunday',
    blurb: 'Pressed monstera, seed pods and wildflowers from the herbarium.',
  },
};

/** Monday → Sunday. Index = weekday index, also the daily rotation order. */
export const THEME_ORDER: readonly ThemeId[] = [
  'bakery',
  'blueprints',
  'stained-glass',
  'bento',
  'archipelago',
  'quilt',
  'botanical',
];
