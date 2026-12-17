/**
 * Scrambles to train one step of a solve. Each is a cube chosen at random among the
 * ones that fit, and the solver's way of getting there: it never says which algorithm
 * comes next. Algorithms are written with the cross down and, for a pair, its slot at
 * the front right; the scramble is made, as always, with white up and green in front.
 * Whoever trains turns the cube over (`TO_BOTTOM`) before solving.
 */

import {
  applied,
  FACES,
  faceOf,
  inverted,
  merged,
  moveOf,
  OPPOSITE,
  SOLVED,
  turned,
  type Face,
  type Facelets,
  type Move,
} from '../state';
import { crossCase, isWithin, prepareCross } from './cross';
import {
  cubiesOf,
  EDGE_FACES,
  faceletsOf,
  randomBelow,
  scatter,
  solvedCubies,
  type Cubies,
  type Random,
} from './cubies';
import {
  AROUND,
  EVERY_ROTATION,
  inverseRotation,
  rotatedFacelets,
  rotatedMoves,
  rotatedThen,
  TO_BOTTOM,
  UNTURNED,
} from './rotation';
import { now, type Search } from './search';
import type { Solver } from './solver';

export type Scramble = { scramble: Move[]; facelets: Facelets };
export type CrossLength = 'any' | 'upTo5' | 6 | 'from7';

/** What to train. `cross` is the face it is made on: U for who starts with white. */
export type Training =
  | { step: 'cross'; cross: Face | 'any'; length: CrossLength }
  | { step: 'pair'; cross: Face; algorithm: readonly Move[] }
  | { step: 'f2l'; cross: Face }
  | { step: 'orientation'; cross: Face; algorithm: readonly Move[] }
  | { step: 'permutation'; cross: Face; algorithm: readonly Move[] };

/** A scramble being looked for, a slice at a time. */
export type ScrambleSearch = {
  /** Goes on for about this long. True when the scramble is ready. */
  step: (budgetMs: number) => boolean;
  scramble: () => Scramble | null;
};

export const FEWEST_TURNS = 14;
export const MOST_TURNS = 22;

// Where things are, with the cross down.

const UPPER_CORNERS = [0, 1, 2, 3];
const UPPER_EDGES = [0, 1, 2, 3];
const LOWER_CORNERS = [4, 5, 6, 7];
const MIDDLE_EDGES = [8, 9, 10, 11];
const CROSS_EDGES = [4, 5, 6, 7];
const EVERY_CORNER = [...UPPER_CORNERS, ...LOWER_CORNERS];
const FRONT_RIGHT_CORNER = 4;
const FRONT_RIGHT_EDGE = 8;

/** Whether the pieces in some places are the ones of a solved cube. */
const cornersSolved = ({ corners }: Cubies, places: readonly number[]) =>
  places.every((place) => corners[place] === place);
const edgesSolved = ({ edges }: Cubies, places: readonly number[]) =>
  places.every((place) => edges[place] === place << 1);

/** The slot's corner and edge: DFR with FR, DLF with FL, DBL with BL, DRB with BR. */
const hasPair = (cubies: Cubies) =>
  LOWER_CORNERS.some(
    (corner) => cornersSolved(cubies, [corner]) && edgesSolved(cubies, [corner + 4]),
  );

/** The cube an algorithm solves: what its inverse makes of a solved one. */
function caseOf(algorithm: readonly Move[]): Cubies {
  return cubiesOf(applied(SOLVED, inverted(algorithm)))!;
}

/** The upper layer turned any way, as it may come. */
const turnedAnyway = (facelets: Facelets, random: Random) => {
  const turn = moveOf('U', randomBelow(random, 4));
  return turn ? turned(facelets, turn) : facelets;
};

/** For the programmer: an algorithm that breaks what its step keeps is in the wrong table. */
function check(fits: boolean): void {
  if (!fits) throw new Error('The algorithm does not keep what its step has solved');
}

// Each step's cubes, with the cross down.

function withoutPairs(random: Random): Facelets | null {
  const cubies = solvedCubies();
  scatter(cubies, random, EVERY_CORNER, [...UPPER_EDGES, ...MIDDLE_EDGES]);
  return hasPair(cubies) ? null : faceletsOf(cubies);
}

