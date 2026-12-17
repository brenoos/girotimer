import { HOLDS, recognizeOll, recognizePair, recognizePll, SLOTS, type Slot } from './cases';
import {
  faceOf,
  FACES,
  moveOf,
  NORMALS,
  OPPOSITE,
  PIECES,
  PLACES,
  quartersOf,
  SOLVED,
  turned,
  type Face,
  type Facelets,
  type Move,
} from './state';
import { STEP_IDS, type Analysis, type Step, type StepId, type TimedMove } from './types';

/*
 * How a solve is read. The cube is looked at after every turn: moment 0 is the
 * scramble and moment n the cube after n turns. For each face that could be the
 * cross's, a moment has a cross or not and, when it has, the pairs that are in
 * place. With that:
 *
 * - The cross ends at the first moment it is whole.
 * - The first two layers end at the first moment all four pairs are in place.
 * - A pair is completed at the first moment of its last stay: from there to the
 *   end of the first two layers it is in place, but for when it comes out and
 *   comes back while another is inserted (or the cross is broken). It only
 *   counts as gone, and completed again later, when it was out for more than
 *   `LONG_WAY_OUT` turns and, in the meantime, with the cross whole, a pair was
 *   in place that wasn't when it left: then it was lost, not set aside.
 * - The pairs are numbered in the order they were completed, and step n of them
 *   ends at the first moment, from the nth's on, with those n in place together.
 * - OLL ends at the first moment, from there on, that the last face is of one
 *   color with the first two layers whole. PLL takes the rest, the last turn of
 *   the last layer included. A mistake after a milestone is in the step in which
 *   it was made and mended: milestones aren't taken back.
 *
 * Steps follow one another and cover every turn. One whose milestone was already
 * there when the one before ended was skipped: nothing in it and no time.
 *
 * Any face satisfies that at the very end, so the cross's is the one that had its
 * cross and its pairs sooner, on the whole: the one with the least sum of the
 * moments those five steps end (the first of `FACES`, of two alike). A cross that
 * was there by chance isn't followed by its pairs, and layers that come out of the
 * last algorithm weren't preceded by theirs.
 *
 * And that face was only built by CFOP when no more than two pairs came with it or
 * at any other moment, and no more than three of the six steps after it were
 * skipped (a PLL that is just the last turn of the last layer counts as such): in
 * a solve by blocks several pairs come with the last edges of the cross, or as
 * the cube is solved. If not, or if it isn't solved at the end, there are no
 * steps. Layer by layer comes in the right order, and is read as CFOP: the first
 * pair takes the corners too.
 */

/** Grows when the rules above, or the tables of cases, change. */
export const ANALYSIS_VERSION = 1;

/** How many turns a pair may be out of its slot and still count as set aside. */
const LONG_WAY_OUT = 10;
/** How many pairs may be completed at once, or along with the cross. */
const MOST_AT_ONCE = 2;
/** How many steps may be skipped, of the six after the cross. */
const MOST_SKIPPED = 3;
/** A PLL of no more turns than these is just the last turn of the last layer: skipped. */
const MOST_LAST_TURNS = 2;

/** Where the stickers of each part are, with one face as the cross. */
type Layout = {
  cross: readonly number[];
  /** In the order of `SLOTS`. */
  pairs: readonly (readonly number[])[];
  top: readonly number[];
};

function layoutOf(cross: Face): Layout {
  const sides = FACES.filter((face) => face !== cross && face !== OPPOSITE[cross]);
  const inHands = (slot: Slot) =>
    sides.filter((face) => slot.includes(HOLDS[cross][face])) as [Face, Face];
  const pieceOf = (faces: readonly Face[]) => {
    const along = (axis: 0 | 1 | 2) => faces.reduce((sum, face) => sum + NORMALS[face][axis], 0);
    return PIECES.get([along(0), along(1), along(2)].join())!;
  };
  return {
    cross: sides.flatMap((side) => pieceOf([cross, side])),
    pairs: SLOTS.map((slot) => [...pieceOf([cross, ...inHands(slot)]), ...pieceOf(inHands(slot))]),
    top: PLACES.filter(({ face }) => face === OPPOSITE[cross]).map(({ index }) => index),
  };
}

