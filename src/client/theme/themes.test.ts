import { describe, expect, it } from 'vitest';
import type { BoardItemKind, ThemeId } from '../../shared/types';
import { getTheme, ITEM_KINDS, THEME_IDS, THEMES } from './themes';

const ALL_THEME_IDS: readonly ThemeId[] = [
  'bakery',
  'blueprints',
  'stained-glass',
  'bento',
  'archipelago',
  'quilt',
  'botanical',
];

const ALL_ITEM_KINDS: readonly BoardItemKind[] = [
  'topping',
  'pillar',
  'treasure',
  'garnish',
  'fragile',
];

const HEX = /^#[0-9a-f]{6}$/i;

describe('theme system', () => {
  it('covers every ThemeId exactly once', () => {
    expect([...THEME_IDS].sort()).toEqual([...ALL_THEME_IDS].sort());
    expect(new Set(THEME_IDS).size).toBe(THEME_IDS.length);
    for (const id of ALL_THEME_IDS) {
      expect(getTheme(id).id).toBe(id);
    }
  });

  it('gives each theme a distinct name and paper tint', () => {
    const names = new Set(THEME_IDS.map((id) => THEMES[id].name));
    expect(names.size).toBe(THEME_IDS.length);
    const papers = new Set(THEME_IDS.map((id) => THEMES[id].paper));
    expect(papers.size).toBe(THEME_IDS.length);
  });

  it('defines a full palette for every theme', () => {
    for (const id of THEME_IDS) {
      const theme = getTheme(id);
      const inks = [
        theme.paper,
        theme.board,
        theme.ink,
        theme.inkMuted,
        theme.highlight,
        theme.cut.aim,
        theme.cut.valid,
        theme.cut.blocked,
      ];
      for (const color of inks) expect(color).toMatch(HEX);

      expect(theme.accents.length).toBeGreaterThanOrEqual(3);
      for (const accent of theme.accents) expect(accent).toMatch(HEX);

      for (const kind of ALL_ITEM_KINDS) {
        expect(theme.items[kind].fill).toMatch(HEX);
        expect(theme.items[kind].accent).toMatch(HEX);
      }
    }
  });

  it('exposes the canonical item draw order', () => {
    expect([...ITEM_KINDS].sort()).toEqual([...ALL_ITEM_KINDS].sort());
  });
});
