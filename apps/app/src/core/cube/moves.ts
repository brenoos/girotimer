import { analyze, ANALYSIS_VERSION } from './analysis';
import { caseNamed, HOLDS, seenFrom } from './cases';
import {
  applied,
  faceOf,
  FACES,
  moveOf,
  parseMoves,
  quartersOf,
  SOLVED,
  type Face,
  type Facelets,
  type Move,
} from './state';
import {
  STEP_IDS,
  stageOf,
  type Analysis,
  type CubeBrand,
  type SolveMoves,
  type Step,
  type TimedMove,
} from './types';

const BRANDS: readonly CubeBrand[] = ['gan', 'qiyi'];
export const MOST_MOVES = 2000;
/** A solve longer than a day is a mistake. */
const LONGEST_MS = 24 * 60 * 60 * 1000;
/** Longer than 2000 moves can be written: not worth parsing. */
const LONGEST_TEXT = 64_000;

/**
 * What is stored, in little space:
 * - the version of this format and the cube's brand;
 * - the turns, "R U R' U2";
 * - how long after the one before each of them was made, "0 120 95 240";
 * - the analysis: its version, the cross ("" if there is none), the turns,
 *   the duration and, when there is a cross, the seven steps, each as
 *   [recognition, execution, how many of the turns, turns counted, case], the
 *   case without the "F2L ", "OLL " or "PLL " that the step tells already.
 */
type Stored = {
  version: 1;
  device: CubeBrand;
  moves: string;
  times: string;
  analysis: [version: number, cross: Face | '', turns: number, duration: number, ...StoredStep[]];
};
type StoredStep = [
  recognition: number,
  execution: number,
  length: number,
  turns: number,
  name?: string,
];

function storedStep({ id, recognition, execution, from, to, turns, case: name }: Step): StoredStep {
  const step: StoredStep = [recognition, execution, to - from, turns];
  if (name !== null) step.push(name.slice(stageOf(id).length + 1));
  return step;
}

export function toMovesJson({ device, moves, analysis }: SolveMoves): string {
  const { version, cross, turns, duration, steps } = analysis;
  const stored: Stored = {
    version: 1,
    device,
    moves: moves.map(({ move }) => move).join(' '),
    times: moves.map(({ at }, index) => at - (moves[index - 1]?.at ?? 0)).join(' '),
    analysis: [version, cross ?? '', turns, duration, ...steps.map(storedStep)],
  };
  return JSON.stringify(stored);
}

/** A whole number from 0 to `most`. */
const isCount = (value: unknown, most: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= most;

function readMoves(turns: unknown, times: unknown): TimedMove[] | null {
  if (typeof turns !== 'string' || typeof times !== 'string') return null;
  const moves = parseMoves(turns);
  const waits = times === '' ? [] : times.split(' ');
  if (moves === null || moves.length > MOST_MOVES || moves.length !== waits.length) return null;
  if (!waits.every((wait) => /^\d{1,8}$/.test(wait))) return null;
  let at = 0;
  const timed = moves.map((move, index): TimedMove => {
    at += Number(waits[index]);
    return { move, at };
  });
  return at <= LONGEST_MS ? timed : null;
}

function readStep(stored: unknown, index: number, from: number): Step | null {
  if (!Array.isArray(stored) || stored.length > 5) return null;
  const [recognition, execution, length, turns, short = null]: unknown[] = stored;
  const id = STEP_IDS[index]!;
  if (!isCount(recognition, LONGEST_MS) || !isCount(execution, LONGEST_MS)) return null;
  if (!isCount(length, MOST_MOVES) || !isCount(turns, length)) return null;
  if (short !== null && typeof short !== 'string') return null;
  const name = short === null ? null : `${stageOf(id).toUpperCase()} ${short}`;
  if (name !== null && caseNamed(name)?.kind !== stageOf(id)) return null;
  return { id, recognition, execution, from, to: from + length, turns, case: name };
}

/** The analysis as it was stored; null when it can't be of that many moves. */
function readAnalysis(stored: unknown, count: number): Analysis | null {
  if (!Array.isArray(stored)) return null;
  const [version, cross, turns, duration, ...storedSteps]: unknown[] = stored;
  if (!isCount(version, ANALYSIS_VERSION)) return null;
  if (!isCount(turns, count) || !isCount(duration, LONGEST_MS)) return null;
  if (cross === '') {
    return storedSteps.length === 0 ? { version, cross: null, steps: [], turns, duration } : null;
  }
  const face = FACES.find((each) => each === cross);
  if (face === undefined || storedSteps.length !== STEP_IDS.length) return null;
  const steps: Step[] = [];
  let from = 0;
  let total = 0;
  for (const [index, storedItem] of storedSteps.entries()) {
    const step = readStep(storedItem, index, from);
    if (step === null) return null;
    steps.push(step);
    from = step.to;
    total += step.recognition + step.execution;
  }
  if (from !== count || total !== duration) return null;
  return { version, cross: face, steps, turns, duration };
}

/**
 * What `toMovesJson` wrote. Null for anything else: malformed, too long, out of
 * range, or written by a newer version of the app. An analysis made by older
 * rules is made again when the solve's scramble is given (and can be read), and
 * comes as it was otherwise.
 */
export function readMovesJson(text: string | null, scramble?: string | null): SolveMoves | null {
  if (text === null || text.length > LONGEST_TEXT) return null;
  let stored: unknown;
  try {
    stored = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof stored !== 'object' || stored === null) return null;
  const { version, device: brand, ...rest } = stored as Record<string, unknown>;
  const device = BRANDS.find((each) => each === brand);
  if (version !== 1 || device === undefined) return null;
  const moves = readMoves(rest.moves, rest.times);
  const analysis = moves && readAnalysis(rest.analysis, moves.length);
  if (!moves || !analysis) return null;
  const setup = scramble && analysis.version < ANALYSIS_VERSION ? parseMoves(scramble) : null;
  return {
    version: 1,
    device,
    moves,
    analysis: setup ? analyze(applied(SOLVED, setup), moves, analysis.duration) : analysis,
  };
}

/** Where a face of the cube is in the hands, with the cross at the bottom (`HOLDS`). */
export function faceInHands(face: Face, cross: Face): Face {
  return HOLDS[cross][face];
}

/** The face of the cube, with white up and green in front, that is at `face` in the hands. */
export function trueFace(face: Face, cross: Face): Face {
  return FACES.find((each) => HOLDS[cross][each] === face)!;
}

/**
 * The same turns as the hands make them, with the cross at the bottom. The cube
 * is taken as held one way through the solve: how the hands turn it around
 * between pairs isn't known. For a cross on U it's z2: U and D change places, and
 * so do L and R.
 */
export function toHands(moves: readonly Move[], cross: Face): Move[] {
  return moves.map((move) => moveOf(faceInHands(faceOf(move), cross), quartersOf(move))!);
}

/**
 * The cube as the hands see it, with the cross at the bottom. Both the places
 * and the letters are the hands': the 54 stickers go in the usual order for
 * someone holding it so, and a letter is the face, in the hands, whose center has
 * that color. A solved cube is `SOLVED`, and
 * `handsFacelets(applied(facelets, moves), cross)` is
 * `applied(handsFacelets(facelets, cross), toHands(moves, cross))`. To paint a
 * sticker, take the color of `trueFace(letter, cross)`.
 */
export function handsFacelets(facelets: Facelets, cross: Face): Facelets {
  return seenFrom(facelets, cross);
}