const layouts = new Map<Face, Layout>();
function layoutFor(cross: Face): Layout {
  const layout = layouts.get(cross) ?? layoutOf(cross);
  layouts.set(cross, layout);
  return layout;
}

const solvedAt = (facelets: Facelets, indexes: readonly number[]) =>
  indexes.every((index) => facelets[index] === SOLVED[index]);

/** A moment's pairs as bits, one for each of `SLOTS`; null when the cross isn't whole. */
type Pairs = number | null;
const ALL_PAIRS = 15;

function pairsAt(facelets: Facelets, { cross, pairs }: Layout): Pairs {
  if (!solvedAt(facelets, cross)) return null;
  return pairs.reduce(
    (bits, stickers, index) => (solvedAt(facelets, stickers) ? bits | (1 << index) : bits),
    0,
  );
}

/** The first moment of the last stay of the pair `bit`, going back from `end`. */
function completedAt(moments: readonly Pairs[], bit: number, end: number): number {
  let completed = end;
  for (let moment = end - 1; moment >= 0; moment--) {
    const pairs = moments[moment]!;
    if (pairs === null || (pairs & bit) === 0) continue;
    if (completed - moment > LONG_WAY_OUT) {
      const others = moments
        .slice(moment + 1, completed)
        .some((between) => between !== null && (between & ~pairs) !== 0);
      if (others) break;
    }
    completed = moment;
  }
  return completed;
}

type Reading = {
  cross: Face;
  /** The moment each step ends, in the order of `STEP_IDS`. */
  ends: readonly number[];
  /** The slots, in the order their pairs were completed, and of `SLOTS` when it was together. */
  slots: readonly Slot[];
};

/** The solve, solved at the end, read with its cross on `cross`. */
function readingOf(states: readonly Facelets[], cross: Face): Reading {
  const layout = layoutFor(cross);
  const moments = states.map((facelets) => pairsAt(facelets, layout));
  const crossEnd = moments.findIndex((pairs) => pairs !== null);
  const layersEnd = moments.indexOf(ALL_PAIRS);

  const completed = SLOTS.map((slot, index) => ({
    slot,
    bit: 1 << index,
    moment: completedAt(moments, 1 << index, layersEnd),
  })).sort((first, second) => first.moment - second.moment);

  const pairEnds: number[] = [];
  let together = 0;
  for (const { bit, moment } of completed) {
    together |= bit;
    const all = together;
    pairEnds.push(
      moments.findIndex(
        (pairs, index) => index >= moment && pairs !== null && (pairs & all) === all,
      ),
    );
  }
  const orientedEnd = states.findIndex(
    (facelets, index) => moments[index] === ALL_PAIRS && solvedAt(facelets, layout.top),
  );
  return {
    cross,
    ends: [crossEnd, ...pairEnds, orientedEnd, states.length - 1],
    slots: completed.map(({ slot }) => slot),
  };
}

/** When the cross and the pairs were done, all together: what the cross's face is chosen by. */
const sumOfLayers = ({ ends }: Reading) =>
  ends.slice(0, 5).reduce((sum, moment) => sum + moment, 0);

/** Whether what was built was a cross and then, in their turn, its pairs and the last layer. */
function isInOrder({ ends }: Reading, count: number): boolean {
  const pairEnds = ends.slice(1, 5);
  const atOnce = (moment: number) => pairEnds.filter((end) => end === moment).length;
  const skipped = ends.filter((end, index) =>
    STEP_IDS[index] === 'pll'
      ? count - ends[index - 1]! <= MOST_LAST_TURNS
      : end === ends[index - 1],
  );
  return pairEnds.every((end) => atOnce(end) <= MOST_AT_ONCE) && skipped.length <= MOST_SKIPPED;
}

/**
 * Pairs that end together were one step of work: the first of them whose pieces
 * could be recognized when it began gives it its name.
 */
function pairCase(reading: Reading, states: readonly Facelets[], from: number, to: number) {
  const { cross, ends, slots } = reading;
  return slots
    .filter((_, index) => ends[index + 1] === to)
    .reduce<string | null>(
      (found, slot) => found ?? recognizePair(states[from]!, cross, slot),
      null,
    );
}

