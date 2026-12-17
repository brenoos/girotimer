import { FREE_STICKERS, HANDS_PATH, MARK_SIZE, STICKER_RADIUS, STICKER_SIDE } from '../brand/mark';
import { BODY_REACH, type PuzzlePieces } from '../scramble/pieces';

import {
  CARD_HEIGHT,
  CARD_WIDTH,
  INNER,
  MARGIN,
  type CardColors,
  type CardShape,
  type Weight,
} from './shapes';
import { solveShapes, type SolveDetails } from './solveCard';

export { CARD_HEIGHT, CARD_WIDTH, type CardColors, type CardShape, type Weight };

/** What the card is about; every text comes translated and formatted. */
export type CardContent = {
  puzzle: string;
  label: string;
  time: string;
  /** A best wears the session's color. */
  best: boolean;
  details:
    | { kind: 'scramble'; rows: string[][]; fixedRows: boolean; pieces: PuzzlePieces | null }
    /** The times of an average, oldest first; dropped ones in parentheses. */
    | { kind: 'times'; times: string[] }
    /** Too many times to list: their line. A DNF is Infinity and leaves a gap. */
    | { kind: 'trend'; values: number[] }
    | { kind: 'numbers'; numbers: { label: string; value: string }[] }
    | SolveDetails;
};

/** Approximate advance of a Manrope SemiBold glyph, as a share of its size. */
const NARROW = new Set(["'", '(', ')', ',', '/', '-', '+', '.', ':']);
const emsOf = (text: string) =>
  [...text].reduce((sum, character) => sum + (NARROW.has(character) ? 0.44 : 0.64), 0);

const DRAWING_WIDTH = 148;
const DRAWING_GAP = 24;
/** The scramble may take this much of the card's height. */
const SCRAMBLE_HEIGHT = 190;
const SCRAMBLE_SIZES = [18, 16, 14, 12, 11, 10, 9];

export type ScrambleLayout = {
  size: number;
  lineHeight: number;
  cell: number;
  rows: string[][];
  drawing: boolean;
};

/** Moves in aligned columns, at the largest size that fits beside the drawing, or alone. */
export function layoutScramble(
  given: string[][],
  fixedRows: boolean,
  hasDrawing: boolean,
): ScrambleLayout {
  const moves = given.flat();
  const longest = Math.max(fixedRows ? 1.3 : 2, ...moves.map(emsOf));
  // Past a point the moves need the whole width more than the card needs the drawing.
  for (const drawing of hasDrawing && moves.length <= 30 ? [true, false] : [false]) {
    const available = drawing ? INNER - DRAWING_WIDTH - DRAWING_GAP : INNER;
    for (const size of SCRAMBLE_SIZES) {
      const cell = Math.ceil(longest * size) + Math.round(size * 0.35);
      const lineHeight = Math.round(size * 1.5);
      const columns = Math.floor(available / cell);
      const widest = Math.max(1, ...given.map((row) => row.length));
      if (columns < 1 || (fixedRows && widest > columns)) continue;
      const rows = fixedRows
        ? given
        : Array.from({ length: Math.ceil(moves.length / columns) }, (_, index) =>
            moves.slice(index * columns, (index + 1) * columns),
          );
      if (rows.length * lineHeight > SCRAMBLE_HEIGHT) continue;
      // Beside the drawing a tiny scramble reads worse than one alone.
      if (drawing && size < 14) continue;
      return { size, lineHeight, cell, rows, drawing };
    }
  }
  // Nothing fits (a scramble longer than any puzzle's): the smallest type, cut to the card.
  const size = SCRAMBLE_SIZES[SCRAMBLE_SIZES.length - 1]!;
  const cell = Math.ceil(longest * size) + 2;
  const columns = Math.max(1, Math.floor(INNER / cell));
  const lineHeight = Math.round(size * 1.5);
  const rows = Array.from(
    {
      length: Math.min(Math.floor(SCRAMBLE_HEIGHT / lineHeight), Math.ceil(moves.length / columns)),
    },
    (_, index) => moves.slice(index * columns, (index + 1) * columns),
  );
  return { size, lineHeight, cell, rows, drawing: false };
}

/** The time's size: as large as its length leaves it. */
function timeSize(time: string): { size: number; letterSpacing: number } {
  if (time.length <= 5) return { size: 128, letterSpacing: -5 };
  if (time.length <= 7) return { size: 96, letterSpacing: -4 };
  return { size: 76, letterSpacing: -3 };
}

const TREND_HEIGHT = 120;

/** The line through the values, slow ones up as in Stats, and where the fastest one sits. */
function trendOf(values: readonly number[]) {
  const finite = values.filter(Number.isFinite);
  const lowest = Math.min(...finite);
  const span = Math.max(...finite) - lowest || 1;
  const pointAt = (index: number, value: number): [number, number] => [
    Math.round((index / Math.max(1, values.length - 1)) * INNER * 10) / 10,
    Math.round((6 + (1 - (value - lowest) / span) * (TREND_HEIGHT - 12)) * 10) / 10,
  ];
  let d = '';
  let drawing = false;
  values.forEach((value, index) => {
    if (!Number.isFinite(value)) {
      drawing = false;
      return;
    }
    const [x, y] = pointAt(index, value);
    d += `${drawing ? 'L' : 'M'}${x} ${y}`;
    drawing = true;
  });
  return { d, best: pointAt(values.indexOf(lowest), lowest) };
}

/**
 * The share card, laid out as plain shapes. The preview (SVG) and the image
 * (SVG on native, a canvas on web) draw the same list, so what is shared is
 * what was seen.
 */
