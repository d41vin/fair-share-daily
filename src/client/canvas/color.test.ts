import { describe, expect, it } from 'vitest';
import { mixInk, withAlpha } from './color';

describe('color helpers', () => {
  it('expands short hex and clamps alpha', () => {
    expect(withAlpha('#fff', 1)).toBe('rgba(255, 255, 255, 1)');
    expect(withAlpha('#2E5B88', 0.5)).toBe('rgba(46, 91, 136, 0.5)');
    expect(withAlpha('#2E5B88', 2)).toBe('rgba(46, 91, 136, 1)');
    expect(withAlpha('#2E5B88', -1)).toBe('rgba(46, 91, 136, 0)');
  });

  it('falls back to ink for malformed input', () => {
    expect(withAlpha('not-a-color', 0.4)).toBe('rgba(31, 36, 33, 0.4)');
  });

  it('mixes toward the second ink', () => {
    expect(mixInk('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixInk('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixInk('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});
