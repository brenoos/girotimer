import { describe, expect, it } from 'vitest';

import {
  generateScramble,
  isPuzzleId,
  normalizeScramble,
  PUZZLE_IDS,
  scrambleImage,
  scrambleMoves,
  scrambleRows,
  seedScrambler,
  type PuzzleId,
} from './index';
import { insetPolygon, parsePuzzleSvg } from './image';

/** Move notation per puzzle, and the expected scramble length. */
const NOTATION: Record<PuzzleId, { move: RegExp; length: [number, number] }> = {
  '333': { move: /^[RLUDFB]['2]?$/, length: [15, 25] },
  '222': { move: /^[RUF]['2]?$/, length: [4, 14] },
  '444': { move: /^[RLUDFB]w?['2]?$/, length: [30, 50] },
  '555': { move: /^[RLUDFB]w?['2]?$/, length: [60, 60] },
  '666': { move: /^3?[RLUDFB]w?['2]?$/, length: [80, 80] },
  '777': { move: /^3?[RLUDFB]w?['2]?$/, length: [100, 100] },
  pyram: { move: /^[RLUBrlub]'?$/, length: [6, 15] },
  skewb: { move: /^[RLUB]'?$/, length: [7, 12] },
  minx: { move: /^(?:[RD](?:\+\+|--)|U'?)$/, length: [77, 77] },
  sq1: { move: /^(?:\(-?\d,-?\d\)\/?|\/)$/, length: [8, 20] },
  clock: { move: /^(?:(?:UR|DR|DL|UL|U|R|D|L|ALL)\d[+-]|y2)$/, length: [14, 20] },
};

describe('scrambles', () => {
  it('offers every WCA event', () => {
    expect(PUZZLE_IDS).toHaveLength(11);
    expect(PUZZLE_IDS[0]).toBe('333');
    expect(isPuzzleId('minx')).toBe(true);
    expect(isPuzzleId('toString')).toBe(false);
  });

  it('generates well-formed moves for each puzzle', () => {
    seedScrambler('test-seed');
    for (const puzzle of PUZZLE_IDS) {
      const { move, length } = NOTATION[puzzle];
      const moves = scrambleMoves(generateScramble(puzzle));
      expect(moves.length, puzzle).toBeGreaterThanOrEqual(length[0]);
      expect(moves.length, puzzle).toBeLessThanOrEqual(length[1]);
      for (const token of moves) expect(token, `${puzzle}: ${token}`).toMatch(move);
    }
    // Some puzzles take a while, and longer on a busy computer.
  }, 30_000);

  it('splits megaminx into seven rows ending on U', () => {
    seedScrambler('minx-seed');
    const rows = scrambleRows(generateScramble('minx'), 'minx');
    expect(rows).toHaveLength(7);
    for (const row of rows) {
      expect(row).toHaveLength(11);
      expect(row[10]).toMatch(/^U'?$/);
    }
    expect(scrambleRows("R U F'", '333')).toEqual([['R', 'U', "F'"]]);
  });

  it('is random between calls', () => {
    seedScrambler('another-seed');
    expect(generateScramble('333')).not.toBe(generateScramble('333'));
  });

  it('draws an SVG for each puzzle', () => {
    for (const puzzle of PUZZLE_IDS) {
      const svg = scrambleImage(generateScramble(puzzle), puzzle);
      expect(svg, puzzle).toMatch(/^<svg/);
    }
  });

  it('normalizes whitespace', () => {
    expect(normalizeScramble("  R  U'\n F2 ")).toBe("R U' F2");
    expect(scrambleMoves('')).toEqual([]);
  });
});

describe('parsePuzzleSvg', () => {
  it('reads csTimer stickers with our face colors', () => {
    const svg =
      '<svg width="396" height="296" xmlns="http://www.w3.org/2000/svg">' +
      '<polygon points="103,203 103,233 133,233 133,203" style="fill:#fff;stroke:#000;" />' +
      '<polygon points="1,2 3,4 5,6" style="fill:#0d0;stroke:#000;" /></svg>';
    expect(parsePuzzleSvg(svg)).toEqual({
      width: 396,
      height: 296,
      shapes: [
        { kind: 'polygon', points: '103,203 103,233 133,233 133,203', color: 'white' },
        { kind: 'polygon', points: '1,2 3,4 5,6', color: 'green' },
      ],
    });
  });

  it('parses a solved 3x3 into 54 stickers of 9 per color', () => {
    const drawing = parsePuzzleSvg(scrambleImage('', '333'))!;
    expect(drawing.shapes).toHaveLength(54);
    const counts: Record<string, number> = {};
    for (const shape of drawing.shapes) counts[shape.color] = (counts[shape.color] ?? 0) + 1;
    expect(counts).toEqual({ white: 9, yellow: 9, red: 9, orange: 9, blue: 9, green: 9 });
  });

  it('draws every puzzle with shapes in known colors', () => {
    seedScrambler('image-seed');
    const counts: Partial<Record<PuzzleId, number>> = {
      '222': 24,
      '444': 96,
      '555': 150,
      '666': 216,
      '777': 294,
      pyram: 36,
      skewb: 30,
      minx: 132,
    };
    const cube = new Set(['white', 'yellow', 'red', 'orange', 'blue', 'green']);
    for (const puzzle of PUZZLE_IDS) {
      const drawing = parsePuzzleSvg(scrambleImage(generateScramble(puzzle), puzzle))!;
      expect(drawing, puzzle).not.toBeNull();
      expect(drawing.shapes.length, puzzle).toBeGreaterThan(0);
      if (counts[puzzle]) expect(drawing.shapes, puzzle).toHaveLength(counts[puzzle]!);
      if (puzzle !== 'minx' && puzzle !== 'clock') {
        for (const shape of drawing.shapes) {
          expect(cube.has(shape.color), `${puzzle}: ${shape.color}`).toBe(true);
        }
      }
    }
  });

  it('reads the clock as dials, hands and pins', () => {
    const drawing = parsePuzzleSvg(scrambleImage(generateScramble('clock'), 'clock'))!;
    const kinds = new Set(drawing.shapes.map((shape) => shape.kind));
    expect(kinds).toEqual(new Set(['circle', 'path']));
    expect(drawing.shapes.filter((shape) => shape.color === '#37b')).toHaveLength(9);
    expect(drawing.shapes.filter((shape) => shape.color === '#5cf')).toHaveLength(9);
  });
});

describe('insetPolygon', () => {
  it('shrinks a square toward its center', () => {
    expect(insetPolygon('0,0 0,10 10,10 10,0', 0.8)).toBe('1,1 1,9 9,9 9,1');
  });

  it('keeps the shape with factor 1', () => {
    expect(insetPolygon('103,203 103,233 133,233 133,203', 1)).toBe(
      '103,203 103,233 133,233 133,203',
    );
  });
});
