import { describe, expect, it } from 'vitest';

import {
  cubeFaceColors,
  palettes,
  puzzleBody,
  stickerColors,
  stickers,
  type Scheme,
} from './tokens';

function luminance(color: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(color: string, ground: string): number {
  const [light, dark] = [luminance(color), luminance(ground)].sort(
    (first, second) => second - first,
  ) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const schemes: Scheme[] = ['light', 'dark'];

describe('contrast', () => {
  it.each(schemes)('%s: words read on every ground they sit on', (scheme) => {
    const { paper, surface, wash, ink, graphite, danger } = palettes[scheme];
    for (const ground of [paper, surface, wash]) {
      for (const color of [ink, graphite, danger]) {
        expect(contrast(color, ground), `${color} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(schemes)('%s: the session’s color reads as text', (scheme) => {
    const { paper, surface, wash } = palettes[scheme];
    for (const name of stickerColors) {
      const sticker = stickers[scheme][name];
      for (const ground of [paper, surface, wash]) {
        expect(contrast(sticker.text, ground), `${name} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(schemes)('%s: the partner store’s block reads', (scheme) => {
    const { ink, graphite, partnerWash, partnerFill, partnerOnFill, partnerText } =
      palettes[scheme];
    for (const color of [ink, graphite, partnerText]) {
      expect(contrast(color, partnerWash), `${color} on its ground`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(partnerOnFill, partnerFill), 'the button’s words').toBeGreaterThanOrEqual(4.5);
  });

  it('every cube color stands out from the puzzle’s body', () => {
    for (const name of stickerColors) {
      expect(contrast(cubeFaceColors[name], puzzleBody), name).toBeGreaterThanOrEqual(3);
    }
  });
});
