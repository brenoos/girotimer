import { describe, expect, it } from 'vitest';

import enUS from '../../i18n/en-US.json';
import ptBR from '../../i18n/pt-BR.json';
import { readMovesJson, toMovesJson } from '../cube/moves';
import { applied, FACES, parseMoves, SOLVED, type Face } from '../cube/state';
import { STAGES, type SolveMoves, type Stage, type StepId } from '../cube/types';
import { formatSolve, type Penalty, type Precision } from '../format/time';
import { movesFrom, SAMPLE_SCRAMBLE, sampleSolve, sampleTurns, solveFrom } from '../replay/sample';

import { CARD_HEIGHT, CARD_WIDTH, layoutCard, type CardColors, type CardShape } from './card';
import { INNER, MARGIN } from './shapes';
import { layoutTurns, solveDetails, solveWords, type SolveDetails } from './solveCard';
import { advanceOf } from './testFont';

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

const PAIRS: readonly string[] = ['pair1', 'pair2', 'pair3', 'pair4'];
const namesIn = (language: typeof enUS | typeof ptBR) => (part: Stage | StepId) =>
  PAIRS.includes(part)
    ? language.replay.pair.replace('{{number}}', String(PAIRS.indexOf(part) + 1))
    : language.cube.stages[part as Stage];
const inPortuguese = namesIn(ptBR);

const detailsOf = (
  solve: SolveMoves,
  best: readonly Stage[] = [],
  precision: Precision = 2,
  nameOf = inPortuguese,
) => solveDetails(solve, SAMPLE_SCRAMBLE, { nameOf, best, precision })!;

const cardOf = (details: SolveDetails, time = '10.48', best = false) =>
  layoutCard({ puzzle: '3x3', label: 'Single', time, best, details }, colors);

type TextShape = Extract<CardShape, { kind: 'text' }>;
const textsOf = (shapes: CardShape[]) =>
  shapes.filter((shape): shape is TextShape => shape.kind === 'text');
const textIn = (shapes: CardShape[], text: string) =>
  textsOf(shapes).find((shape) => shape.text === text)!;
/** The marks of the bar: the only rectangles of 2 or 12 units of height inside the card. */
const marksOf = (shapes: CardShape[]) =>
  shapes.filter(
    (shape) => shape.kind === 'rect' && (shape.height === 2 || shape.height === 12),
  ) as Extract<CardShape, { kind: 'rect' }>[];

type Box = { left: number; right: number; top: number; bottom: number; what: string };

/** The room something takes; a text's, by the font itself, from its tallest letter to its line. */
function boxOf(shape: CardShape): Box | null {
  if (shape.kind === 'rect') {
    const { x, y, width, height } = shape;
    return { left: x, right: x + width, top: y, bottom: y + height, what: `rect ${width}` };
  }
  if (shape.kind === 'path') return null;
  const { text, x, y, size, weight, letterSpacing, anchor } = shape;
  const width = advanceOf(text, weight) * size + letterSpacing * (text.length - 1);
  const left = anchor === 'end' ? x - width : x;
  return { left, right: left + width, top: y - size * 0.72, bottom: y, what: text };
}

/** Everything drawn after the paper, but for the mark, the name and the puzzle. */
const contentOf = (shapes: CardShape[]) =>
  shapes.flatMap((shape) => {
    const box = boxOf(shape);
    return box && box.top > 2 * MARGIN ? [box] : [];
  });

/** Nothing leaves the card or covers something else. */
function expectTidy(shapes: CardShape[], what: string) {
  const boxes = contentOf(shapes);
  const faults: string[] = [];
  boxes.forEach((box, index) => {
    // The time's own side bearing hangs a little out of the margin.
    if (box.left < MARGIN - 6) faults.push(`${box.what} leaves by the left`);
    if (box.right > MARGIN + INNER + 0.01) faults.push(`${box.what} leaves by the right`);
    if (box.bottom > CARD_HEIGHT - 44) faults.push(`${box.what} leaves by the bottom`);
    for (let next = index + 1; next < boxes.length; next++) {
      const other = boxes[next]!;
      const apart =
        box.right <= other.left + 0.01 ||
        other.right <= box.left + 0.01 ||
        box.bottom <= other.top + 0.01 ||
        other.bottom <= box.top + 0.01;
      if (!apart) faults.push(`${box.what} over ${other.what}`);
    }
  });
  expect(faults, what).toEqual([]);
}

