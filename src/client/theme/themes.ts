/**
 * Fair Share theme system.
 *
 * Seven rotating daily themes share one warm paper shell; only the ink
 * plates, board fill, item palette and particle family change. The renderer
 * reads everything from a `Theme`, so new themes never need renderer edits.
 */

import type { BoardItemKind, ThemeId } from '../../shared/types';

/** How the board silhouette is textured inside its ink outline. */
export type BoardFillStyle =
  | 'stipple'
  | 'hatch'
  | 'panes'
  | 'wash'
  | 'contour'
  | 'weave'
  | 'crosshatch';

/** Item illustration family. */
export type GlyphStyle = 'crumb' | 'draft' | 'facet' | 'maki' | 'soundings' | 'stitch' | 'press';

/** Post-cut particle family. */
export type ParticleStyle = 'flour' | 'graphite' | 'glass' | 'sesame' | 'foam' | 'thread' | 'pollen';

/** Two-ink pair used to illustrate one item kind. */
export type ItemPalette = {
  /** Main body fill. */
  fill: string;
  /** Secondary detail ink (leaves, jewels, cracks). */
  accent: string;
};

/** Cut-line colors, kept in the theme so every canvas state is self-contained. */
export type CutPalette = {
  aim: string;
  valid: string;
  blocked: string;
};

export type Theme = {
  id: ThemeId;
  /** Human name used by pills and share text. */
  name: string;
  /** Warm paper tint of the tabletop background. */
  paper: string;
  /** Slightly deeper paper used for the board silhouette. */
  board: string;
  /** Primary ink: outlines, type, aim line. */
  ink: string;
  /** Secondary ink for hatching, ruler ticks and captions. */
  inkMuted: string;
  /** Accent plates cycled across patterns, particles and details. */
  accents: readonly string[];
  /** Gold / brass detail ink. */
  highlight: string;
  /** Board texture family. */
  fill: BoardFillStyle;
  /** Item illustration family. */
  glyph: GlyphStyle;
  /** Post-cut particle family. */
  particle: ParticleStyle;
  /** Per-item-kind ink pairs. */
  items: Record<BoardItemKind, ItemPalette>;
  /** Cut-line state colors. */
  cut: CutPalette;
};

/**
 * Every theme keeps the semantic cut colors legible on its paper. The aim
 * line uses the theme ink so it always reads as a pencil mark.
 */
const CUT_ACCENTS = {
  valid: '#3F7D58',
  blocked: '#D95D39',
} as const;