export function layoutCard(content: CardContent, colors: CardColors): CardShape[] {
  const shapes: CardShape[] = [
    {
      kind: 'rect',
      x: 0,
      y: 0,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      radius: 0,
      fill: colors.paper,
    },
  ];
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    weight: Weight,
    fill: string,
    letterSpacing = 0,
    anchor: 'start' | 'end' = 'start',
  ) => shapes.push({ kind: 'text', text: value, x, y, size, weight, letterSpacing, fill, anchor });

  // The mark, the name and the puzzle.
  const markSide = 32;
  const scale = markSide / MARK_SIZE;
  for (const [x, y] of FREE_STICKERS) {
    shapes.push({
      kind: 'rect',
      x: MARGIN + x * scale,
      y: MARGIN + y * scale,
      width: STICKER_SIDE * scale,
      height: STICKER_SIDE * scale,
      radius: STICKER_RADIUS * scale,
      fill: colors.quiet,
    });
  }
  shapes.push({
    kind: 'path',
    d: HANDS_PATH,
    fill: colors.hands,
    stroke: null,
    strokeWidth: 0,
    place: [MARGIN, MARGIN, scale],
  });
  text('Giro', MARGIN + markSide + 12, MARGIN + 24, 22, 'bold', colors.ink, -0.3);
  text(content.puzzle, CARD_WIDTH - MARGIN, MARGIN + 22, 16, 'medium', colors.graphite, 0, 'end');

  const { details } = content;
  const timeFill = content.best ? colors.goodText : colors.ink;
  if (details.kind === 'turns' || details.kind === 'cube') {
    return [...shapes, ...solveShapes(details, content.time, timeFill, colors)];
  }

  // The details sit on the bottom margin.
  const bottom = CARD_HEIGHT - MARGIN;
  let detailsHeight = 0;
  if (details.kind === 'scramble') {
    const layout = layoutScramble(details.rows, details.fixedRows, details.pieces !== null);
    const pieces = layout.drawing ? details.pieces : null;
    const drawingScale = pieces ? DRAWING_WIDTH / pieces.box.width : 0;
    const drawingHeight = pieces ? pieces.box.height * drawingScale : 0;
    const scrambleHeight = layout.rows.length * layout.lineHeight;
    detailsHeight = Math.max(scrambleHeight, drawingHeight);
    layout.rows.forEach((row, rowIndex) => {
      const baseline =
        bottom - scrambleHeight + rowIndex * layout.lineHeight + layout.lineHeight * 0.74;
      row.forEach((move, column) =>
        text(move, MARGIN + column * layout.cell, baseline, layout.size, 'semibold', colors.ink),
      );
    });
    if (pieces) {
      const place: [number, number, number] = [
        CARD_WIDTH - MARGIN - DRAWING_WIDTH - pieces.box.x * drawingScale,
        bottom - drawingHeight - pieces.box.y * drawingScale,
        drawingScale,
      ];
      for (const d of pieces.body) {
        shapes.push({
          kind: 'path',
          d,
          fill: colors.body,
          stroke: colors.body,
          strokeWidth: 2 * BODY_REACH,
          place,
        });
      }
      for (const { d, color, corner } of pieces.stickers) {
        const fill = colors.puzzleFill(color);
        shapes.push({ kind: 'path', d, fill, stroke: fill, strokeWidth: 2 * corner, place });
      }
    }
  } else if (details.kind === 'times') {
    const columns = details.times.length > 5 ? 4 : Math.max(1, details.times.length);
    const longest = Math.max(...details.times.map((time) => time.length), 1);
    const size = longest > 7 ? 14 : 16;
    const lineHeight = 32;
    const rows = Math.ceil(details.times.length / columns);
    detailsHeight = rows * lineHeight;
    details.times.forEach((time, index) => {
      const x = MARGIN + (index % columns) * (INNER / columns);
      const y = bottom - detailsHeight + Math.floor(index / columns) * lineHeight + 24;
      text(time, x, y, size, 'medium', time.startsWith('(') ? colors.graphite : colors.ink);
    });
  } else if (details.kind === 'trend') {
    detailsHeight = TREND_HEIGHT;
    if (details.values.some(Number.isFinite)) {
      const { d, best } = trendOf(details.values);
      const place: [number, number, number] = [MARGIN, bottom - TREND_HEIGHT, 1];
      shapes.push({
        kind: 'path',
        d,
        fill: null,
        stroke: colors.trendLine,
        strokeWidth: 1.75,
        place,
      });
      shapes.push({
        kind: 'rect',
        x: MARGIN + best[0] - 4,
        y: bottom - TREND_HEIGHT + best[1] - 4,
        width: 8,
        height: 8,
        radius: 4,
        fill: colors.trendLine,
      });
    }
  } else {
    detailsHeight = 52;
    details.numbers.forEach(({ label, value }, index) => {
      const x = MARGIN + index * (INNER / Math.max(1, details.numbers.length));
      text(label, x, bottom - 38, 13, 'medium', colors.graphite);
      text(value, x, bottom - 6, value.length > 6 ? 22 : 28, 'semibold', colors.ink, -0.6);
    });
  }

  // The time is centered in what is left, its label above it.
  const { size, letterSpacing } = timeSize(content.time);
  const blockHeight = 24 + size;
  const top = MARGIN + markSide + 24;
  const start = top + Math.max(0, (bottom - detailsHeight - 24 - top - blockHeight) / 2);
  text(content.label, MARGIN, start + 18, 16, 'medium', colors.graphite);
  text(
    content.time,
    MARGIN - size * 0.04,
    start + 24 + size * 0.86,
    size,
    'semibold',
    timeFill,
    letterSpacing,
  );
  return shapes;
}