/** The sample solve with every step so many times as long, in turns and in time. */
function stretched(turns: number, time: number, skipped: readonly StepId[] = []): SolveMoves {
  const solve = sampleSolve();
  const steps = solve.analysis.steps;
  let from = 0;
  const stretchedSteps = steps.map((step) => {
    const gone = skipped.includes(step.id);
    const count = gone ? 0 : (step.to - step.from) * turns;
    const result = {
      ...step,
      recognition: gone ? 0 : step.recognition * time,
      execution: gone ? 0 : step.execution * time,
      from,
      to: from + count,
      case: gone ? null : step.case,
    };
    from += count;
    return result;
  });
  // The same face is never turned twice in a row, so nothing is joined.
  const moves = Array.from({ length: from }, (_, index) => ({
    move: (["R'", 'U2', "F'", 'D2'] as const)[index % 4]!,
    at: index,
  }));
  const duration = stretchedSteps.reduce(
    (sum, { recognition, execution }) => sum + recognition + execution,
    0,
  );
  return { ...solve, moves, analysis: { ...solve.analysis, steps: stretchedSteps, duration } };
}

describe('the cards of a solve made with a smart cube', () => {
  it('show what the board shows, where it shows it', () => {
    const { turns } = detailsOf(sampleSolve(), ['oll']);
    const shapes = cardOf(turns);
    const time = textIn(shapes, '10.48');
    expect(time).toMatchObject({ y: 225, size: 128, letterSpacing: -4, fill: 'ink' });
    const places = Object.fromEntries(
      ['Cruz', '1.12', 'F2L', '5.59', '1.35', '2.42'].map((text) => {
        const { x, y, size, fill } = textIn(shapes, text);
        return [text, [Math.round(x), y, size, fill]];
      }),
    );
    expect(places).toEqual({
      Cruz: [48, 296, 13, 'graphite'],
      '1.12': [48, 318, 16, 'ink'],
      F2L: [92, 296, 13, 'graphite'],
      '5.59': [92, 318, 16, 'ink'],
      '1.35': [298, 318, 16, 'goodText'],
      '2.42': [352, 318, 16, 'ink'],
    });
    const rows = textsOf(shapes).filter(({ y, x }) => y > 340 && x < 100);
    expect(rows.map(({ text }) => text)).toEqual([
      'Cruz',
      'Par 1',
      'Par 2',
      'Par 3',
      'Par 4',
      'OLL',
      'PLL',
    ]);
    expect(rows.map(({ y }) => Math.round(y))).toEqual([380, 408, 436, 464, 492, 520, 548]);
    const firstTurn = textsOf(shapes).find(({ y, x }) => y > 340 && x > 100)!;
    expect(firstTurn).toMatchObject({ text: "F'", x: 112, size: 16, weight: 'semibold' });
    // One step: six turns, named as the hands make them with the cross at the bottom.
    const cross = textsOf(shapes).filter(({ y, x }) => y === rows[0]!.y && x > 100);
    expect(cross.map(({ text }) => text).join(' ')).toBe("F' U' B2 R D F'");
    expectTidy(shapes, 'turns');
  });

  it('the other one shows the cube, scrambled, white up and green in front', () => {
    const { cube } = detailsOf(sampleSolve(), ['oll']);
    expect(cube.facelets).toBe(applied(SOLVED, movesFrom(SAMPLE_SCRAMBLE)));
    const shapes = cardOf(cube);
    expect(textIn(shapes, '10.48')).toMatchObject({ y: 457, size: 112, letterSpacing: -4 });
    expect(textIn(shapes, '2.42')).toMatchObject({ y: 550 });
    expect(marksOf(shapes).every(({ y }) => y >= 496 && y < 508)).toBe(true);
    // No reconstruction.
    expect(textsOf(shapes).some(({ text }) => text === 'Par 1')).toBe(false);
    expectTidy(shapes, 'cube');
  });

  it('draws the cube with its body behind, and each face’s stickers in their color', () => {
    const { cube } = detailsOf(sampleSolve());
    const paths = cardOf(cube).filter((shape) => shape.kind === 'path' && shape.place[2] === 1);
    expect(paths).toHaveLength(7);
    expect(paths[0]).toMatchObject({ fill: 'body', stroke: 'body', place: [112, 96, 1] });
    expect(paths.slice(1).map((shape) => shape.kind === 'path' && shape.fill)).toEqual(
      FACES.map((face) => `face ${face}`),
    );
    const stickers = (shape: CardShape) =>
      shape.kind === 'path' ? shape.d.match(/M/g)!.length : 0;
    // 27 stickers in sight, over 27 squares of the body.
    expect(stickers(paths[0]!)).toBe(27);
    expect(paths.slice(1).reduce((sum, shape) => sum + stickers(shape), 0)).toBe(27);
    const solved = cardOf({ ...cube, facelets: SOLVED }).filter(
      (shape) => shape.kind === 'path' && shape.place[2] === 1,
    );
    // Up, right and front.
    expect(solved.map((shape) => shape.kind === 'path' && shape.fill)).toEqual([
      'body',
      'face U',
      'face R',
      'face F',
    ]);
    const unknown = cardOf({ ...cube, facelets: 'X'.repeat(54) }).filter(
      (shape) => shape.kind === 'path' && shape.place[2] === 1,
    );
    expect(unknown.map((shape) => shape.kind === 'path' && shape.fill)).toEqual([
      'body',
      'face null',
    ]);
  });

  it('the cube keeps clear of the header and of the time', () => {
    const { cube } = detailsOf(sampleSolve());
    const shapes = cardOf(cube);
    const time = textIn(shapes, '10.48');
    for (const shape of shapes) {
      if (shape.kind !== 'path' || shape.place[2] !== 1) continue;
      const numbers = [...shape.d.matchAll(/-?[\d.]+/g)].map(([text]) => Number(text));
      const horizontal = numbers.filter((_, index) => index % 2 === 0);
      const vertical = numbers.filter((_, index) => index % 2 === 1);
      const reach = shape.strokeWidth / 2;
      expect(Math.min(...vertical) + shape.place[1] - reach).toBeGreaterThan(MARGIN + 32);
      expect(Math.max(...vertical) + shape.place[1] + reach).toBeLessThan(time.y - 0.8 * time.size);
      expect(Math.min(...horizontal) + shape.place[0] - reach).toBeGreaterThan(MARGIN);
      expect(Math.max(...horizontal) + shape.place[0] + reach).toBeLessThan(CARD_WIDTH - MARGIN);
    }
  });

  it('only the stages that are the best wear the session’s color', () => {
    const filled = (best: readonly Stage[]) => {
      const shapes = cardOf(detailsOf(sampleSolve(), best).turns);
      return {
        blocks: marksOf(shapes).filter(({ fill }) => fill === 'goodLine').length,
        times: textsOf(shapes).filter(({ fill }) => fill === 'goodText').length,
      };
    };
    expect(filled([])).toEqual({ blocks: 0, times: 0 });
    expect(filled(['oll'])).toEqual({ blocks: 1, times: 1 });
    expect(filled(['f2l'])).toEqual({ blocks: 4, times: 1 });
    expect(filled(STAGES)).toEqual({ blocks: 7, times: 4 });
    // A pause is never the best of anything.
    const { turns } = detailsOf(sampleSolve(), STAGES);
    const pauses = marksOf(cardOf(turns)).filter(({ height }) => height === 2);
    expect(pauses).toHaveLength(6);
    expect(pauses.every(({ fill }) => fill === 'graphite')).toBe(true);
  });

  it('a best single wears it too', () => {
    const { turns, cube } = detailsOf(sampleSolve());
    for (const details of [turns, cube]) {
      expect(textIn(cardOf(details, '10.48', true), '10.48').fill).toBe('goodText');
      expect(textIn(cardOf(details, '10.48', false), '10.48').fill).toBe('ink');
    }
  });

  it('the bar goes from margin to margin, its corners never wider than its marks', () => {
    for (const solve of [sampleSolve(), stretched(1, 1, ['pair2', 'oll']), stretched(1, 400)]) {
      const { turns, cube } = detailsOf(solve);
      for (const details of [turns, cube]) {
        const marks = marksOf(cardOf(details));
        const last = marks[marks.length - 1]!;
        expect(marks[0]!.x).toBe(MARGIN);
        expect(last.x + last.width).toBeCloseTo(MARGIN + INNER, 5);
        for (const { radius, width, height } of marks) {
          expect(radius).toBeLessThanOrEqual(Math.min(width, height) / 2);
        }
      }
    }
  });

  it('what was skipped isn’t there', () => {
    const { turns } = detailsOf(stretched(1, 1, ['pair3', 'oll']));
    expect(turns.lines.map(({ name }) => name)).toEqual(['Cruz', 'Par 1', 'Par 2', 'Par 4', 'PLL']);
    const shapes = cardOf(turns);
    expect(textsOf(shapes).some(({ text }) => text === 'OLL')).toBe(false);
    // What is left keeps to the bottom, at the board's size.
    const rows = textsOf(shapes).filter(({ y, x }) => y > 340 && x < 100);
    expect(rows.map(({ y }) => Math.round(y))).toEqual([436, 464, 492, 520, 548]);
    expectTidy(shapes, 'skipped');
  });

  it('a step whose turns came to nothing has no line', () => {
    const solve = stretched(1, 1, ['pair1', 'pair2', 'pair3', 'pair4', 'oll', 'pll']);
    const steps = solve.analysis.steps.map((step) =>
      step.id === 'cross' ? step : { ...step, from: 6, to: step.id === 'pll' ? 8 : 6 },
    );
    const moves = [...movesFrom("F' U' B2 R D F'"), ...movesFrom("U U'")].map((move, at) => ({
      move,
      at,
    }));
    const { turns } = detailsOf({ ...solve, moves, analysis: { ...solve.analysis, steps } });
    expect(turns.lines.map(({ name }) => name)).toEqual(['Cruz']);
  });

  it('half turns made in two quarters are one', () => {
    const turns = sampleTurns().flatMap(({ move, at }) =>
      move === 'D2' ? (['D', 'D'] as const).map((half) => ({ move: half, at })) : [{ move, at }],
    );
    const { lines } = detailsOf(solveFrom(turns, SAMPLE_SCRAMBLE)).turns;
    expect(lines[1]!.moves.join(' ')).toBe("B' U2 B U' B' U' B");
  });

  it('there are none without steps: another method, not finished, nothing that can be read', () => {
    const none = (solve: SolveMoves | null) =>
      solveDetails(solve, SAMPLE_SCRAMBLE, { nameOf: inPortuguese, best: [], precision: 2 });
    const unfinished = solveFrom(sampleTurns().slice(0, 30), SAMPLE_SCRAMBLE);
    expect(unfinished.analysis.steps).toEqual([]);
    expect(none(unfinished)).toBeNull();
    expect(none(null)).toBeNull();
    const solve = sampleSolve();
    const other = { ...solve, analysis: { ...solve.analysis, cross: null, steps: [] } };
    expect(none(other)).toBeNull();
    expect(none(readMovesJson('{', SAMPLE_SCRAMBLE))).toBeNull();
  });

  it('reads what was stored, even when the scramble can’t be read', () => {
    const stored = readMovesJson(toMovesJson(sampleSolve()), 'anything');
    const details = solveDetails(stored, 'anything', {
      nameOf: inPortuguese,
      best: [],
      precision: 2,
    })!;
    expect(details.cube.facelets).toBe(applied(SOLVED, parseMoves(SAMPLE_SCRAMBLE)!));
    expect(details.turns.lines).toHaveLength(7);
  });

  it('tells in words what is drawn', () => {
    const { turns, cube } = detailsOf(sampleSolve());
    expect(solveWords(cube)).toBe('Cruz 1.12, F2L 5.59, OLL 1.35, PLL 2.42');
    expect(solveWords(turns)).toMatch(
      /^Cruz 1\.12, F2L 5\.59, OLL 1\.35, PLL 2\.42\. Cruz: F' U' B2 R D F'\. Par 1: B' U2/,
    );
  });

  const penalties: Penalty[] = ['none', 'plus2', 'dnf'];
  const languages = { 'en-US': namesIn(enUS), 'pt-BR': namesIn(ptBR) };
  for (const [language, nameOf] of Object.entries(languages)) {
    for (const precision of [2, 3] as const) {
      it(`nothing leaves the card or covers anything: ${language}, ${precision} decimals`, () => {
        // From a second to ten hours, with few turns and with hundreds.
        for (const time of [0.1, 1, 6, 12, 400, 3500]) {
          for (const turns of [1, 2, 4, 12]) {
            for (const skipped of [[], ['oll'], ['pair1', 'pair2'], ['cross', 'pll']] as const) {
              const solve = stretched(turns, time, skipped);
              const details = detailsOf(solve, ['pll'], precision, nameOf);
              for (const penalty of penalties) {
                const text = formatSolve(solve.analysis.duration, penalty, precision);
                const what = `${language} ${text} ${turns} ${skipped.join()}`;
                expectTidy(cardOf(details.cube, text), what);
                expectTidy(cardOf(details.turns, text), what);
              }
            }
          }
        }
      });
    }
  }

  it('decimals are those of the preference', () => {
    const details = detailsOf(sampleSolve(), [], 3);
    expect(textIn(cardOf(details.turns), '1.120')).toBeDefined();
    expect(solveWords(details.cube)).toBe('Cruz 1.120, F2L 5.590, OLL 1.350, PLL 2.420');
  });

  it('a very short stage’s label keeps clear of the next one', () => {
    const solve = stretched(1, 1);
    const shares: Record<StepId, number> = {
      cross: 9000,
      pair1: 5,
      pair2: 5,
      pair3: 5,
      pair4: 5,
      oll: 8,
      pll: 4,
    };
    const steps = solve.analysis.steps.map((step) => ({
      ...step,
      recognition: step.id === 'cross' ? 0 : 1,
      execution: shares[step.id],
    }));
    const details = detailsOf({ ...solve, analysis: { ...solve.analysis, steps } });
    expectTidy(cardOf(details.turns), 'short last');
    const reversed = steps.map((step) => ({
      ...step,
      execution: step.id === 'pll' ? 9000 : 5,
    }));
    const other = detailsOf({ ...solve, analysis: { ...solve.analysis, steps: reversed } });
    expectTidy(cardOf(other.cube), 'short first');
    for (const card of [cardOf(details.turns), cardOf(other.cube)]) {
      for (const { radius, width, height } of marksOf(card)) {
        expect(radius).toBeLessThanOrEqual(Math.min(width, height) / 2);
      }
    }
  });

  it('the times of the stages shrink only when they don’t fit', () => {
    const sizes = (time: number) => {
      const shapes = cardOf(detailsOf(stretched(1, time), [], 3).turns);
      const labels = textsOf(shapes).filter(({ y }) => y === 318);
      return new Set(labels.map(({ size }) => size));
    };
    expect(sizes(1)).toEqual(new Set([16]));
    expect(sizes(60)).toEqual(new Set([16]));
    expect(sizes(3500)).toEqual(new Set([13]));
  });

  it('the time is as large as it fits, and on the cube’s card never as large as alone', () => {
    const { turns, cube } = detailsOf(sampleSolve());
    const sizes = (details: SolveDetails) =>
      ['9.87', '10.48', '59.999', '1:12.08', '12:34.56+', '23:59:59.999+', 'DNF'].map(
        (time) => textsOf(cardOf(details, time)).find((shape) => shape.text === time)!.size,
      );
    expect(sizes(turns)).toEqual([128, 128, 112, 112, 84, 48, 128]);
    expect(sizes(cube)).toEqual([112, 112, 112, 112, 84, 48, 112]);
  });
});