export const THEMES: Record<ThemeId, Theme> = {
  bakery: {
    id: 'bakery',
    name: 'Artisan Bakery',
    paper: '#F7F0E1',
    board: '#EBD6AF',
    ink: '#2B211A',
    inkMuted: '#6E5B4A',
    accents: ['#B4552D', '#7A3E65', '#3F7D58', '#C89B3C'],
    highlight: '#D49A2A',
    fill: 'stipple',
    glyph: 'crumb',
    particle: 'flour',
    items: {
      topping: { fill: '#8C3B4A', accent: '#3F7D58' },
      pillar: { fill: '#8A7A66', accent: '#2B211A' },
      treasure: { fill: '#D49A2A', accent: '#7A4A12' },
      garnish: { fill: '#3F7D58', accent: '#2B211A' },
      fragile: { fill: '#F3E4C4', accent: '#B4552D' },
    },
    cut: { aim: '#2B211A', ...CUT_ACCENTS },
  },

  blueprints: {
    id: 'blueprints',
    name: 'Studio Blueprints',
    paper: '#F2EFE5',
    board: '#DCE7EC',
    ink: '#1E2A36',
    inkMuted: '#4E6070',
    accents: ['#2E5B88', '#C96B4B', '#3F7D58', '#6B7C8A'],
    highlight: '#C89B3C',
    fill: 'hatch',
    glyph: 'draft',
    particle: 'graphite',
    items: {
      topping: { fill: '#2E5B88', accent: '#F2EFE5' },
      pillar: { fill: '#6B7C8A', accent: '#1E2A36' },
      treasure: { fill: '#C89B3C', accent: '#7A4A12' },
      garnish: { fill: '#3F7D58', accent: '#1E2A36' },
      fragile: { fill: '#C96B4B', accent: '#F2EFE5' },
    },
    cut: { aim: '#1E2A36', ...CUT_ACCENTS },
  },

  'stained-glass': {
    id: 'stained-glass',
    name: 'Stained Glass',
    paper: '#F4EDE2',
    board: '#E4D6C6',
    ink: '#241C22',
    inkMuted: '#5E4A56',
    accents: ['#9C2B3F', '#2E5B88', '#D49A2A', '#3F7D58', '#7A3E65'],
    highlight: '#D49A2A',
    fill: 'panes',
    glyph: 'facet',
    particle: 'glass',
    items: {
      topping: { fill: '#9C2B3F', accent: '#2E5B88' },
      pillar: { fill: '#5E4A56', accent: '#241C22' },
      treasure: { fill: '#D49A2A', accent: '#7A4A12' },
      garnish: { fill: '#3F7D58', accent: '#241C22' },
      fragile: { fill: '#7A3E65', accent: '#F4EDE2' },
    },
    cut: { aim: '#241C22', ...CUT_ACCENTS },
  },

  bento: {
    id: 'bento',
    name: 'Bento Craft',
    paper: '#F6EFE3',
    board: '#E8D8BE',
    ink: '#26211C',
    inkMuted: '#66584A',
    accents: ['#A63A2E', '#5E7A45', '#D97A5F', '#26332B'],
    highlight: '#D49A2A',
    fill: 'wash',
    glyph: 'maki',
    particle: 'sesame',
    items: {
      topping: { fill: '#D97A5F', accent: '#F4EBD9' },
      pillar: { fill: '#26332B', accent: '#E8D8BE' },
      treasure: { fill: '#D49A2A', accent: '#7A4A12' },
      garnish: { fill: '#5E7A45', accent: '#26211C' },
      fragile: { fill: '#F4EBD9', accent: '#A63A2E' },
    },
    cut: { aim: '#26211C', ...CUT_ACCENTS },
  },

  archipelago: {
    id: 'archipelago',
    name: 'Archipelago Maps',
    paper: '#F2ECDD',
    board: '#DFDCC4',
    ink: '#22302F',
    inkMuted: '#56695F',
    accents: ['#4C7C86', '#C96B4B', '#4F7350', '#2E4F5E'],
    highlight: '#C89B3C',
    fill: 'contour',
    glyph: 'soundings',
    particle: 'foam',
    items: {
      topping: { fill: '#4F7350', accent: '#C96B4B' },
      pillar: { fill: '#4C7C86', accent: '#22302F' },
      treasure: { fill: '#C89B3C', accent: '#7A4A12' },
      garnish: { fill: '#C96B4B', accent: '#22302F' },
      fragile: { fill: '#2E4F5E', accent: '#F2ECDD' },
    },
    cut: { aim: '#22302F', ...CUT_ACCENTS },
  },

  quilt: {
    id: 'quilt',
    name: 'Heirloom Quilt',
    paper: '#F5EEDF',
    board: '#E8DAC4',
    ink: '#2B2620',
    inkMuted: '#665C4E',
    accents: ['#3A4F73', '#B0503C', '#C99B3F', '#6E8060'],
    highlight: '#C99B3F',
    fill: 'weave',
    glyph: 'stitch',
    particle: 'thread',
    items: {
      topping: { fill: '#B0503C', accent: '#C99B3F' },
      pillar: { fill: '#3A4F73', accent: '#2B2620' },
      treasure: { fill: '#C99B3F', accent: '#7A4A12' },
      garnish: { fill: '#6E8060', accent: '#2B2620' },
      fragile: { fill: '#7A3E65', accent: '#F5EEDF' },
    },
    cut: { aim: '#2B2620', ...CUT_ACCENTS },
  },

  botanical: {
    id: 'botanical',
    name: 'Botanical Press',
    paper: '#F4F0E2',
    board: '#E4DEC8',
    ink: '#24281F',
    inkMuted: '#5C6650',
    accents: ['#4F6B45', '#7A8A56', '#7C3B3B', '#C79A3E'],
    highlight: '#C79A3E',
    fill: 'crosshatch',
    glyph: 'press',
    particle: 'pollen',
    items: {
      topping: { fill: '#7C3B3B', accent: '#4F6B45' },
      pillar: { fill: '#8A7A66', accent: '#24281F' },
      treasure: { fill: '#C79A3E', accent: '#7A4A12' },
      garnish: { fill: '#4F6B45', accent: '#24281F' },
      fragile: { fill: '#7A3E65', accent: '#F4F0E2' },
    },
    cut: { aim: '#24281F', ...CUT_ACCENTS },
  },
};

/** Stable iteration order for pickers, tests and deterministic rotation. */
export const THEME_IDS: readonly ThemeId[] = [
  'bakery',
  'blueprints',
  'stained-glass',
  'bento',
  'archipelago',
  'quilt',
  'botanical',
];

/** Look up a theme; every ThemeId is guaranteed to exist. */
export function getTheme(id: ThemeId): Theme {
  return THEMES[id];
}

/** All item kinds in draw order (structures first, toppings last). */
export const ITEM_KINDS: readonly BoardItemKind[] = [
  'pillar',
  'fragile',
  'treasure',
  'garnish',
  'topping',
];
