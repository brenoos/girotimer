import { applied, FACES, inverted, moveOf, parseMoves, SOLVED, turned } from './state';
import type { Facelets, Move } from './state';

/** The turn that solves it; null when it's solved or farther than one. */
export function lastTurnOf(facelets: Facelets): Move | null {
  if (facelets === SOLVED) return null;
  for (const face of FACES) {
    for (const quarters of [1, 2, 3]) {
      const move = moveOf(face, quarters)!;
      if (turned(facelets, move) === SOLVED) return move;
    }
  }
  return null;
}

/**
 * The cube these turns began on, for a solve that ended solved or a turn away
 * (+2). Its turns say where it began, whatever became of the scramble's text;
 * only with a turn missing is the text needed.
 */
export function scrambledBefore(turns: readonly Move[], scramble: string): Facelets {
  const setup = parseMoves(scramble);
  if (setup) {
    const start = applied(SOLVED, setup);
    if (lastTurnOf(applied(start, turns)) !== null) return start;
  }
  return applied(SOLVED, inverted(turns));
}
