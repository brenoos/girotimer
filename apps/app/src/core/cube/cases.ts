import {
  applied,
  inverted,
  NORMALS,
  parseMoves,
  PIECES,
  PLACES,
  SOLVED,
  turned,
  type Face,
  type Facelets,
  type Move,
  type Vector,
} from './state';

export type CaseKind = 'f2l' | 'oll' | 'pll';

/**
 * A situation with a name, and one algorithm that solves it, written with the
 * cross at the bottom, the last layer on top and, for a pair, its slot in front
 * on the right. Only turns of single faces, as a smart cube reports them.
 */
export type Case = { name: string; kind: CaseKind; algorithm: readonly Move[] };

/** A place for a pair, seen in the hands with the cross at the bottom and the hold of `HOLDS`. */
export type Slot = 'FR' | 'BR' | 'BL' | 'FL';

/** In the order they come to the front right, as the cube is turned around (y). */
export const SLOTS: readonly Slot[] = ['FR', 'BR', 'BL', 'FL'];

type Row = readonly [name: string, algorithm: string];

/** 1–24: both pieces on top; 25–30: corner in its slot; 31–36: edge in it; 37–41: both. */
const PAIR_ROWS: readonly Row[] = [
  ['F2L 1', "U R U' R'"],
  ['F2L 2', "U' F' U F"],
  ['F2L 3', "F' U' F"],
  ['F2L 4', "R U R'"],
  ['F2L 5', "U' R U R' U2 R U' R'"],
  ['F2L 6', "U F' U' F U2 F' U F"],
  ['F2L 7', "U' R U2 R' U2 R U' R'"],
  ['F2L 8', "U F' U2 F U2 F' U F"],
  ['F2L 9', "U F' U' F U' F' U' F"],
  ['F2L 10', "U' R U R' U R U R'"],
  ['F2L 11', "U' R U2 R' U F' U' F"],
  ['F2L 12', "U F' U2 F U' R U R'"],
  ['F2L 13', "U F' U F U' F' U' F"],
  ['F2L 14', "U' R U' R' U R U R'"],
  ['F2L 15', "F' U F U2 R U R'"],
  ['F2L 16', "R U' R' U2 F' U' F"],
  ['F2L 17', "R U2 R' U' R U R'"],
  ['F2L 18', "F' U2 F U F' U' F"],
  ['F2L 19', "U R U2 R' U R U' R'"],
  ['F2L 20', "U' F' U2 F U' F' U F"],
  ['F2L 21', "R U' R' U2 R U R'"],
  ['F2L 22', "F' U F U2 F' U' F"],
  ['F2L 23', "U2 R2 U2 R' U' R U' R2"],
  ['F2L 24', "U2 F2 U2 F U F' U F2"],
  ['F2L 25', "U' F' U F U R U' R'"],
  ['F2L 26', "U R U' R' U' F' U F"],
  ['F2L 27', "R U' R' U R U' R'"],
  ['F2L 28', "F' U F U' F' U F"],
  ['F2L 29', "F' U' F U F' U' F"],
  ['F2L 30', "R U R' U' R U R'"],
  ['F2L 31', "U' R' F R F' R U' R'"],
  ['F2L 32', "U R U' R' U R U' R' U R U' R'"],
  ['F2L 33', "U' R U' R' U2 R U' R'"],
  ['F2L 34', "U R U R' U2 R U R'"],
  ['F2L 35', "U' R U R' U F' U' F"],
  ['F2L 36', "U F' U' F U' R U R'"],
  ['F2L 37', "R2 U2 F R2 F' U2 R' U R'"],
  ['F2L 38', "R U' R' U' R U R' U2 R U' R'"],
  ['F2L 39', "R U' R' U R U2 R' U R U' R'"],
  ['F2L 40', "L F' L' U2 L F L' R U R'"],
  ['F2L 41', "R U' R' L F' L' U2 L F L'"],
];

