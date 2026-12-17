import { caseFacelets, caseNamed, recognizePair, seenFrom, SLOTS, type Slot } from '../cube/cases';
import { toHands } from '../cube/moves';
import { AROUND, rotatedMoves } from '../cube/solver/rotation';
import { applied, faceOf, merged, SOLVED, turned, type Facelets, type Move } from '../cube/state';
import type { SolveMoves } from '../cube/types';

const TOP = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const RING = [18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38];

/** What a case of the last layer looks like, whatever the colors of its sides are. */
function lookOf(facelets: Facelets, kind: 'oll' | 'pll'): string {
  if (kind === 'oll') {
    return [...TOP, ...RING].map((index) => (facelets[index] === 'U' ? '1' : '0')).join('');
  }
  // Sides are named by the order they come in, so the one in front is always the first.
  const names = new Map<string, number>();
  return RING.map((index) => {
    const color = facelets[index]!;
    if (!names.has(color)) names.set(color, names.size);
    return names.get(color);
  }).join('');
}

const isTop = (move: Move | undefined) => move !== undefined && faceOf(move) === 'U';

function withoutTopTurns(moves: readonly Move[]): Move[] {
  let from = 0;
  let to = moves.length;
  while (from < to && isTop(moves[from])) from++;
  while (to > from && isTop(moves[to - 1])) to--;
  return moves.slice(from, to);
}

/**
 * The turns someone made on each time they met a case in a solve, as they are made
 * with the cross down and the case as it is drawn: a pair's slot at the front right,
 * the last layer as in its diagram. Of the last layer, the turns that only bring it
 * round, before and after, are left out. How the hands hold the cube isn't known,
 * so one that begins with it held another way is told as if it were held like this.
 */
export function algorithmsOf(
  { moves, analysis }: SolveMoves,
  scramble: readonly Move[],
  name: string,
): Move[][] {
  const item = caseNamed(name);
  const { cross, steps } = analysis;
  if (item === null || cross === null) return [];
  const turns = moves.map(({ move }) => move);
  return steps
    .filter((step) => step.case === name)
    .flatMap(({ from, to }) => {
      const start = applied(applied(SOLVED, scramble), turns.slice(0, from));
      const made = merged(toHands(turns.slice(from, to), cross));
      const around = (slot: Slot) => rotatedMoves(made, AROUND[SLOTS.indexOf(slot)]!);
      if (item.kind === 'f2l') {
        const end = applied(start, turns.slice(from, to));
        const slot = SLOTS.find(
          (each) =>
            recognizePair(start, cross, each) === name && recognizePair(end, cross, each) === null,
        );
        return slot ? [around(slot)] : [];
      }
      const { kind } = item;
      const look = lookOf(caseFacelets(item), kind);
      const slot = SLOTS.find((each) => {
        const seen = around(each)
          .slice(
            0,
            around(each).findIndex((move) => !isTop(move)),
          )
          .reduce(turned, seenFrom(start, cross, each));
        return lookOf(seen, kind) === look;
      });
      const algorithm = withoutTopTurns(around(slot ?? 'FR'));
      return algorithm.length > 0 ? [algorithm] : [];
    });
}

/** The one made most times, the newest of two alike; `algorithms` come newest first. */
export function usualAlgorithm(algorithms: readonly (readonly Move[])[]): readonly Move[] | null {
  const counts = new Map<string, number>();
  for (const moves of algorithms) {
    const text = moves.join(' ');
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return algorithms.reduce<readonly Move[] | null>((best, moves) => {
    if (best === null) return moves;
    return counts.get(moves.join(' '))! > counts.get(best.join(' '))! ? moves : best;
  }, null);
}