/** The pair's corner and edge where the algorithm wants them; everything else above, any way. */
function beforePair(algorithm: readonly Move[], random: Random): Facelets {
  const cubies = caseOf(algorithm);
  const { corners, edges } = cubies;
  check(
    edgesSolved(cubies, [...CROSS_EDGES, 9, 10, 11]) &&
      cornersSolved(cubies, [5, 6, 7]) &&
      !(cornersSolved(cubies, [FRONT_RIGHT_CORNER]) && edgesSolved(cubies, [FRONT_RIGHT_EDGE])),
  );
  const otherCorners = [...UPPER_CORNERS, FRONT_RIGHT_CORNER].filter(
    (place) => (corners[place]! & 7) !== FRONT_RIGHT_CORNER,
  );
  const otherEdges = [...UPPER_EDGES, FRONT_RIGHT_EDGE].filter(
    (place) => edges[place]! >> 1 !== FRONT_RIGHT_EDGE,
  );
  scatter(cubies, random, otherCorners, otherEdges);
  return turnedAnyway(faceletsOf(cubies), random);
}

const keepsPairs = (cubies: Cubies) =>
  edgesSolved(cubies, [...CROSS_EDGES, ...MIDDLE_EDGES]) && cornersSolved(cubies, LOWER_CORNERS);

/** The pieces above turned as the algorithm wants them, in any order. */
function beforeOrientation(algorithm: readonly Move[], random: Random): Facelets {
  const cubies = caseOf(algorithm);
  check(keepsPairs(cubies));
  const ordered = solvedCubies();
  scatter(ordered, random, UPPER_CORNERS, UPPER_EDGES);
  for (const place of UPPER_CORNERS)
    cubies.corners[place] = (ordered.corners[place]! & 7) | (cubies.corners[place]! & ~7);
  for (const place of UPPER_EDGES)
    cubies.edges[place] = (ordered.edges[place]! & ~1) | (cubies.edges[place]! & 1);
  return turnedAnyway(faceletsOf(cubies), random);
}

/** The case as it may come, and with the upper layer left any way after it. */
function beforePermutation(algorithm: readonly Move[], random: Random): Facelets {
  const cubies = caseOf(algorithm);
  check(
    keepsPairs(cubies) &&
      UPPER_CORNERS.every((place) => cubies.corners[place]! < 8) &&
      UPPER_EDGES.every((place) => (cubies.edges[place]! & 1) === 0),
  );
  return turnedAnyway(applied(turnedAnyway(SOLVED, random), inverted(algorithm)), random);
}

// The cross, with white up and green in front.

/** The fewest and the most turns its shortest way may take. */
const LENGTHS: Record<CrossLength, readonly [fewest: number, most: number]> = {
  any: [0, 8],
  upTo5: [0, 5],
  6: [6, 6],
  from7: [7, 8],
};

const FACES_OF_ANY: readonly Face[] = ['U', 'D', 'R', 'L', 'F', 'B'];
const edgesOf = (face: Face) =>
  EDGE_FACES.flatMap((faces, edge) => (faces.includes(face) ? [edge] : []));

/**
 * Tries at a cube with a cross of this length; null when one isn't. Only the edges count,
 * and the cross's own four are placed first, so that most tries that fail fail early. Odds
 * of a try, for one face: 30.4% up to 5 turns, 51.2% with 6, 18.4% from 7 on (8 alone is 1
 * in 1864). For the best of the six faces, about 84.7%, 15.2% and 1 in 3700 (200 000 cubes
 * counted), but a try that fails there takes a few microseconds.
 */
function crossTries(
  cross: Face | 'any',
  length: CrossLength,
  random: Random,
): () => Facelets | null {
  const [fewest, most] = LENGTHS[length];
  const faces = cross === 'any' ? FACES_OF_ANY : [cross];
  const ownFace = faces[0]!;
  const edges = [...edgesOf(ownFace), ...edgesOf(OPPOSITE[ownFace]), ...MIDDLE_EDGES];
  // The middle edges of another axis repeat some: each edge once, the rest at the end.
  const order = [...new Set([...edges, ...EDGE_FACES.keys()])];
  /** The faces whose four edges are all placed once there are this many. */
  const toldAfter: Record<number, readonly Face[]> = {
    4: faces.slice(0, 1),
    8: faces.slice(1, 2),
    12: faces.slice(2),
  };
  const places = new Uint8Array(12);
  const free = Array.from({ length: 12 }, (_, place) => place);

  return () => {
    let flips = 0;
    let shortEnough = false;
    for (let index = 0; index < 12; index++) {
      // Swapping the place taken with the first free one keeps `free` the twelve places.
      const chosen = index + randomBelow(random, 12 - index);
      const place = free[chosen]!;
      free[chosen] = free[index]!;
      free[index] = place;
      // The last edge's flip is the one that makes them even.
      const flip: number = index === 11 ? flips : randomBelow(random, 2);
      flips ^= flip;
      places[order[index]!] = (place << 1) | flip;
      for (const face of toldAfter[index + 1] ?? []) {
        const number = crossCase(places, face);
        if (isWithin(number, fewest - 1)) return null;
        shortEnough ||= isWithin(number, most);
      }
    }
    if (!shortEnough) return null;
    const cubies = solvedCubies();
    places.forEach((place, edge) => {
      cubies.edges[place >> 1] = (edge << 1) | (place & 1);
    });
    scatter(cubies, random, EVERY_CORNER, []);
    return faceletsOf(cubies);
  };
}