/** Wide and slice turns are rewritten as turns of the opposite face, so letters move around. */
const OLL_ROWS: readonly Row[] = [
  ['OLL 1', "R U2 R2 F R F' U2 R' F R F'"],
  ['OLL 2', "F R U R' U' F' B U L U' L' B'"],
  ['OLL 3', "B U L U' L' B' U' F R U R' U' F'"],
  ['OLL 4', "B U L U' L' B' U F R U R' U' F'"],
  ['OLL 5', "L' B2 R B R' B L"],
  ['OLL 6', "L F2 R' F' R F' L'"],
  ['OLL 7', "L F R' F R F2 L'"],
  ['OLL 8', "L' B' R B' R' B2 L"],
  ['OLL 9', "R U R' U' R' F R2 U R' U' F'"],
  ['OLL 10', "R U R' U R' F R F' R U2 R'"],
  ['OLL 11', "L F R' F R' D R D' R F2 L'"],
  ['OLL 12', "F R U R' U' F' U F R U R' U' F'"],
  ['OLL 13', "F U R U' R2 F' R U R U' R'"],
  ['OLL 14', "R' F R U R' F' R F U' F'"],
  ['OLL 15', "L' B' L R' U' R U L' B L"],
  ['OLL 16', "L F L' R U R' U' L F' L'"],
  ['OLL 17', "R U R' U R' F R F' U2 R' F R F'"],
  ['OLL 18', "L F R' F R F2 L2 B' R B' R' B2 L"],
  ['OLL 19', "R L' B R B R' B' R' L R' F R F'"],
  ['OLL 20', "R L' B R B R' B' R2 L2 F R F' L'"],
  ['OLL 21', "R U2 R' U' R U R' U' R U' R'"],
  ['OLL 22', "R U2 R2 U' R2 U' R2 U2 R"],
  ['OLL 23', "R2 D' R U2 R' D R U2 R"],
  ['OLL 24', "L F R' F' L' F R F'"],
  ['OLL 25', "F' L F R' F' L' F R"],
  ['OLL 26', "R U2 R' U' R U' R'"],
  ['OLL 27', "R U R' U R U2 R'"],
  ['OLL 28', "L F R' F' L' R U R U' R'"],
  ['OLL 29', "R U R' U' R U' R' F' U' F R U R'"],
  ['OLL 30', "F R' F R2 U' R' U' R U R' F2"],
  ['OLL 31', "R' U' F U R U' R' F' R"],
  ['OLL 32', "L U F' U' L' U L F L'"],
  ['OLL 33', "R U R' U' R' F R F'"],
  ['OLL 34', "R U R2 U' R' F R U R U' F'"],
  ['OLL 35', "R U2 R2 F R F' R U2 R'"],
  ['OLL 36', "L' U' L U' L' U L U L F' L' F"],
  ['OLL 37', "F R' F' R U R U' R'"],
  ['OLL 38', "R U R' U R U' R' U' R' F R F'"],
  ['OLL 39', "L F' L' U' L U F U' L'"],
  ['OLL 40', "R' F R U R' U' F' U R"],
  ['OLL 41', "R U R' U R U2 R' F R U R' U' F'"],
  ['OLL 42', "R' U' R U' R' U2 R F R U R' U' F'"],
  ['OLL 43', "R' U' F' U F R"],
  ['OLL 44', "F U R U' R' F'"],
  ['OLL 45', "F R U R' U' F'"],
  ['OLL 46', "R' U' R' F R F' U R"],
  ['OLL 47', "F' L' U' L U L' U' L U F"],
  ['OLL 48', "F R U R' U' R U R' U' F'"],
  ['OLL 49', "L F' L2 B L2 F L2 B' L"],
  ['OLL 50', "L' B L2 F' L2 B' L2 F L'"],
  ['OLL 51', "F U R U' R' U R U' R' F'"],
  ['OLL 52', "R U R' U R U' B U' B' R'"],
  ['OLL 53', "R' F2 L F L' F' L F L' F R"],
  ['OLL 54', "L F2 R' F' R F R' F' R F' L'"],
  ['OLL 55', "R U2 R2 U' R U' R' U2 F R F'"],
  ['OLL 56', "L F L' U R U' R' U R U' R' L F' L'"],
  ['OLL 57', "R U R' U' R' L F R F' L'"],
];

/** From the cube just before it to the solved one, with no last turn to make. */
const PLL_ROWS: readonly Row[] = [
  ['PLL Aa', "R' F R' B2 R F' R' B2 R2"],
  ['PLL Ab', "R2 B2 R F R' B2 R F' R"],
  ['PLL E', "L' B L F' L' B' L F L' B' L F' L' B L F"],
  ['PLL F', "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R"],
  ['PLL Ga', "R2 U R' U R' U' R U' R2 D U' R' U R D'"],
  ['PLL Gb', "R' U' R U D' R2 U R' U R U' R U' R2 D"],
  ['PLL Gc', "R2 U' R U' R U R' U R2 D' U R U' R' D"],
  ['PLL Gd', "R U R' U' D R2 U' R U' R' U R' U R2 D'"],
  ['PLL H', 'R2 L2 D R2 L2 U2 R2 L2 D R2 L2'],
  ['PLL Ja', "L' U' L F L' U' L U L F' L2 U L"],
  ['PLL Jb', "R U R' F' R U R' U' R' F R2 U' R'"],
  ['PLL Na', "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'"],
  ['PLL Nb', "R' U R U' R' F' U' F R U R' F R' F' R U' R"],
  ['PLL Ra', "R U' R' U' R U R D R' U' R D' R' U2 R'"],
  ['PLL Rb', "R' U2 R U2 R' F R U R' U' R' F' R2"],
  ['PLL T', "R U R' U' R' F R2 U' R' U' R U R' F'"],
  ['PLL Ua', "R U' R U R U R U' R' U' R2"],
  ['PLL Ub', "R2 U R U R' U' R' U' R' U R'"],
  ['PLL V', "R U' R U R' D R D' R U' D R2 U R2 D' R2"],
  ['PLL Y', "F R U' R' U' R U R' F' R U R' U' R' F R F'"],
  ['PLL Z', "R2 L2 D R2 L2 U R' L F2 R2 L2 B2 R' L"],
];

