/**
 * The shortest crosses, counting a half turn as one turn. A cross is four edges of
 * a face in their places: 190 080 cases, at most eight turns away.
 */

import { FACES, faceOf, merged, moveOf, quartersOf } from '../state';
import type { Face, Facelets, Move } from '../state';
import { cubiesOf, EDGE_FACES, TURNS, type Cubies } from './cubies';
import { inverseRotation, rotatedMoves, TO_BOTTOM, type Rotation } from './rotation';
import { now } from './search';

/**
 * The table goes this far. One with all eight takes 14 times longer to make without a
 * JIT (172 ms against 12, measured), and what is farther is told with a step or two of
 * search: what isn't in the table and has a neighbor in it is at 6; with a neighbor's
 * neighbor, 7; or else 8. It takes 330 KB, and the turns 20 more.
 */
export const KNOWN_LENGTH = 5;
/** How many of the 190 080 cases are within `KNOWN_LENGTH` turns. */
const KNOWN_CASES = 57_758;

/** Edge stickers are numbered by place: twice the edge, plus which of its two faces. */
const STICKERS = 24;
const PAIRS = STICKERS * STICKERS;
const TURN_COUNT = 18;

/**
 * Where two stickers at once go with each turn, [pair][turn], flat. A case is where the
 * four stickers of the cross are, as two pairs: the cross down, its edges R F, then L B.
 */
let pairAfter = new Uint16Array(0);
/** Turns left plus one for each case, by its number; 0 if it isn't known. */
let turnsLeft = new Uint8Array(0);
let queue = new Uint32Array(0);
let queued = 0;
let taken = 0;
let ready = false;

const stickerOf = (first: Face, second: Face) => {
  const edge = EDGE_FACES.findIndex((faces) => faces.includes(first) && faces.includes(second));
  return (edge << 1) | (EDGE_FACES[edge]![0] === first ? 0 : 1);
};
const CROSS_SIDES = ['R', 'F', 'L', 'B'] as const;
const SOLVED_STICKERS = CROSS_SIDES.map((side) => stickerOf('D', side));

const caseOf = (stickers: readonly number[]) =>
  ((stickers[0]! * STICKERS + stickers[1]!) * STICKERS + stickers[2]!) * STICKERS + stickers[3]!;
const SOLVED_CASE = caseOf(SOLVED_STICKERS);

/** The four stickers of a face's cross, and where each sticker goes when it is put down. */
type View = { stickers: number[]; down: number[]; rotation: Rotation; back: Rotation };
function viewOf(face: Face): View {
  const rotation = TO_BOTTOM[face];
  const back = inverseRotation(rotation);
  const stickers = CROSS_SIDES.map((side) => stickerOf(face, back[side]));
  const down = EDGE_FACES.flatMap(([first, second]) => [
    stickerOf(rotation[first], rotation[second]),
    stickerOf(rotation[second], rotation[first]),
  ]);
  return { stickers, down, rotation, back };
}
const VIEWS = Object.fromEntries(FACES.map((face) => [face, viewOf(face)])) as Record<Face, View>;

/** Where the edges are, by edge: twice the place plus 1 if it is flipped. */
export function edgePlaces({ edges }: Cubies): Uint8Array {
  const places = new Uint8Array(12);
  for (let place = 0; place < 12; place++)
    places[edges[place]! >> 1] = (place << 1) | (edges[place]! & 1);
  return places;
}

/** The number of the case of a face's cross. */
export function crossCase(places: Uint8Array, cross: Face): number {
  const { stickers, down } = VIEWS[cross];
  let number = 0;
  for (let index = 0; index < 4; index++) {
    const sticker = stickers[index]!;
    number = number * STICKERS + down[places[sticker >> 1]! ^ (sticker & 1)]!;
  }
  return number;
}

function start(): void {
  const stickerAfter = TURNS.map(({ edges }) => {
    const after = new Uint8Array(STICKERS);
    edges.forEach((edge, place) => {
      after[edge & ~1] = (place << 1) | (edge & 1);
      after[edge | 1] = (place << 1) | ((edge & 1) ^ 1);
    });
    return after;
  });
  pairAfter = new Uint16Array(PAIRS * TURN_COUNT);
  for (let pair = 0; pair < PAIRS; pair++)
    for (let turn = 0; turn < TURN_COUNT; turn++) {
      const after = stickerAfter[turn]!;
      pairAfter[pair * TURN_COUNT + turn] =
        after[Math.floor(pair / STICKERS)]! * STICKERS + after[pair % STICKERS]!;
    }
  turnsLeft = new Uint8Array(PAIRS * PAIRS);
  queue = new Uint32Array(KNOWN_CASES);
  turnsLeft[SOLVED_CASE] = 1;
  queue[0] = SOLVED_CASE;
  queued = 1;
}

