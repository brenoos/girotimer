import { describe, expect, it } from 'vitest';

import {
  applied,
  FACES,
  merged,
  OPPOSITE,
  parseMoves,
  SOLVED,
  turned,
  type Face,
  type Facelets,
  type Move,
} from '../state';
import {
  allShortestCrosses,
  crossCase,
  crossLength,
  lengthOfCase,
  prepareCross,
  shortestCross,
  turnsToCross,
} from './cross';
import { cubiesOf, EDGE_FACES, faceletsOf, randomCubies } from './cubies';
import { inPlace, piecesWith, seeded } from './testing';

const moves = (text: string): Move[] => parseMoves(text)!;
const ALL_MOVES = FACES.flatMap((face): Move[] => [face, `${face}2`, `${face}'`]);
const random = seeded(77);
const edgesOf = (face: Face) => piecesWith(2, (faces) => faces.includes(face));
const isCrossDone = (facelets: Facelets, face: Face) =>
  edgesOf(face).every((stickers) => inPlace(facelets, stickers));

/** Where each turn takes the sticker of each place, found out by turning 54 different letters. */
const LETTERS = Array.from({ length: 54 }, (_, index) => String.fromCharCode(0x100 + index));
const TARGETS = ALL_MOVES.map((move) => {
  const after = turned(LETTERS.join(''), move);
  return Uint8Array.from(LETTERS, (letter) => after.indexOf(letter));
});

/**
 * Every case of a face's cross, by where its four stickers of that face are among the 54,
 * breadth first: an answer of its own, with nothing of what it tests.
 */
function everyCase(face: Face) {
  const start = FACES.indexOf(face) * 9;
  const solved = [1, 3, 5, 7].map((cell) => start + cell);
  const numberOf = (stickers: readonly number[]) =>
    stickers.reduce((number, sticker) => number * 54 + sticker, 0);
  const lengths = new Uint8Array(54 ** 4).fill(255);
  lengths[numberOf(solved)] = 0;
  const queue = [numberOf(solved)];
  const counts: number[] = [];
  for (let taken = 0; taken < queue.length; taken++) {
    const number = queue[taken]!;
    const length = lengths[number]!;
    counts[length] = (counts[length] ?? 0) + 1;
    const [first, second] = [Math.floor(number / 157_464), Math.floor(number / 2916) % 54];
    const [third, fourth] = [Math.floor(number / 54) % 54, number % 54];
    for (const target of TARGETS) {
      const next =
        ((target[first]! * 54 + target[second]!) * 54 + target[third]!) * 54 + target[fourth]!;
      if (lengths[next] !== 255) continue;
      lengths[next] = length + 1;
      queue.push(next);
    }
  }
  const lengthOf = (facelets: Facelets) =>
    lengths[
      numberOf(
        edgesOf(face)
          .map((stickers) => {
            const own = stickers.find((sticker) => Math.floor(sticker / 9) === start / 9)!;
            const other = stickers.find((sticker) => sticker !== own)!;
            return { own, letter: SOLVED[other]! };
          })
          .sort((one, another) => one.own - another.own)
          .map(({ letter }) => {
            const everyEdge = piecesWith(2, () => true);
            for (const [one, another] of everyEdge as [number, number][]) {
              if (facelets[one!] === face && facelets[another!] === letter) return one!;
              if (facelets[another!] === face && facelets[one!] === letter) return another!;
            }
            return -1;
          }),
      )
    ]!;
  return { counts, lengths, queue, lengthOf };
}

describe('the shortest cross', () => {
  it('is prepared in slices', () => {
    let slices = 0;
    while (!prepareCross(0)) slices++;
    expect(slices).toBeGreaterThan(100);
    expect(prepareCross(0)).toBe(true);
  });

  it('has the known number of cases of each length, and is right about all 190 080', () => {
    const { counts, lengths, queue } = everyCase('D');
    expect(counts).toEqual([1, 15, 158, 1394, 9809, 46381, 97254, 34966, 102]);
    const own: number[] = [];
    const places = new Uint8Array(12);
    const placeOf = new Map<number, number>();
    for (const [first, second] of piecesWith(2, () => true) as [number, number][]) {
      const faces = [first, second].map((sticker) => FACES[Math.floor(sticker / 9)]!);
      const edge = EDGE_FACES.findIndex((names) => faces.every((face) => names.includes(face)));
      for (const [index, sticker] of [first, second].entries())
        placeOf.set(sticker, (edge << 1) | (EDGE_FACES[edge]![0] === faces[index] ? 0 : 1));
    }
    let wrong = 0;
    // The stickers of D read as in the flat drawing: the edges of F, L, R and B.
    const pieces = [5, 6, 4, 7];
    for (const number of queue) {
      const stickers = [
        Math.floor(number / 157_464),
        Math.floor(number / 2916) % 54,
        Math.floor(number / 54) % 54,
        number % 54,
      ];
      stickers.forEach((sticker, index) => (places[pieces[index]!] = placeOf.get(sticker)!));
      const length = lengthOfCase(crossCase(places, 'D'));
      own[length] = (own[length] ?? 0) + 1;
      if (length !== lengths[number]) wrong++;
    }
    expect(wrong).toBe(0);
    expect(own).toEqual(counts);
  });

  it.each(FACES)('is the shortest there is, on %s', (face) => {
    const { counts, lengthOf } = everyCase(face);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(190_080);
    for (let round = 0; round < 300; round++) {
      const facelets = faceletsOf(randomCubies(random));
      const length = lengthOf(facelets);
      expect(crossLength(facelets, face)).toBe(length);
      const solution = shortestCross(facelets, face);
      expect(solution).toHaveLength(length);
      expect(isCrossDone(applied(facelets, solution), face)).toBe(true);
      expect(turnsToCross(facelets, solution, face)).toBe(length);
    }
  });

  it('is nothing when it is done, and at most eight', () => {
    for (const face of FACES) {
      expect(shortestCross(SOLVED, face)).toEqual([]);
      expect(allShortestCrosses(SOLVED, face, 5)).toEqual([[]]);
      expect(crossLength(applied(SOLVED, ['R', 'U']), face)).toBeLessThanOrEqual(2);
      expect(crossLength(turned(SOLVED, face), face)).toBe(1);
      expect(shortestCross(turned(SOLVED, face), face)).toEqual([`${face}'`]);
    }
    // The four edges of D flipped where they are.
    const flipped = cubiesOf(SOLVED)!;
    for (const place of [4, 5, 6, 7]) flipped.edges[place]! ^= 1;
    expect(crossLength(faceletsOf(flipped), 'D')).toBe(6);
  });

  it('refuses what is not a cube', () => {
    expect(() => crossLength('', 'D')).toThrow();
  });
});