const movesOf = (text: string): readonly Move[] => parseMoves(text) ?? [];

export const CASES: readonly Case[] = [
  ...PAIR_ROWS.map(([name, text]): Case => ({ name, kind: 'f2l', algorithm: movesOf(text) })),
  ...OLL_ROWS.map(([name, text]): Case => ({ name, kind: 'oll', algorithm: movesOf(text) })),
  ...PLL_ROWS.map(([name, text]): Case => ({ name, kind: 'pll', algorithm: movesOf(text) })),
];

const BY_NAME = new Map(CASES.map((item) => [item.name, item]));

export function casesOf(kind: CaseKind): readonly Case[] {
  return CASES.filter((item) => item.kind === kind);
}

export function caseNamed(name: string): Case | null {
  return BY_NAME.get(name) ?? null;
}

/** The turns that make the case on a solved cube: its algorithm undone. */
export function setupOf(item: Case): Move[] {
  return inverted(item.algorithm);
}

/** The cube just before the case's algorithm, with the cross at the bottom. */
export function caseFacelets(item: Case): Facelets {
  return applied(SOLVED, setupOf(item));
}

/** For each face of the cube, where it is in the hands. */
export type Hold = Readonly<Record<Face, Face>>;

/**
 * How the cube is held with each face as the cross, at the bottom: one fixed
 * rotation from white up and green in front (none, z2, x', x, z and z').
 */
export const HOLDS: Readonly<Record<Face, Hold>> = {
  D: { U: 'U', R: 'R', F: 'F', D: 'D', L: 'L', B: 'B' },
  U: { U: 'D', R: 'L', F: 'F', D: 'U', L: 'R', B: 'B' },
  F: { U: 'F', R: 'R', F: 'D', D: 'B', L: 'L', B: 'U' },
  B: { U: 'B', R: 'R', F: 'U', D: 'F', L: 'L', B: 'D' },
  R: { U: 'R', R: 'D', F: 'F', D: 'L', L: 'U', B: 'B' },
  L: { U: 'L', R: 'U', F: 'F', D: 'R', L: 'D', B: 'B' },
};

/** The cube turned a quarter around, so that the slot at the back right comes to the front. */
const AROUND: Hold = { U: 'U', R: 'F', F: 'L', D: 'D', L: 'B', B: 'R' };

/** The stickers as someone with the cube in `hold` sees them: where each comes from. */
function sourcesOf(hold: Hold): number[] {
  const moved = ([x, y, z]: Vector): string =>
    ([0, 1, 2] as const)
      .map(
        (axis) => x * NORMALS[hold.R][axis] + y * NORMALS[hold.U][axis] + z * NORMALS[hold.F][axis],
      )
      .join();
  const indexes = new Map(
    PLACES.map(({ index, piece, normal }) => [`${moved(piece)}|${moved(normal)}`, index]),
  );
  return PLACES.map(({ piece, normal }) => indexes.get(`${piece.join()}|${normal.join()}`)!);
}

type View = { hold: Hold; sources: readonly number[] };
const views = new Map<string, View>();

/** The view with `cross` at the bottom and the cube turned around until `slot` is in front. */
function viewOf(cross: Face, slot: Slot): View {
  const key = cross + slot;
  const known = views.get(key);
  if (known) return known;
  let hold = HOLDS[cross];
  for (let quarter = SLOTS.indexOf(slot); quarter > 0; quarter--) {
    const before = hold;
    hold = {
      U: AROUND[before.U],
      R: AROUND[before.R],
      F: AROUND[before.F],
      D: AROUND[before.D],
      L: AROUND[before.L],
      B: AROUND[before.B],
    };
  }
  const view = { hold, sources: sourcesOf(hold) };
  views.set(key, view);
  return view;
}

/**
 * The cube as it is seen with `cross` at the bottom and `slot` in front on the
 * right. Letters are renamed with the faces, so a solved cube is still `SOLVED`.
 */