describe('the reconstruction on the card', () => {
  const line = (name: string, count: number, moves = ["R'", 'U2', 'F']) => ({
    name,
    moves: Array.from({ length: count }, (_, index) => moves[index % moves.length]!),
  });
  const seven = (count: number) =>
    ['Cruz', 'Par 1', 'Par 2', 'Par 3', 'Par 4', 'OLL', 'PLL'].map((name) => line(name, count));
  const shownOf = (lines: ReturnType<typeof seven>) =>
    layoutTurns(lines).rows.flatMap(({ moves }) => moves.map(({ text }) => text));

  it('carries every turn, in order, for as many as a person makes', () => {
    for (const count of [1, 8, 16, 17, 25, 40, 45]) {
      const lines = seven(count);
      expect(shownOf(lines), `${count}`).toEqual(lines.flatMap(({ moves }) => moves));
    }
  });

  it('names each step once, on its first row', () => {
    const { rows } = layoutTurns([line('Cruz', 40), line('PLL', 5)]);
    expect(rows.length).toBeGreaterThan(2);
    expect(rows.map(({ name }) => name).filter((name) => name !== null)).toEqual(['Cruz', 'PLL']);
    expect(rows[0]!.name).toBe('Cruz');
    expect(rows[rows.length - 1]!.name).toBe('PLL');
  });

  it('brings the lines closer before making the type smaller, and never too close', () => {
    expect(layoutTurns(seven(9))).toMatchObject({ size: 16, lineHeight: 28 });
    // One step goes on to a second row.
    const eight = layoutTurns([...seven(9).slice(1), line('PLL', 19)]);
    expect(eight).toMatchObject({ size: 16, lineHeight: 27 });
    let last = 16;
    for (let count = 1; count < 120; count++) {
      const { size, lineHeight, rows } = layoutTurns(seven(count));
      expect(size, `${count}`).toBeLessThanOrEqual(last);
      expect(lineHeight, `${count}`).toBeGreaterThanOrEqual(size * 1.4 - 0.001);
      expect(rows.length * lineHeight, `${count}`).toBeLessThanOrEqual(216.001);
      last = size;
    }
    expect(last).toBe(9);
  });

  it('cuts what can’t fit at the smallest size, and says so', () => {
    const long = line('Par 1', 600);
    const lines = [
      line('Cruz', 6),
      { ...long, moves: ['B2', ...long.moves.slice(1)] },
      line('PLL', 9),
    ];
    const { size, rows } = layoutTurns(lines);
    expect(size).toBe(9);
    expect(rows).toHaveLength(17);
    const textOf = (index: number) => rows[index]!.moves.map(({ text }) => text);
    // The long step lost its end; the others are whole.
    expect(textOf(0)).toEqual(lines[0]!.moves);
    expect(textOf(16)).toEqual(lines[2]!.moves);
    expect(textOf(1)[0]).toBe('B2');
    expect(textOf(15).at(-1)).toBe('…');
    expect(rows.flatMap(({ moves }) => moves).filter(({ text }) => text === '…')).toHaveLength(1);
    for (const { moves } of rows) {
      const last = moves[moves.length - 1]!;
      expect(last.x + advanceOf(last.text, 'semibold') * size).toBeLessThanOrEqual(INNER + 0.01);
    }
  });

  it('the dots fit even in a row that was full', () => {
    // "F" is narrower than the dots that take its place.
    for (let room = 0; room < 12; room++) {
      const lines = [line('x'.repeat(8) + '.'.repeat(room), 1200, ["F'", 'F', 'L'])];
      const { size, rows } = layoutTurns(lines);
      const last = rows[rows.length - 1]!.moves.at(-1)!;
      expect(last.text).toBe('…');
      expect(last.x + advanceOf('…', 'semibold') * size, `${room}`).toBeLessThanOrEqual(INNER);
    }
  });

  it('a long name moves the turns, all of them', () => {
    const { rows, size } = layoutTurns([line('Primeiro par', 4), line('PLL', 4)]);
    expect(rows[0]!.moves[0]!.x).toBe(rows[1]!.moves[0]!.x);
    expect(rows[0]!.moves[0]!.x).toBeGreaterThan(advanceOf('Primeiro par', 'medium') * size);
  });

  it('leaves the same space after every turn, also after the one the font draws narrower', () => {
    const { rows, size } = layoutTurns([line('Cruz', 4, ["L'", 'U2', "R'"])]);
    const starts = rows[0]!.moves.map(({ x }) => x / size);
    expect(starts[0]).toBe(4);
    expect(starts[1]! - starts[0]!).toBeCloseTo(advanceOf("L'", 'semibold') - 0.12 + 0.3875, 2);
    expect(starts[2]! - starts[1]!).toBeCloseTo(advanceOf('U2', 'semibold') + 0.3875, 2);
    expect(starts[3]! - starts[2]!).toBeCloseTo(advanceOf("R'", 'semibold') + 0.3875, 2);
  });

  it('nothing to show is no rows', () => {
    expect(layoutTurns([]).rows).toEqual([]);
  });
});

