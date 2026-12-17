/**
 * GAN cubes tell their state piece by piece: which of the 8 corners and 12
 * edges is at each place, and how it is turned there. The order of the places,
 * of the pieces and of each one's stickers is Kociemba's. The last corner and
 * the last edge aren't sent: they are what is left.
 */
import { FACES, isFacelets, type Facelets } from '../cube/state';
import { bitsOf, writeBits } from './ganBits';

/** The stickers of each corner, from its white or yellow one, clockwise. */
const CORNERS = [
  [8, 9, 20], // URF
  [6, 18, 38], // UFL
  [0, 36, 47], // ULB
  [2, 45, 11], // UBR
  [29, 26, 15], // DFR
  [27, 44, 24], // DLF
  [33, 53, 42], // DBL
  [35, 17, 51], // DRB
] as const;

const EDGES = [
  [5, 10], // UR
  [7, 19], // UF
  [3, 37], // UL
  [1, 46], // UB
  [32, 16], // DR
  [28, 25], // DF
  [30, 43], // DL
  [34, 52], // DB
  [23, 12], // FR
  [21, 41], // FL
  [50, 39], // BL
  [48, 14], // BR
] as const;

/** For each place, the piece there and how many steps it is turned. */
type Pieces = { places: number[]; turns: number[] };

/**
 * Where a state is: the bit it starts at and how many unused ones there are
 * between the corners and the edges.
 */
export type GanStatePlace = { start: number; gap: number };

/** Bits from the start of the state to each part of it, the gap apart. */
const CORNER_TURNS = 21;
const EDGE_PLACES = 35;
const EDGE_TURNS = 79;
const STATE_BITS = 90;

/** How many bits there are up to the end of a state. */
export const ganStateEnd = ({ start, gap }: GanStatePlace) => start + STATE_BITS + gap;

const sumOf = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** Adds the piece that isn't sent; null when the others can't be on a cube. */
function completed(places: number[], turns: number[], ways: 2 | 3): Pieces | null {
  const count = places.length + 1;
  if (turns.some((turn) => turn >= ways)) return null;
  const missing = (count * (count - 1)) / 2 - sumOf(places);
  const all = [...places, missing];
  if (new Set(all).size !== count || all.some((piece) => piece < 0 || piece >= count)) return null;
  return { places: all, turns: [...turns, (ways - (sumOf(turns) % ways)) % ways] };
}

/** Whether it takes an odd number of swaps to put the pieces back. */
function isOdd(places: readonly number[]): boolean {
  let odd = false;
  for (let first = 0; first < places.length; first++) {
    for (let second = first + 1; second < places.length; second++) {
      if (places[first]! > places[second]!) odd = !odd;
    }
  }
  return odd;
}

function paint(stickers: string[], table: readonly (readonly number[])[], pieces: Pieces) {
  table.forEach((place, index) => {
    const piece = table[pieces.places[index]!]!;
    piece.forEach((home, step) => {
      const sticker = place[(step + pieces.turns[index]!) % place.length]!;
      stickers[sticker] = FACES[Math.floor(home / 9)]!;
    });
  });
}

/** The state in a packet; null when no cube can be like that. */
export function readGanState(bytes: ArrayLike<number>, place: GanStatePlace): Facelets | null {
  const { start, gap } = place;
  const read = (count: number, from: number, length: number) =>
    Array.from({ length: count }, (_, index) =>
      bitsOf(bytes, start + from + index * length, length),
    );
  const corners = completed(read(7, 0, 3), read(7, CORNER_TURNS, 2), 3);
  const edges = completed(read(11, gap + EDGE_PLACES, 4), read(11, gap + EDGE_TURNS, 1), 2);
  // Every turn swaps corners and edges alike, so both are odd or both even.
  if (!corners || !edges || isOdd(corners.places) !== isOdd(edges.places)) return null;
  const stickers = Array.from({ length: 54 }, (_, index) => FACES[Math.floor(index / 9)] as string);
  paint(stickers, CORNERS, corners);
  paint(stickers, EDGES, edges);
  return stickers.join('');
}

function piecesOf(facelets: Facelets, table: readonly (readonly number[])[]): Pieces | null {
  const lettersOf = (stickers: readonly number[], from: (sticker: number) => string) =>
    stickers.map(from);
  const homes = table.map((stickers) =>
    lettersOf(stickers, (sticker) => FACES[Math.floor(sticker / 9)]!),
  );
  const places: number[] = [];
  const turns: number[] = [];
  for (const place of table) {
    const letters = lettersOf(place, (sticker) => facelets[sticker]!);
    let found = false;
    for (let turn = 0; turn < place.length && !found; turn++) {
      const upright = letters.map((_, step) => letters[(step + turn) % place.length]!);
      const piece = homes.findIndex((home) => home.join('') === upright.join(''));
      if (piece < 0) continue;
      places.push(piece);
      turns.push(turn);
      found = true;
    }
    if (!found) return null;
  }
  return { places, turns };
}

/** Writes a state the way the cube does. `facelets` must be one a cube can have. */
export function writeGanState(bytes: number[], place: GanStatePlace, facelets: Facelets) {
  const { start, gap } = place;
  const corners = isFacelets(facelets) ? piecesOf(facelets, CORNERS) : null;
  const edges = isFacelets(facelets) ? piecesOf(facelets, EDGES) : null;
  if (!corners || !edges) throw new Error('Not the stickers of a cube');
  const write = (values: number[], from: number, length: number) =>
    values
      .slice(0, -1)
      .forEach((value, index) => writeBits(bytes, start + from + index * length, length, value));
  write(corners.places, 0, 3);
  write(corners.turns, CORNER_TURNS, 2);
  write(edges.places, gap + EDGE_PLACES, 4);
  write(edges.turns, gap + EDGE_TURNS, 1);
}
