import { faceOf, inverseOf, moveOf, OPPOSITE, quartersOf, type Move } from './state';

export type ScrambleProgress = {
  /** How many moves of the scramble are done. */
  index: number;
  /** The next move is a half turn and one quarter of it is done. */
  half: boolean;
  /** The move that undoes the last wrong turn; null while all is well. */
  undo: Move | null;
  /** How many wrong turns there are to undo. */
  wrong: number;
  done: boolean;
};

/** `part` of `whole` is done and one more turn of its face is made: what is done now. */
function advanced(whole: Move, part: Move | null, move: Move) {
  const total = ((part === null ? 0 : quartersOf(part)) + quartersOf(move)) % 4;
  const complete = total === quartersOf(whole);
  // Only a half turn can be under way; a quarter turn is right or wrong.
  const underWay = !complete && quartersOf(whole) === 2 && total !== 0;
  return {
    complete,
    part: underWay ? moveOf(faceOf(move), total) : null,
    fits: complete || underWay || (part !== null && total === 0),
  };
}

/**
 * Where someone is in a scramble, given every turn made so far, as a smart
 * cube reports them. A half turn may come as two quarters, either way round,
 * and turns of opposite faces that come together may come in either order.
 */
export function followScramble(scramble: readonly Move[], made: readonly Move[]): ScrambleProgress {
  let index = 0;
  /** What is done of the next move, when it is a half turn. */
  let half: Move | null = null;
  /** What is done of the one after it, when the two are opposite faces. */
  let early: Move | null = null;
  const wrong: Move[] = [];

  for (const move of made) {
    const last = wrong[wrong.length - 1];
    if (last !== undefined) {
      if (faceOf(last) !== faceOf(move)) {
        wrong.push(move);
        continue;
      }
      wrong.pop();
      const rest = moveOf(faceOf(move), quartersOf(last) + quartersOf(move));
      if (rest) wrong.push(rest);
      continue;
    }

    const expected = scramble[index];
    const after = scramble[index + 1];
    if (expected !== undefined && faceOf(expected) === faceOf(move)) {
      const step = advanced(expected, half, move);
      if (!step.fits) {
        wrong.push(move);
        continue;
      }
      half = step.part;
      if (!step.complete) continue;
      index += 1;
      if (early === null) continue;
      // The one after it was already done, or half of it.
      if (after !== undefined && quartersOf(early) === quartersOf(after)) index += 1;
      else half = early;
      early = null;
      continue;
    }

    if (
      expected !== undefined &&
      after !== undefined &&
      faceOf(after) === faceOf(move) &&
      OPPOSITE[faceOf(after)] === faceOf(expected)
    ) {
      const step = advanced(after, early, move);
      // Done already, another turn of it is a mistake.
      const over = early !== null && quartersOf(early) === quartersOf(after);
      if (step.fits && !over) {
        early = step.complete ? after : step.part;
        continue;
      }
    }
    wrong.push(move);
  }

  const last = wrong[wrong.length - 1];
  return {
    index,
    half: half !== null,
    undo: last === undefined ? null : inverseOf(last),
    wrong: wrong.length,
    done: index >= scramble.length && wrong.length === 0,
  };
}
