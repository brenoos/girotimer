import { describe, expect, it } from 'vitest';

import { insetPolygon, parsePuzzleSvg } from './image';
import { generateScramble, PUZZLE_IDS, scrambleImage, seedScrambler, type PuzzleId } from './index';
import { puzzlePieces } from './pieces';

const STICKERS: Partial<Record<PuzzleId, number>> = {
  '222': 24,
  '333': 54,
  '444': 96,
  '555': 150,
  '666': 216,
  '777': 294,
  pyram: 36,
  skewb: 30,
  minx: 132,
};

function piecesOf(puzzle: PuzzleId) {
  const drawing = parsePuzzleSvg(scrambleImage(generateScramble(puzzle), puzzle))!;
  return puzzlePieces(
    {
      ...drawing,
      shapes: drawing.shapes.map((shape) =>
        shape.kind === 'polygon' ? { ...shape, points: insetPolygon(shape.points, 0.84) } : shape,
      ),
    },
    puzzle,
  );
}

const pointsIn = (d: string) =>
  [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)] as const);

/** The 4x4's scrambler is slow, and slower on a busy computer. */
const SLOW = 30_000;

describe('puzzlePieces', () => {
  seedScrambler('pieces');

  it.each(PUZZLE_IDS)(
    '%s: every sticker is finite and inside the box',
    (puzzle) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const { box, body, stickers } = piecesOf(puzzle);
        expect(stickers.length).toBeGreaterThan(0);
        if (STICKERS[puzzle]) expect(stickers).toHaveLength(STICKERS[puzzle]);
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
        for (const path of [...body, ...stickers.map((sticker) => sticker.d)]) {
          expect(path).not.toMatch(/NaN|Infinity/);
        }
        if (body.length === 0) continue;
        for (const sticker of stickers) {
          for (const [x, y] of pointsIn(sticker.d)) {
            expect(x).toBeGreaterThanOrEqual(box.x - 0.01);
            expect(x).toBeLessThanOrEqual(box.x + box.width + 0.01);
            expect(y).toBeGreaterThanOrEqual(box.y - 0.01);
            expect(y).toBeLessThanOrEqual(box.y + box.height + 0.01);
          }
        }
      }
    },
    SLOW,
  );

  it(
    'never shrinks a sticker to nothing',
    () => {
      for (const puzzle of PUZZLE_IDS) {
        for (const sticker of piecesOf(puzzle).stickers) {
          if (sticker.corner === 0) continue;
          const points = pointsIn(sticker.d);
          const width = Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x));
          expect(width, puzzle).toBeGreaterThan(0);
        }
      }
    },
    SLOW,
  );

  it(
    'gives a cube six even faces, each around its own stickers',
    () => {
      for (const puzzle of ['222', '333', '444', '555', '666', '777'] as const) {
        const { body, stickers } = piecesOf(puzzle);
        expect(body, puzzle).toHaveLength(6);
        const faces = body.map((path) => {
          const points = pointsIn(path);
          return {
            left: Math.min(...points.map(([x]) => x)),
            right: Math.max(...points.map(([x]) => x)),
            top: Math.min(...points.map(([, y]) => y)),
            bottom: Math.max(...points.map(([, y]) => y)),
          };
        });
        for (const { left, right, top, bottom } of faces) {
          expect(right - left).toBeCloseTo(bottom - top, 1);
          const inside = stickers.filter(({ d }) =>
            pointsIn(d).every(([x, y]) => x >= left && x <= right && y >= top && y <= bottom),
          );
          expect(inside).toHaveLength(stickers.length / 6);
        }
      }
    },
    SLOW,
  );

  it('keeps square-1’s middle slice clear of its layers', () => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const { body, box } = piecesOf('sq1');
      const outlines = body.map(pointsIn);
      const upright = (points: (readonly [number, number])[]) =>
        points.length === 4 &&
        new Set(points.map(([x]) => Math.round(x))).size === 2 &&
        new Set(points.map(([, y]) => Math.round(y))).size === 2;
      const bars = outlines.filter(upright);
      expect(bars.length).toBeGreaterThan(0);
      for (const bar of bars) {
        const onLeft = bar[0]![0] < box.x + box.width / 2;
        const layer = outlines
          .filter((points) => !upright(points))
          .filter((points) => points[0]![0] < box.x + box.width / 2 === onLeft)
          .flatMap((points) => points.map(([, y]) => y));
        const heights = bar.map(([, y]) => y);
        const clear =
          Math.max(...heights) < Math.min(...layer) || Math.min(...heights) > Math.max(...layer);
        expect(clear).toBe(true);
      }
    }
  });
});
