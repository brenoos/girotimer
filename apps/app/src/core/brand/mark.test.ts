import { describe, expect, it } from 'vitest';

import { palettes, stickers } from '../../ui/tokens';

import {
  COVERED_STICKERS,
  FREE_STICKERS,
  HANDS,
  MARK_COLORS,
  MARK_SIZE,
  STICKER_SIDE,
} from './mark';

describe('mark', () => {
  it('covers the nine stickers of a face, each once', () => {
    const corners = [...FREE_STICKERS, ...COVERED_STICKERS, [34, 34]].map(String);
    expect(new Set(corners).size).toBe(9);
    for (const [x, y] of [...FREE_STICKERS, ...COVERED_STICKERS]) {
      expect(x + STICKER_SIDE).toBeLessThanOrEqual(MARK_SIZE);
      expect(y + STICKER_SIDE).toBeLessThanOrEqual(MARK_SIZE);
    }
  });

  it('points the hands at 12 and at 3, from the center', () => {
    expect(HANDS.vertical.y).toBe(0);
    expect(HANDS.horizontal.x + HANDS.horizontal.width).toBe(MARK_SIZE);
    expect(HANDS.vertical.x + HANDS.vertical.width / 2).toBe(MARK_SIZE / 2);
    expect(HANDS.horizontal.y + HANDS.horizontal.height / 2).toBe(MARK_SIZE / 2);
  });

  it('wears the app’s own colors', () => {
    for (const scheme of ['light', 'dark'] as const) {
      expect(MARK_COLORS[scheme].paper).toBe(palettes[scheme].paper);
      expect(MARK_COLORS[scheme].quiet).toBe(palettes[scheme].markQuiet);
      expect(MARK_COLORS[scheme].hands).toBe(stickers[scheme].blue.fill);
    }
  });
});