/** The situation a step began with: null for one that was skipped, as there was none. */
function caseOf(
  id: StepId,
  reading: Reading,
  states: readonly Facelets[],
  from: number,
  to: number,
): string | null {
  if (id === 'cross') return null;
  if (id === 'oll') return recognizeOll(states[from]!, reading.cross);
  if (id === 'pll') return recognizePll(states[from]!, reading.cross);
  return pairCase(reading, states, from, to);
}

/**
 * Turns as a person counts them: quarters of the same face that come one after
 * the other are one turn, or none when they undo each other (`merged` does the
 * same), and so are those with only turns of the opposite face in between, as
 * the order of these makes no difference: R L R is R2 L. A slice is two turns.
 */
export function countTurns(moves: readonly Move[]): number {
  type Layers = { face: Face; quarters: number; opposite: number };
  const runs: Layers[] = [];
  for (const move of moves) {
    const face = faceOf(move);
    const last = runs[runs.length - 1];
    if (last === undefined || (last.face !== face && OPPOSITE[last.face] !== face)) {
      runs.push({ face, quarters: quartersOf(move), opposite: 0 });
      continue;
    }
    if (last.face === face) last.quarters += quartersOf(move);
    else last.opposite += quartersOf(move);
    const nothing = moveOf(face, last.quarters) === null && moveOf(face, last.opposite) === null;
    if (nothing) runs.pop();
  }
  return runs.reduce(
    (count, { face, quarters, opposite }) =>
      count + (moveOf(face, quarters) ? 1 : 0) + (moveOf(face, opposite) ? 1 : 0),
    0,
  );
}

/**
 * When each turn was made, in whole milliseconds and never going back. With the
 * solve's own duration given, nothing is stretched: turns that come after it are
 * brought back to it, and the last one ends on it, so the difference is in the
 * last turn. The first one starts the time.
 */
function cleanTimes(moves: readonly TimedMove[], durationMs: number | undefined): number[] {
  const given = durationMs !== undefined && durationMs >= 0 && Number.isFinite(durationMs);
  const limit = given ? Math.round(durationMs) : Infinity;
  let latest = 0;
  return moves.map(({ at }, index) => {
    const time = given && index === moves.length - 1 ? limit : Math.min(Math.round(at), limit);
    latest = Math.max(latest, time);
    return latest;
  });
}

/**
 * The steps of a solve made with a smart cube, read by the rules above.
 *
 * Recognition goes from the last turn of the step before to this one's first,
 * and execution from its first turn to its last. What comes first has no
 * recognition: its time starts at 0. So recognition and execution add up to
 * `duration`, to the millisecond: `durationMs` when it is given (see `cleanTimes`)
 * and the time of the last turn otherwise.
 */
export function analyze(
  scrambled: Facelets,
  moves: readonly TimedMove[],
  durationMs?: number,
): Analysis {
  const times = cleanTimes(moves, durationMs);
  const turns = moves.map(({ move }) => move);
  const analysis: Analysis = {
    version: ANALYSIS_VERSION,
    cross: null,
    steps: [],
    turns: countTurns(turns),
    duration: times[times.length - 1] ?? 0,
  };

  const states = [scrambled];
  for (const move of turns) states.push(turned(states[states.length - 1]!, move));
  if (states[states.length - 1] !== SOLVED) return analysis;

  const reading = FACES.map((face) => readingOf(states, face)).reduce((best, next) =>
    sumOfLayers(next) < sumOfLayers(best) ? next : best,
  );
  if (!isInOrder(reading, moves.length)) return analysis;

  let from = 0;
  const steps = STEP_IDS.map((id, index): Step => {
    const start = from;
    const to = reading.ends[index]!;
    from = to;
    const before = start === 0 ? 0 : times[start - 1]!;
    const first = start === 0 || start === to ? before : times[start]!;
    const last = start === to ? before : times[to - 1]!;
    return {
      id,
      recognition: first - before,
      execution: last - first,
      from: start,
      to,
      turns: countTurns(turns.slice(start, to)),
      case: caseOf(id, reading, states, start, to),
    };
  });
  return { ...analysis, cross: reading.cross, steps };
}
