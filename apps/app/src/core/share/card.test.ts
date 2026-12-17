import { describe, expect, it } from 'vitest';

import { insetPolygon, parsePuzzleSvg } from '../scramble/image';
import {
  generateScramble,
  PUZZLE_IDS,
  scrambleImage,
  scrambleRows,
  seedScrambler,
  type PuzzleId,
} from '../scramble';
import { puzzlePieces } from '../scramble/pieces';

import {
  CARD_HEIGHT,
  CARD_WIDTH,
  layoutCard,
  layoutScramble,
  type CardColors,
  type CardContent,
} from './card';

const colors: CardColors = {
  paper: 'paper',
  ink: 'ink',
  graphite: 'graphite',
  quiet: 'quiet',
  hands: 'hands',
  trendLine: 'trendLine',
  goodText: 'goodText',
  goodLine: 'goodLine',
  body: 'body',
  puzzleFill: (color) => color,
  faceFill: (face) => `face ${face}`,
};

const card = (details: CardContent['details'], time = '10.01', best = true): CardContent => ({
  puzzle: '3x3',
  label: 'Melhor single',
  time,
  best,
  details,
});

const textsOf = (content: CardContent) =>
  layoutCard(content, colors).flatMap((shape) => (shape.kind === 'text' ? [shape] : []));

function scrambleCard(puzzle: PuzzleId) {
  const scramble = generateScramble(puzzle);
  const drawing = parsePuzzleSvg(scrambleImage(scramble, puzzle))!;
  const pieces = puzzlePieces(
    {
      ...drawing,
      shapes: drawing.shapes.map((shape) =>
        shape.kind === 'polygon' ? { ...shape, points: insetPolygon(shape.points, 0.84) } : shape,
      ),
    },
    puzzle,
  );
  const rows = scrambleRows(scramble, puzzle);
  return { rows, fixedRows: puzzle === 'minx', pieces };
}

/** The 4x4's scrambler is slow, and slower on a busy computer. */
const SLOW = 30_000;

describe('share card', () => {
  seedScrambler('card');

  it.each(PUZZLE_IDS)(
    '%s: a single carries every move, inside the card',
    (puzzle) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const { rows, fixedRows, pieces } = scrambleCard(puzzle);
        const texts = textsOf(card({ kind: 'scramble', rows, fixedRows, pieces }));
        const shown = texts.map((shape) => shape.text);
        const moves = rows.flat();
        expect(shown.filter((text) => moves.includes(text)).length).toBeGreaterThanOrEqual(
          moves.length,
        );
        for (const { x, y, size, text, anchor } of texts) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(CARD_HEIGHT);
          if (anchor === 'start') {
            expect(x + text.length * size * 0.6, `${puzzle}: ${text}`).toBeLessThanOrEqual(
              CARD_WIDTH,
            );
          }
        }
      }
    },
    SLOW,
  );

  it('keeps a 3x3’s drawing and gives a 7x7’s moves the whole width', () => {
    const small = scrambleCard('333');
    const large = scrambleCard('777');
    expect(layoutScramble(small.rows, false, true).drawing).toBe(true);
    expect(layoutScramble(large.rows, false, true).drawing).toBe(false);
  });

  it('keeps megaminx’s seven rows', () => {
    const { rows } = scrambleCard('minx');
    expect(layoutScramble(rows, true, true).rows).toEqual(rows);
  });

  it('a best wears the session’s color, another time is ink', () => {
    const details: CardContent['details'] = { kind: 'times', times: ['10.01'] };
    const fillOf = (content: CardContent) =>
      textsOf(content).find((shape) => shape.text === content.time)!.fill;
    expect(fillOf(card(details, '9.87', true))).toBe('goodText');
    expect(fillOf(card(details, '9.87', false))).toBe('ink');
  });

  it('dropped times are quieter', () => {
    const texts = textsOf(
      card({ kind: 'times', times: ['(14.24)', '(10.01)', '11.31', '10.17', '10.78'] }, '10.75'),
    );
    expect(texts.find((shape) => shape.text === '(14.24)')!.fill).toBe('graphite');
    expect(texts.find((shape) => shape.text === '11.31')!.fill).toBe('ink');
  });

  it('longer times get smaller type, and never leave the card', () => {
    for (const time of ['9.87', '10.01', '1:12.08', '12:34.56', '1:02:03.45', 'DNF', '10.012']) {
      const shape = textsOf(card({ kind: 'times', times: [time] }, time)).find(
        (candidate) => candidate.size > 60,
      )!;
      const width = [...time].reduce(
        (sum, character) => sum + (/[.:]/.test(character) ? 0.3 : 0.62),
        0,
      );
      expect(shape.x + width * shape.size, time).toBeLessThanOrEqual(CARD_WIDTH);
    }
  });

  it('draws the line of an average too long to list, gaps and all', () => {
    const path = (values: number[]) =>
      layoutCard(card({ kind: 'trend', values }), colors).find(
        (shape) => shape.kind === 'path' && shape.stroke === 'trendLine',
      );
    const line = path([12000, 11000, Infinity, 13000]);
    expect(line?.kind === 'path' && line.d.match(/M/g)).toHaveLength(2);
    expect(line?.kind === 'path' && line.d).not.toMatch(/NaN|Infinity/);
    expect(path([Infinity, Infinity])).toBeUndefined();
    const one = path([12000]);
    expect(one?.kind === 'path' && one.d).not.toMatch(/NaN/);
  });
});