// The scramble.

/**
 * Turns in one order when they can be in two: R before L, U before D, F before B. So two
 * ways of writing the same turns look the same.
 */
function ordered(moves: readonly Move[]): Move[] {
  const result = [...moves];
  for (let index = 1; index < result.length; index++) {
    const before = result[index - 1]!;
    const current = result[index]!;
    if (faceOf(before) !== OPPOSITE[faceOf(current)]) continue;
    if (FACES.indexOf(faceOf(before)) < FACES.indexOf(faceOf(current))) continue;
    result[index - 1] = current;
    result[index] = before;
  }
  return result;
}

/** Whether the turns appear in the scramble, one right after the other. */
export function containsRun(scramble: readonly Move[], run: readonly Move[]): boolean {
  const contains = (moves: readonly Move[], part: readonly Move[]) =>
    ` ${moves.join(' ')} `.includes(` ${part.join(' ')} `);
  return contains(scramble, run) || contains(ordered(scramble), ordered(run));
}

/** An algorithm this short turns up by chance, and gives nothing away. */
const SHORTEST_RUN = 3;

/** The algorithm and its inverse, made with the cube held in any way. */
export function runsToAvoid(algorithm: readonly Move[]): Move[][] {
  const joined = merged(algorithm);
  if (joined.length < SHORTEST_RUN) return [];
  return EVERY_ROTATION.flatMap((rotation) => {
    const made = rotatedMoves(joined, rotation);
    return [made, inverted(made)];
  });
}

/** Whether two turns of a face come together, or with only the opposite face between them. */
function repeats(moves: readonly Move[]): boolean {
  return moves.some((move, index) => {
    const before = index > 0 ? faceOf(moves[index - 1]!) : null;
    if (before === faceOf(move)) return true;
    return (
      before === OPPOSITE[faceOf(move)] && index > 1 && faceOf(moves[index - 2]!) === faceOf(move)
    );
  });
}

/** Whether a solution may be shown, backwards, as a scramble. */
function isGood(solution: readonly Move[], avoided: readonly (readonly Move[])[]): boolean {
  return (
    !repeats(solution) &&
    solution.length >= FEWEST_TURNS &&
    solution.length <= MOST_TURNS &&
    !avoided.some((run) => containsRun(inverted(solution), run))
  );
}

/** Random turns, each of another axis than the one before. */
function randomMoves(random: Random, count: number, axis: Face): Move[] {
  const moves: Move[] = [];
  let last = axis;
  while (moves.length < count) {
    const faces = FACES.filter((face) => face !== last && face !== OPPOSITE[last]);
    last = faces[randomBelow(random, 4)]!;
    moves.push(moveOf(last, 1 + randomBelow(random, 3))!);
  }
  return moves;
}

/** When this many cubes don't lead to a way, other turns before it will. */
const PATIENCE = 20_000;
/** Turns made before the solver's, for a cube with the last layer or a pair left. */
const TURNS_BEFORE = { pair: 1, orientation: 2, permutation: 2 };

/**
 * Looks for a scramble of a cube that `draw` gives (null: not this time). Of a cube near
 * solved the solver would give ways that look like the algorithm, and always the same. So
 * it's asked for one from some random turns away, which are made first (not on the axis of
 * the cross, which would leave the same case), and holding the cube in a random way.
 */