export function seenFrom(facelets: Facelets, cross: Face, slot: Slot = 'FR'): Facelets {
  const { hold, sources } = viewOf(cross, slot);
  let seen = '';
  for (let index = 0; index < 54; index++) seen += hold[facelets[sources[index]!] as Face];
  return seen;
}

const TOP = [0, 1, 2, 3, 4, 5, 6, 7, 8];
/** The sides' top rows in the order U brings them to the front: front, right, back, left. */
const RING = [18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38];
const FIRST_LAYERS = PLACES.filter(({ piece }) => piece[1] < 1).map(({ index }) => index);
const CROSS = PLACES.filter(({ piece }) => piece[1] < 0 && piece[0] * piece[2] === 0).map(
  ({ index }) => index,
);

const solvedAt = (facelets: Facelets, indexes: readonly number[]) =>
  indexes.every((index) => facelets[index] === SOLVED[index]);

/** Which stickers of the last layer show its color. */
function orientationOf(facelets: Facelets): string {
  let key = '';
  for (const index of TOP) key += facelets[index] === 'U' ? '1' : '0';
  for (const index of RING) key += facelets[index] === 'U' ? '1' : '0';
  return key;
}

/** The colors around the last layer. A turn of it moves them on by three. */
function ringOf(facelets: Facelets): string {
  let key = '';
  for (const index of RING) key += facelets[index];
  return key;
}

/**
 * Where the corner and the edge of the slot in front on the right are, and how
 * they are turned: the place of the corner's cross sticker and of the edge's
 * front sticker. Null when one of them doesn't exist, in what isn't a cube.
 */
function pairOf(facelets: Facelets): string | null {
  const find = (colors: string): number | null => {
    for (const stickers of PIECES.values()) {
      if (stickers.length !== colors.length) continue;
      const found = stickers.find((index) => facelets[index] === colors[0]);
      const same = stickers.every((index) => colors.includes(facelets[index]!));
      if (same && found !== undefined) return found;
    }
    return null;
  };
  const corner = find('DRF');
  const edge = find('FR');
  return corner === null || edge === null ? null : `${corner} ${edge}`;
}

/** The four positions of the last layer over the same first two. */
function positionsOf(facelets: Facelets): Facelets[] {
  const positions = [facelets];
  for (let quarter = 1; quarter < 4; quarter++)
    positions.push(turned(positions[quarter - 1]!, 'U'));
  return positions;
}

function namesBy(kind: CaseKind, keysOf: (facelets: Facelets) => readonly (string | null)[]) {
  let names: Map<string, string> | null = null;
  return (key: string): string | null => {
    if (names === null) {
      names = new Map();
      for (const item of casesOf(kind)) {
        for (const each of keysOf(caseFacelets(item))) if (each) names.set(each, item.name);
      }
    }
    return names.get(key) ?? null;
  };
}

/** The colors around the last layer as they'd be had the whole cube been turned around under it. */
const renamed = (ring: string): string =>
  [...ring].map((letter) => AROUND[letter as Face]).join('');

const pairNamed = namesBy('f2l', (facelets) => positionsOf(facelets).map(pairOf));
const ollNamed = namesBy('oll', (facelets) => positionsOf(facelets).map(orientationOf));
const pllNamed = namesBy('pll', (facelets) => {
  const rings = [ringOf(facelets)];
  for (let quarter = 1; quarter < 4; quarter++) rings.push(renamed(rings[quarter - 1]!));
  return rings.flatMap((ring) =>
    [0, 3, 6, 9].map((from) => ring.slice(from) + ring.slice(0, from)),
  );
});

/**
 * The name of the last layer's orientation, however it is turned; null when it
 * is done already or the first two layers aren't.
 */
export function recognizeOll(facelets: Facelets, cross: Face): string | null {
  const seen = seenFrom(facelets, cross);
  return solvedAt(seen, FIRST_LAYERS) ? ollNamed(orientationOf(seen)) : null;
}

/**
 * The name of the last layer's permutation, however it is turned and whatever
 * turn it takes at the end; null when only that turn is missing, or when what
 * comes before isn't done.
 */
export function recognizePll(facelets: Facelets, cross: Face): string | null {
  const seen = seenFrom(facelets, cross);
  // Not oriented, its color is in the ring, and no permutation has it there.
  return solvedAt(seen, FIRST_LAYERS) ? pllNamed(ringOf(seen)) : null;
}

/**
 * The name of the pair of `slot`, however the last layer is turned; null when
 * the cross isn't done, the pair is in place, or one of its pieces is in
 * another slot.
 */
export function recognizePair(facelets: Facelets, cross: Face, slot: Slot): string | null {
  const seen = seenFrom(facelets, cross, slot);
  const pair = solvedAt(seen, CROSS) ? pairOf(seen) : null;
  return pair === null ? null : pairNamed(pair);
}
