import { layoutBar, type Bar } from '../cube/bar';
import { axesOf, RESTING_PITCH, RESTING_YAW, tilted } from '../cube/pose';
import { scrambledBefore } from '../cube/scrambled';
import { FACES, type Facelets } from '../cube/state';
import type { SolveMoves, Stage, Step, StepId } from '../cube/types';
import { BLOCK_PATHS, BODY_CORNER, cubePaths, PIECE_SIDE } from '../cube/view';
import { formatDuration, type Precision } from '../format/time';
import { movesOf } from '../replay/reconstruction';
import { replayOf } from '../replay/timeline';

import { CARD_HEIGHT, CARD_WIDTH, INNER, MARGIN, type CardColors, type CardShape } from './shapes';
import { ELLIPSIS, KERNED, KERNING, widthOf } from './widths';

/** The stages of a solve, for the bar under its time. */
export type SolveStages = {
  steps: readonly Pick<Step, 'id' | 'recognition' | 'execution'>[];
  names: Record<Stage, string>;
  /** Those no other solve of the session beat wear its color. */
  best: readonly Stage[];
  precision: Precision;
};

/** A step of the reconstruction: what it's called and its turns. */
export type TurnsLine = { name: string; moves: readonly string[] };

/** What the card of a solve made with a smart cube shows besides its time. */
export type SolveDetails =
  | { kind: 'turns'; stages: SolveStages; lines: readonly TurnsLine[] }
  /** The scrambled cube, white up and green in front. */
  | { kind: 'cube'; stages: SolveStages; facelets: Facelets };

/**
 * Both cards of a solve. Null when its turns say nothing about its stages (it
 * wasn't CFOP, or wasn't finished): then it's shared as any other solve.
 */
export function solveDetails(
  solve: SolveMoves | null,
  scramble: string,
  parts: { nameOf: (part: Stage | StepId) => string; best: readonly Stage[]; precision: Precision },
): { [Kind in SolveDetails['kind']]: Extract<SolveDetails, { kind: Kind }> } | null {
  const replay = solve && replayOf(solve, scramble);
  if (!replay || replay.steps.length === 0) return null;
  const { nameOf, best, precision } = parts;
  const stages: SolveStages = {
    steps: replay.steps,
    names: { cross: nameOf('cross'), f2l: nameOf('f2l'), oll: nameOf('oll'), pll: nameOf('pll') },
    best,
    precision,
  };
  // A step that was skipped has no turns.
  const lines = replay.steps
    .map((step): TurnsLine => ({ name: nameOf(step.id), moves: movesOf(replay, step) }))
    .filter(({ moves }) => moves.length > 0);
  const facelets = scrambledBefore(
    solve.moves.map(({ move }) => move),
    scramble,
  );
  return {
    turns: { kind: 'turns', stages, lines },
    cube: { kind: 'cube', stages, facelets },
  };
}

/** The card in words, for someone who can't see it. */
export function solveWords(details: SolveDetails): string {
  const { steps, names, precision } = details.stages;
  const stages = layoutBar(steps, 0)
    .stages.map(({ stage, time }) => `${names[stage]} ${formatDuration(time, precision)}`)
    .join(', ');
  if (details.kind === 'cube') return stages;
  const lines = details.lines.map(({ name, moves }) => `${name}: ${moves.join(' ')}`);
  return [stages, ...lines].join('. ');
}

const TIME_SIZES = [128, 112, 96, 84, 72, 60, 48, 40];
const spacingOf = (size: number) => Math.max(-4, -size / 28);

function timeShape(
  time: string,
  fill: string,
  baseline: number,
  largest: number,
): Extract<CardShape, { kind: 'text' }> {
  const fits = (size: number) =>
    widthOf(time) * size + spacingOf(size) * (time.length - 1) <= INNER;
  const size =
    TIME_SIZES.find((each) => each <= largest && fits(each)) ?? TIME_SIZES[TIME_SIZES.length - 1]!;
  return {
    kind: 'text',
    text: time,
    x: MARGIN - size * 0.04,
    y: baseline,
    size,
    weight: 'semibold',
    letterSpacing: spacingOf(size),
    fill,
    anchor: 'start',
  };
}

