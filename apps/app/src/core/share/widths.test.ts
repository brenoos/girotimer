import { describe, expect, it } from 'vitest';

import { advanceOf } from './testFont';
import { widthOf } from './widths';

const CHARACTERS = [
  ...Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)),
  '…',
];

describe('the widths of the card’s letters', () => {
  it('are the font’s own', () => {
    for (const character of CHARACTERS) {
      const difference = Math.abs(widthOf(character) - advanceOf(character, 'semibold'));
      expect(difference, character).toBeLessThan(0.00051);
    }
  });

  it('are enough for the names, which are in a lighter weight', () => {
    for (const character of CHARACTERS) {
      expect(advanceOf(character, 'medium'), character).toBeLessThan(widthOf(character) + 0.002);
    }
  });

  it('add up', () => {
    expect(widthOf('')).toBe(0);
    expect(widthOf("R2 U'")).toBeCloseTo(advanceOf("R2 U'", 'semibold'), 2);
  });

  it('are the same with an accent, and never less than what isn’t known', () => {
    expect(widthOf('Séção')).toBe(widthOf('Secao'));
    expect(widthOf('十')).toBe(1);
  });
});
