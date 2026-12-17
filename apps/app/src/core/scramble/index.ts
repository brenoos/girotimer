// csTimer's scramblers (GPL-3.0, by cs0x7f): WCA scrambles for every event,
// plus an SVG image of the scrambled puzzle.
import * as cstimer from 'cstimer_module';

type PuzzleDefinition = {
  /** csTimer scramble type; also its image type. */
  type: string;
  /** Scramble length for random-move puzzles (0 = random-state). */
  length: number;
};

/** WCA events. Ids follow WCA event ids. */
export const PUZZLES = {
  '333': { type: '333', length: 0 },
  '222': { type: '222so', length: 0 },
  '444': { type: '444wca', length: 0 },
  '555': { type: '555wca', length: 60 },
  '666': { type: '666wca', length: 80 },
  '777': { type: '777wca', length: 100 },
  pyram: { type: 'pyrso', length: 10 },
  skewb: { type: 'skbso', length: 0 },
  minx: { type: 'mgmp', length: 70 },
  sq1: { type: 'sqrs', length: 0 },
  clock: { type: 'clkwca', length: 0 },
} as const satisfies Record<string, PuzzleDefinition>;

export type PuzzleId = keyof typeof PUZZLES;

/** In WCA order (object keys would put the numeric ids first). */
export const PUZZLE_IDS: readonly PuzzleId[] = [
  '333',
  '222',
  '444',
  '555',
  '666',
  '777',
  'pyram',
  'skewb',
  'minx',
  'sq1',
  'clock',
];

export function isPuzzleId(value: string): value is PuzzleId {
  return Object.prototype.hasOwnProperty.call(PUZZLES, value);
}

/** A new WCA scramble, with single spaces between moves. */
export function generateScramble(puzzle: PuzzleId): string {
  const { type, length } = PUZZLES[puzzle];
  return normalizeScramble(cstimer.getScramble(type, length));
}

/** SVG markup of the puzzle after applying `scramble`. */
export function scrambleImage(scramble: string, puzzle: PuzzleId): string {
  return cstimer.getImage(scramble, PUZZLES[puzzle].type);
}

/** Seeds the generator; production code passes a cryptographically random string. */
export function seedScrambler(seed: string) {
  cstimer.setSeed(seed);
}

export function normalizeScramble(scramble: string): string {
  return scramble.trim().split(/\s+/).join(' ');
}

/** Moves of a scramble, for the token grid: ["R'", "U2", "Fw", ...]. */
export function scrambleMoves(scramble: string): string[] {
  const normalized = normalizeScramble(scramble);
  return normalized ? normalized.split(' ') : [];
}

/**
 * Moves grouped into the rows a puzzle is read in. Megaminx scrambles are
 * seven rows that each end on a U turn; everything else is one long row
 * that the token grid wraps to the screen.
 */
export function scrambleRows(scramble: string, puzzle: PuzzleId): string[][] {
  const moves = scrambleMoves(scramble);
  if (puzzle !== 'minx') return moves.length ? [moves] : [];
  const rows: string[][] = [];
  let row: string[] = [];
  for (const move of moves) {
    row.push(move);
    if (move.startsWith('U')) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length) rows.push(row);
  return rows;
}