describe('all the shortest crosses', () => {
  /** All of them by trying every sequence, opposite faces in one order only. */
  function tried(facelets: Facelets, face: Face, length: number): string[] {
    const found: string[] = [];
    const walk = (current: Facelets, path: Move[]) => {
      if (path.length === length) {
        if (isCrossDone(current, face)) found.push(path.join(' '));
        return;
      }
      const last = path[path.length - 1]?.[0] as Face | undefined;
      for (const move of ALL_MOVES) {
        const own = move[0] as Face;
        if (own === last) continue;
        if (last && own === OPPOSITE[last] && FACES.indexOf(own) > FACES.indexOf(last)) continue;
        walk(turned(current, move), [...path, move]);
      }
    };
    walk(facelets, []);
    return found;
  }
  /** The same turns whatever the order of opposite ones. */
  const normal = (path: string) => {
    const words = path.split(' ');
    for (let index = 1; index < words.length; index++) {
      const [before, after] = [words[index - 1]!, words[index]!];
      if (after[0] !== OPPOSITE[before[0] as Face]) continue;
      if (before > after) [words[index - 1], words[index]] = [after, before];
    }
    return words.join(' ');
  };

  it('are all there, each once', () => {
    for (let round = 0; round < 60; round++) {
      const face = FACES[round % 6]!;
      const scramble = Array.from(
        { length: 1 + (round % 3) },
        () => ALL_MOVES[Math.floor(random() * 18)]!,
      );
      const facelets = applied(SOLVED, scramble);
      const length = crossLength(facelets, face);
      expect(length).toBeLessThanOrEqual(3);
      const found = allShortestCrosses(facelets, face, 1000).map((path) => normal(path.join(' ')));
      expect(new Set(found).size).toBe(found.length);
      expect([...found].sort()).toEqual(tried(facelets, face, length).map(normal).sort());
    }
  });

  it('are right, also the long ones, and no more than asked for', () => {
    for (let round = 0; round < 200; round++) {
      const face = FACES[round % 6]!;
      const facelets = faceletsOf(randomCubies(random));
      const length = crossLength(facelets, face);
      const all = allShortestCrosses(facelets, face, 10_000);
      expect(all.length).toBeGreaterThan(0);
      for (const path of all.slice(0, 20)) {
        expect(path).toHaveLength(length);
        expect(merged(path)).toEqual(path);
        expect(isCrossDone(applied(facelets, path), face)).toBe(true);
      }
      expect(allShortestCrosses(facelets, face, 3)).toEqual(all.slice(0, 3));
      expect(shortestCross(facelets, face)).toEqual(all[0]);
    }
  });
});

describe('the turns a cross took', () => {
  it('are counted until it is done', () => {
    const scramble = moves("F R D2 L'");
    const facelets = applied(SOLVED, scramble);
    const solution = moves("L D2 R' F'");
    expect(turnsToCross(facelets, solution, 'D')).toBe(4);
    expect(turnsToCross(facelets, [...solution, ...moves('U R F')], 'D')).toBe(4);
    expect(turnsToCross(facelets, moves('L D2'), 'D')).toBeNull();
    expect(turnsToCross(facelets, [], 'D')).toBeNull();
  });

  it('count a half turn made as two quarters once', () => {
    const facelets = applied(SOLVED, moves("F R D2 L'"));
    expect(turnsToCross(facelets, moves("L D D R' F'"), 'D')).toBe(4);
  });

  it('are none when it was done already, on any face', () => {
    for (const face of FACES) {
      expect(turnsToCross(SOLVED, moves('R U F'), face)).toBe(0);
      expect(turnsToCross(turned(SOLVED, face), [`${face}'`], face)).toBe(1);
      expect(turnsToCross(turned(SOLVED, face), [face, `${face}2`, 'U'], face)).not.toBeNull();
    }
  });

  it('agree with the stickers, on any face', () => {
    for (let round = 0; round < 60; round++) {
      const face = FACES[round % 6]!;
      const facelets = faceletsOf(randomCubies(random));
      const around = Array.from({ length: 3 }, () => ALL_MOVES[Math.floor(random() * 18)]!);
      const start = applied(facelets, around);
      const solution = [...shortestCross(start, face), ...around];
      let first = 0;
      while (!isCrossDone(applied(start, solution.slice(0, first)), face)) first++;
      expect(turnsToCross(start, solution, face)).toBe(merged(solution.slice(0, first)).length);
    }
  });
});