function scrambleSearch(
  solver: Solver,
  random: Random,
  draw: () => Facelets | null,
  avoided: readonly (readonly Move[])[],
  turnsBefore: number,
  cross: Face,
): ScrambleSearch {
  let facelets: Facelets | null = null;
  let before: Move[] = [];
  let held = UNTURNED;
  let search: Search | null = null;
  let found: Scramble | null = null;

  const solutionOf = (rest: readonly Move[]) => [
    ...before,
    ...rotatedMoves(rest, inverseRotation(held)),
  ];

  function start(cube: Facelets): Search {
    before = randomMoves(random, turnsBefore, cross);
    held = EVERY_ROTATION[randomBelow(random, EVERY_ROTATION.length)]!;
    const from = rotatedFacelets(applied(cube, before), held);
    const accepts = (rest: readonly Move[]) => isGood(solutionOf(rest), avoided);
    // Of a cube that is far from solved, nearly any way will do.
    if (turnsBefore === 0) return solver.search(from, { accepts })!;
    return solver.search(from, { longest: MOST_TURNS - turnsBefore, patience: PATIENCE, accepts })!;
  }

  return {
    step(budgetMs) {
      if (found) return true;
      const deadline = now() + budgetMs;
      if (!solver.prepare(budgetMs) || !prepareCross(deadline - now())) return false;
      do {
        facelets ??= draw();
        if (!facelets) continue;
        search ??= start(facelets);
        if (!search.step(deadline - now())) return false;
        const rest = search.solution();
        search = null;
        if (rest) found = { scramble: inverted(solutionOf(rest)), facelets };
      } while (!found && now() < deadline);
      return found !== null;
    },
    scramble: () => found,
  };
}

/**
 * Gives cubes to train a step, each as likely as any other that fits; now and then null
 * instead, for one that didn't fit. The tables of `prepareCross` must be ready.
 */
export function cubesOf(training: Training, random: Random): () => Facelets | null {
  if (training.step === 'cross') return crossTries(training.cross, training.length, random);
  const back = inverseRotation(TO_BOTTOM[training.cross]);
  if (training.step === 'f2l')
    return () => {
      const facelets = withoutPairs(random);
      return facelets && rotatedFacelets(facelets, back);
    };
  const { algorithm } = training;
  const draw = { pair: beforePair, orientation: beforeOrientation, permutation: beforePermutation }[
    training.step
  ];
  return () => {
    // From any of the four sides: the slot, or the case, may be at any of them.
    const side = AROUND[randomBelow(random, 4)]!;
    return rotatedFacelets(draw(algorithm, random), rotatedThen(side, back));
  };
}

/** Looks for a scramble to train a step, a slice at a time. */
export function startTraining(solver: Solver, random: Random, training: Training): ScrambleSearch {
  const draw = cubesOf(training, random);
  if (training.step === 'cross' || training.step === 'f2l')
    return scrambleSearch(solver, random, draw, [], 0, 'U');
  return scrambleSearch(
    solver,
    random,
    draw,
    runsToAvoid(training.algorithm),
    TURNS_BEFORE[training.step],
    training.cross,
  );
}

function finished(search: ScrambleSearch): Scramble {
  search.step(Infinity);
  return search.scramble()!;
}

/** A cube whose shortest cross takes this long, on one face or on the best of the six. */
export function crossScramble(
  solver: Solver,
  random: Random,
  { cross, length }: { cross: Face | 'any'; length: CrossLength },
): Scramble {
  return finished(startTraining(solver, random, { step: 'cross', cross, length }));
}

/** The cross and three pairs solved, and the fourth as the algorithm solves it, in any slot. */
export function pairScramble(
  solver: Solver,
  random: Random,
  algorithm: readonly Move[],
  cross: Face = 'U',
): Scramble {
  return finished(startTraining(solver, random, { step: 'pair', algorithm, cross }));
}

/** The cross solved and no pair. */
export function f2lScramble(solver: Solver, random: Random, cross: Face = 'U'): Scramble {
  return finished(startTraining(solver, random, { step: 'f2l', cross }));
}

/** The first two layers solved, and the last one as the algorithm orients it. */
export function orientationScramble(
  solver: Solver,
  random: Random,
  algorithm: readonly Move[],
  cross: Face = 'U',
): Scramble {
  return finished(startTraining(solver, random, { step: 'orientation', algorithm, cross }));
}

/** Everything solved but the last layer's order, which the algorithm solves. */
export function permutationScramble(
  solver: Solver,
  random: Random,
  algorithm: readonly Move[],
  cross: Face = 'U',
): Scramble {
  return finished(startTraining(solver, random, { step: 'permutation', algorithm, cross }));
}