describe('every way of holding the cube', () => {
  // The same solve, of a cube held otherwise: the same turns in the hands, another scramble.
  const spin = (move: string, map: Record<Face, Face>) => map[move[0] as Face] + move.slice(1);
  const maps: Record<string, Record<Face, Face>> = {
    z2: { U: 'D', D: 'U', L: 'R', R: 'L', F: 'F', B: 'B' },
    x: { U: 'F', F: 'D', D: 'B', B: 'U', R: 'R', L: 'L' },
    z: { U: 'L', L: 'D', D: 'R', R: 'U', F: 'F', B: 'B' },
  };
  it.each(Object.entries(maps))('%s', (_, map) => {
    const scramble = SAMPLE_SCRAMBLE.split(' ')
      .map((move) => spin(move, map))
      .join(' ');
    const turns = sampleTurns().map(({ move, at }) => ({
      move: movesFrom(spin(move, map))[0]!,
      at,
    }));
    const { turns: card, cube } = solveDetails(solveFrom(turns, scramble), scramble, {
      nameOf: inPortuguese,
      best: [],
      precision: 2,
    })!;
    expect(card.lines).toHaveLength(7);
    expect(cube.facelets).toBe(applied(SOLVED, movesFrom(scramble)));
    expectTidy(cardOf(card), 'held');
  });
});