/** Makes the table a slice at a time; true when it's done. Whatever needs it finishes it. */
export function prepareCross(budgetMs: number): boolean {
  if (ready) return true;
  const deadline = now() + budgetMs;
  if (queued === 0) start();
  while (taken < queued) {
    const number = queue[taken++]!;
    const next = turnsLeft[number]! + 1;
    if (next > KNOWN_LENGTH + 1) break;
    const first = ((number / PAIRS) | 0) * TURN_COUNT;
    const second = (number % PAIRS) * TURN_COUNT;
    for (let turn = 0; turn < TURN_COUNT; turn++) {
      const neighbor = pairAfter[first + turn]! * PAIRS + pairAfter[second + turn]!;
      if (turnsLeft[neighbor] !== 0) continue;
      turnsLeft[neighbor] = next;
      queue[queued++] = neighbor;
    }
    if ((taken & 15) === 0 && now() >= deadline) return false;
  }
  ready = true;
  queue = new Uint32Array(0);
  return true;
}

/** Whether a case can be solved in `left` turns. The table must be ready. */
export function isWithin(number: number, left: number): boolean {
  const known = turnsLeft[number]!;
  if (known !== 0) return known - 1 <= left;
  if (left <= KNOWN_LENGTH) return false;
  const first = ((number / PAIRS) | 0) * TURN_COUNT;
  const second = (number % PAIRS) * TURN_COUNT;
  for (let turn = 0; turn < TURN_COUNT; turn++)
    if (isWithin(pairAfter[first + turn]! * PAIRS + pairAfter[second + turn]!, left - 1))
      return true;
  return false;
}

/** Turns the case takes: 0 to 8. */
export function lengthOfCase(number: number): number {
  prepareCross(Infinity);
  const known = turnsLeft[number]!;
  if (known !== 0) return known - 1;
  return isWithin(number, 6) ? 6 : isWithin(number, 7) ? 7 : 8;
}

function caseIn(facelets: Facelets, cross: Face): number {
  const cubies = cubiesOf(facelets);
  if (!cubies) throw new Error('There is no such cube');
  return crossCase(edgePlaces(cubies), cross);
}

/** How many turns the shortest cross takes. */
export function crossLength(facelets: Facelets, cross: Face): number {
  return lengthOfCase(caseIn(facelets, cross));
}

/**
 * Every shortest cross, or the first `limit` of them. Turns of opposite faces, which can
 * be made in either order, come in one.
 */
export function allShortestCrosses(facelets: Facelets, cross: Face, limit: number): Move[][] {
  const { back } = VIEWS[cross];
  const number = caseIn(facelets, cross);
  const found: Move[][] = [];
  const path: Move[] = [];
  const walk = (current: number, left: number, previousFace: number) => {
    if (left === 0) {
      found.push(rotatedMoves(path, back));
      return;
    }
    const first = Math.floor(current / PAIRS) * TURN_COUNT;
    const second = (current % PAIRS) * TURN_COUNT;
    for (let turn = 0; turn < TURN_COUNT && found.length < limit; turn++) {
      const face = Math.floor(turn / 3);
      if (face === previousFace || face === previousFace - 3) continue;
      const next = pairAfter[first + turn]! * PAIRS + pairAfter[second + turn]!;
      if (!isWithin(next, left - 1)) continue;
      path.push(moveOf(FACES[face]!, (turn % 3) + 1)!);
      walk(next, left - 1, face);
      path.pop();
    }
  };
  walk(number, lengthOfCase(number), -1);
  return found;
}

/** A shortest cross: at most eight turns. */
export function shortestCross(facelets: Facelets, cross: Face): Move[] {
  return allShortestCrosses(facelets, cross, 1)[0]!;
}

/**
 * How many turns a solution takes until its cross is done (a half turn made as two
 * quarters counts once); null if it never is.
 */
export function turnsToCross(
  facelets: Facelets,
  moves: readonly Move[],
  cross: Face,
): number | null {
  prepareCross(Infinity);
  const { rotation } = VIEWS[cross];
  let number = caseIn(facelets, cross);
  for (let made = 0; ; made++) {
    if (number === SOLVED_CASE) return merged(moves.slice(0, made)).length;
    const move = moves[made];
    if (move === undefined) return null;
    const turn = FACES.indexOf(rotation[faceOf(move)]) * 3 + quartersOf(move) - 1;
    const first = pairAfter[Math.floor(number / PAIRS) * TURN_COUNT + turn]!;
    number = first * PAIRS + pairAfter[(number % PAIRS) * TURN_COUNT + turn]!;
  }
}