const MARK_HEIGHT = 12;
const MARK_RADIUS = 3;
const LINE_HEIGHT = 2;
/** From the top of the bar to the baselines of a stage's name and of its time. */
const NAME_BASELINE = 32;
const TIME_BASELINE = 54;
const NAME_SIZE = 13;
/** Room between a label and the next one; the second, when they don't fit with the first. */
const LABEL_SPACES = [
  { size: 16, after: 12 },
  { size: 13, after: 6 },
] as const;

function stagesShapes(
  { steps, names, best, precision }: SolveStages,
  top: number,
  colors: CardColors,
): CardShape[] {
  const timeText = (time: number) => formatDuration(time, precision);
  const [roomy, tight] = LABEL_SPACES.map(({ size, after }) => {
    const roomOf = (stage: Stage, time: number) =>
      Math.max(widthOf(names[stage]) * NAME_SIZE, widthOf(timeText(time)) * size) + after;
    const bar = layoutBar(steps, INNER, roomOf);
    const labels = bar.stages.reduce((sum, { stage, time }) => sum + roomOf(stage, time), 0);
    return { bar, size, fits: labels <= INNER };
  }) as [{ bar: Bar; size: number; fits: boolean }, { bar: Bar; size: number }];
  const { bar, size } = roomy.fits ? roomy : tight;

  // Moments too short to be seen are drawn all the same, and may push the last ones out.
  const end = bar.marks.reduce((farthest, { x, width }) => Math.max(farthest, x + width), INNER);
  const share = INNER / end;
  const marks = bar.marks.map(({ kind, stage, ...mark }): CardShape => {
    const width = mark.width * share;
    const height = kind === 'recognition' ? LINE_HEIGHT : MARK_HEIGHT;
    return {
      kind: 'rect',
      x: MARGIN + mark.x * share,
      y: top + (MARK_HEIGHT - height) / 2,
      width,
      height,
      // Wider than half its side, a corner isn't drawn alike everywhere.
      radius: Math.min(kind === 'recognition' ? LINE_HEIGHT / 2 : MARK_RADIUS, width / 2),
      fill:
        kind === 'recognition'
          ? colors.graphite
          : best.includes(stage)
            ? colors.goodLine
            : colors.ink,
    };
  });
  const labels = bar.stages.flatMap(({ stage, x, time }): CardShape[] => {
    const place = { kind: 'text', x: MARGIN + x, letterSpacing: 0, anchor: 'start' } as const;
    return [
      {
        ...place,
        text: names[stage],
        y: top + NAME_BASELINE,
        size: NAME_SIZE,
        weight: 'medium',
        fill: colors.graphite,
      },
      {
        ...place,
        text: timeText(time),
        y: top + TIME_BASELINE,
        size,
        weight: 'semibold',
        fill: best.includes(stage) ? colors.goodText : colors.ink,
      },
    ];
  });
  return [...marks, ...labels];
}

const TURN_SIZES = [16, 15, 14, 13, 12, 11, 10, 9];
/** Lines are this far apart, as a share of the type's size, and get closer before it shrinks. */
const LOOSE = 1.75;
const CLOSE = 1.4;
/** The names' column, and the space after a name or a turn. */
const NAMES_WIDTH = 4;
const NAME_SPACE = 0.75;
const TURN_SPACE = 0.3875;
/** From the middle of a line to its baseline. */
const MIDDLE_TO_BASELINE = 0.383;
const TURNS_TOP = 340;
const TURNS_BOTTOM = CARD_HEIGHT - 44;

type TurnsRow = { name: string | null; moves: { text: string; x: number }[] };
export type TurnsLayout = { size: number; lineHeight: number; rows: TurnsRow[] };

/** From where a turn begins to where the next one does. */
const strideOf = (move: string) => widthOf(move) - (move === KERNED ? KERNING : 0) + TURN_SPACE;

const startOf = (row: readonly string[], index: number) =>
  row.slice(0, index).reduce((sum, move) => sum + strideOf(move), 0);

const fitsIn = (width: number, row: readonly string[]) =>
  startOf(row, row.length - 1) + widthOf(row[row.length - 1]!) <= width;

/** The moves of a step in rows of at most `width`, in shares of the type's size. */
function wrapped(moves: readonly string[], width: number): string[][] {
  const rows: string[][] = [];
  for (const move of moves) {
    const row = rows[rows.length - 1];
    if (row && fitsIn(width, [...row, move])) row.push(move);
    else rows.push([move]);
  }
  return rows;
}

