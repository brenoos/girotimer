import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import type { Weight } from './shapes';

/** Only for tests: the widths of the font's letters, read from the font itself. */

const requireFromHere = createRequire(import.meta.url);
const MANROPE_DIRECTORY = path.dirname(
  requireFromHere.resolve('@expo-google-fonts/manrope/package.json'),
);
const FILES: Record<Weight, string> = {
  medium: '500Medium/Manrope_500Medium.ttf',
  semibold: '600SemiBold/Manrope_600SemiBold.ttf',
  bold: '700Bold/Manrope_700Bold.ttf',
};

/** The advance of a character, by the font's `cmap` (format 4) and `hmtx` tables. */
function reader(file: string): (code: number) => number {
  const font = readFileSync(path.join(MANROPE_DIRECTORY, file));
  const tables = new Map<string, number>();
  for (let index = 0; index < font.readUInt16BE(4); index++) {
    const entry = 12 + 16 * index;
    tables.set(font.toString('latin1', entry, entry + 4), font.readUInt32BE(entry + 8));
  }
  const unitsPerSide = font.readUInt16BE(tables.get('head')! + 18);
  const metrics = font.readUInt16BE(tables.get('hhea')! + 34);
  const widths = tables.get('hmtx')!;
  const maps = tables.get('cmap')!;
  const starts = Array.from(
    { length: font.readUInt16BE(maps + 2) },
    (_, index) => maps + font.readUInt32BE(maps + 8 + 8 * index),
  );
  const map = starts.find((start) => font.readUInt16BE(start) === 4)!;
  const segments = font.readUInt16BE(map + 6) / 2;

  return (code) => {
    for (let segment = 0; segment < segments; segment++) {
      const end = map + 14 + 2 * segment;
      if (font.readUInt16BE(end) < code) continue;
      const start = end + 2 + 2 * segments;
      const first = font.readUInt16BE(start);
      if (first > code) break;
      const delta = font.readUInt16BE(start + 2 * segments);
      const offsetAt = start + 4 * segments;
      const offset = font.readUInt16BE(offsetAt);
      const glyph =
        offset === 0
          ? (code + delta) & 0xffff
          : (font.readUInt16BE(offsetAt + offset + 2 * (code - first)) + delta) & 0xffff;
      return font.readUInt16BE(widths + 4 * Math.min(glyph, metrics - 1)) / unitsPerSide;
    }
    throw new Error(`The font has no ${String.fromCodePoint(code)}`);
  };
}

const readers = new Map<Weight, (code: number) => number>();

export function advanceOf(text: string, weight: Weight): number {
  const read = readers.get(weight) ?? reader(FILES[weight]);
  readers.set(weight, read);
  return [...text].reduce((sum, character) => sum + read(character.codePointAt(0)!), 0);
}