/** The reconstruction, at the largest size its turns leave it. */
export function layoutTurns(lines: readonly TurnsLine[]): TurnsLayout {
  const room = TURNS_BOTTOM - TURNS_TOP;
  const names = Math.max(NAMES_WIDTH, ...lines.map(({ name }) => widthOf(name) + NAME_SPACE));
  const steps = (size: number) =>
    lines.map(({ name, moves }) => ({ name, rows: wrapped(moves, INNER / size - names) }));
  const countOf = (each: ReturnType<typeof steps>) =>
    each.reduce((sum, { rows }) => sum + rows.length, 0);

  const smallest = TURN_SIZES[TURN_SIZES.length - 1]!;
  const size = TURN_SIZES.find((each) => countOf(steps(each)) * each * CLOSE <= room) ?? smallest;
  const shown = steps(size);
  // No one's solve is this long: the longest steps lose their ends, and say so.
  const most = Math.floor(room / (size * CLOSE));
  const cut = new Set<string[][]>();
  while (countOf(shown) > most) {
    const { rows } = shown.reduce((longest, step) =>
      step.rows.length > longest.rows.length ? step : longest,
    );
    rows.pop();
    cut.add(rows);
  }
  for (const rows of cut) {
    const row = rows[rows.length - 1]!;
    while (row.length > 0 && !fitsIn(INNER / size - names, [...row, ELLIPSIS])) row.pop();
    row.push(ELLIPSIS);
  }

  const rows = shown.flatMap((step) =>
    step.rows.map((moves, index): TurnsRow => ({
      name: index === 0 ? step.name : null,
      moves: moves.map((text, order) => ({
        text,
        x: (names + startOf(moves, order)) * size,
      })),
    })),
  );
  const lineHeight = Math.min(LOOSE * size, room / Math.max(1, rows.length));
  return { size, lineHeight, rows };
}

function turnsShapes(lines: readonly TurnsLine[], colors: CardColors): CardShape[] {
  const { size, lineHeight, rows } = layoutTurns(lines);
  return rows.flatMap(({ name, moves }, index): CardShape[] => {
    const middle = TURNS_BOTTOM - (rows.length - index - 0.5) * lineHeight;
    const place = {
      kind: 'text',
      y: middle + size * MIDDLE_TO_BASELINE,
      size,
      letterSpacing: 0,
      anchor: 'start',
    } as const;
    return [
      ...(name === null
        ? []
        : [{ ...place, text: name, x: MARGIN, weight: 'medium', fill: colors.graphite } as const]),
      ...moves.map(
        ({ text, x }) =>
          ({ ...place, text, x: MARGIN + x, weight: 'semibold', fill: colors.ink }) as const,
      ),
    ];
  });
}

const CUBE_SIDE = 256;
const CUBE_TOP = 96;

function cubeShapes(facelets: Facelets, colors: CardColors): CardShape[] {
  const axes = axesOf(tilted(RESTING_YAW, RESTING_PITCH));
  const place: [number, number, number] = [(CARD_WIDTH - CUBE_SIDE) / 2, CUBE_TOP, 1];
  return cubePaths(facelets, axes, CUBE_SIDE, -1, 0).flatMap((d, index): CardShape[] => {
    if (d === '') return [];
    // A block's paths: its body, then one for each face's color.
    const part = index % BLOCK_PATHS;
    if (part > 0) {
      const fill = colors.faceFill(FACES[part - 1] ?? null);
      return [{ kind: 'path', d, fill, stroke: null, strokeWidth: 0, place }];
    }
    const strokeWidth = 2 * BODY_CORNER * PIECE_SIDE * CUBE_SIDE;
    return [{ kind: 'path', d, fill: colors.body, stroke: colors.body, strokeWidth, place }];
  });
}

/** Where everything is on each card: the time's baseline and size, and the top of the bar. */
const PLACES = {
  turns: { time: 225, largest: 128, bar: 264 },
  cube: { time: 457, largest: 112, bar: 496 },
} as const;

/** Everything under the card's header. */
export function solveShapes(
  details: SolveDetails,
  time: string,
  timeFill: string,
  colors: CardColors,
): CardShape[] {
  const places = PLACES[details.kind];
  return [
    ...(details.kind === 'cube' ? cubeShapes(details.facelets, colors) : []),
    timeShape(time, timeFill, places.time, places.largest),
    ...stagesShapes(details.stages, places.bar, colors),
    ...(details.kind === 'turns' ? turnsShapes(details.lines, colors) : []),
  ];
}
