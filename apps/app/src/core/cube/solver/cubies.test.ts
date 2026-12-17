import { describe, expect, it } from 'vitest';

import { applied, FACES, SOLVED, type Facelets, type Move } from '../state';
import {
  cubiesOf,
  faceletsOf,
  inverseCubies,
  multiplyCorners,
  multiplyEdges,
  parityOf,
  randomCubies,
  scatter,
  solvedCubies,
  TURNS,
} from './cubies';
import { counted, seeded, surprise } from './testing';

const ALL_MOVES = FACES.flatMap((face): Move[] => [face, `${face}2`, `${face}'`]);

/** The facelets with the letters of some stickers going round. */
function cycled(facelets: Facelets, ...stickers: number[]): Facelets {
  const letters = [...facelets];
  stickers.forEach((sticker, index) => {
    letters[stickers[(index + 1) % stickers.length]!] = facelets[sticker]!;
  });
  return letters.join('');
}

describe('the cube as pieces', () => {
  it('reads and writes the same cube, and turns like the stickers do', () => {
    const random = seeded(1);
    for (let round = 0; round < 1000; round++) {
      const cubies = randomCubies(random);
      const facelets = faceletsOf(cubies);
      expect(cubiesOf(facelets)).toEqual(cubies);
      const turn = Math.floor(random() * 18);
      const product = solvedCubies();
      multiplyCorners(cubies, TURNS[turn]!, product);
      multiplyEdges(cubies, TURNS[turn]!, product);
      expect(faceletsOf(product)).toBe(applied(facelets, [ALL_MOVES[turn]!]));
      const undone = solvedCubies();
      multiplyCorners(cubies, inverseCubies(cubies), undone);
      multiplyEdges(cubies, inverseCubies(cubies), undone);
      expect(faceletsOf(undone)).toBe(SOLVED);
    }
  });

  it('refuses cubes that turns can not lead to', () => {
    const scrambled = applied(SOLVED, ['R', 'U', "F'", 'L2', 'D', "B'"]);
    for (const facelets of [SOLVED, scrambled]) {
      expect(cubiesOf(facelets)).not.toBeNull();
      // The corner of U, R and F twisted each way; the edge of U and R flipped.
      expect(cubiesOf(cycled(facelets, 8, 9, 20))).toBeNull();
      expect(cubiesOf(cycled(facelets, 20, 9, 8))).toBeNull();
      expect(cubiesOf(cycled(facelets, 5, 10))).toBeNull();
      // Two corners swapped, and two edges swapped.
      expect(cubiesOf(cycled(cycled(cycled(facelets, 8, 6), 9, 18), 20, 38))).toBeNull();
      expect(cubiesOf(cycled(cycled(facelets, 5, 7), 10, 19))).toBeNull();
      // Two stickers of a corner swapped: its mirror image, which doesn't exist.
      expect(cubiesOf(cycled(facelets, 9, 20))).toBeNull();
    }
    // Both changes together are right again: a corner swap and an edge swap.
    const swappedEdges = cycled(cycled(SOLVED, 5, 7), 10, 19);
    expect(cubiesOf(cycled(cycled(cycled(swappedEdges, 8, 6), 9, 18), 20, 38))).not.toBeNull();
    // Two corners twisted opposite ways, two edges flipped.
    expect(cubiesOf(cycled(cycled(SOLVED, 8, 9, 20), 38, 18, 6))).not.toBeNull();
    expect(cubiesOf(cycled(cycled(SOLVED, 8, 9, 20), 6, 18, 38))).toBeNull();
    expect(cubiesOf(cycled(cycled(SOLVED, 5, 10), 7, 19))).not.toBeNull();
  });

  it('refuses pieces that are there twice, wrong counts and what is not a cube', () => {
    expect(cubiesOf('R' + SOLVED.slice(1))).toBeNull();
    expect(cubiesOf(SOLVED.slice(1))).toBeNull();
    expect(cubiesOf('')).toBeNull();
    expect(cubiesOf(SOLVED.replaceAll('U', 'X'))).toBeNull();
    // Nine of each letter, but the edge of U and R twice (and none of U and F): UF's F
    // sticker became R, and an R that was elsewhere became F.
    const letters = [...SOLVED];
    letters[19] = 'R';
    letters[16] = 'F';
    expect(cubiesOf(letters.join(''))).toBeNull();
    // Only a center out of place.
    expect(cubiesOf(cycled(SOLVED, 4, 13))).toBeNull();
    // A piece with two stickers of one face, and one with opposite faces.
    expect(cubiesOf(cycled(SOLVED, 8, 10))).toBeNull();
  });

  it('tells odd permutations from even ones', () => {
    expect(parityOf([0, 1, 2, 3])).toBe(0);
    expect(parityOf([1, 0, 2, 3])).toBe(1);
    expect(parityOf([1, 2, 0, 3])).toBe(0);
    expect(parityOf([1, 2, 3, 0])).toBe(1);
  });
});

describe('random cubes', () => {
  const TIMES = 40_000;
  const random = seeded(20);
  const cubes = Array.from({ length: TIMES }, () => randomCubies(random));
  const distribution = (bins: number, value: (cube: (typeof cubes)[number]) => number) => {
    let index = 0;
    return counted(bins, TIMES, () => value(cubes[index++]!));
  };

  it('are possible', () => {
    expect(cubes.slice(0, 2000).every((cube) => cubiesOf(faceletsOf(cube)) !== null)).toBe(true);
  });

  it('have any corner anywhere, twisted any way', () => {
    for (let place = 0; place < 8; place++) {
      expect(surprise(distribution(24, ({ corners }) => corners[place]!))).toBeLessThan(4);
      const other = (place + 1) % 8;
      // Two places at once: 56 pairs, as likely all of them, nine ways each.
      const pairs = distribution(
        576,
        ({ corners }) => (corners[place]! & 7) * 72 + (corners[other]! & 7) * 9,
      ).filter((count) => count > 0);
      expect(pairs).toHaveLength(56);
      expect(surprise(pairs)).toBeLessThan(4);
    }
    const twists = ({ corners }: (typeof cubes)[number]) =>
      corners.slice(0, 5).reduce((sum, corner) => sum * 3 + (corner >> 3), 0);
    expect(surprise(distribution(243, twists))).toBeLessThan(4);
  });

  it('have any edge anywhere, flipped any way', () => {
    for (let place = 0; place < 12; place++) {
      expect(surprise(distribution(24, ({ edges }) => edges[place]!))).toBeLessThan(4);
    }
    const flips = ({ edges }: (typeof cubes)[number]) =>
      edges.slice(0, 11).reduce((sum, edge) => (sum << 1) | (edge & 1), 0);
    expect(surprise(distribution(2048, flips))).toBeLessThan(4);
  });

  it('are even half of the times', () => {
    const parity = ({ corners }: (typeof cubes)[number]) =>
      parityOf(corners.map((corner) => corner & 7));
    expect(surprise(distribution(2, parity))).toBeLessThan(4);
  });

  it('scatter some pieces in every possible way, equally often', () => {
    const numbers = new Map<string, number>();
    // Three corners and three edges: 3! × 3! / 2 orders, 3² twists and 2² flips.
    const counts = counted(648, 65_000, () => {
      const cubies = solvedCubies();
      scatter(cubies, random, [0, 1, 2], [4, 9, 11]);
      const key = faceletsOf(cubies);
      if (!numbers.has(key)) numbers.set(key, numbers.size);
      return numbers.get(key)!;
    });
    expect(numbers.size).toBe(648);
    expect(surprise(counts)).toBeLessThan(4);
    expect([...numbers.keys()].every((facelets) => cubiesOf(facelets) !== null)).toBe(true);
  });

  it('scatter corners around edges that stay', () => {
    const numbers = new Map<string, number>();
    const counts = counted(324, 32_000, () => {
      const cubies = solvedCubies();
      [cubies.edges[0], cubies.edges[1]] = [cubies.edges[1]!, cubies.edges[0]!];
      scatter(cubies, random, [0, 1, 2, 3], []);
      const key = faceletsOf(cubies);
      if (!numbers.has(key)) numbers.set(key, numbers.size);
      return numbers.get(key)!;
    });
    // 4! / 2 odd orders, 3³ twists.
    expect(numbers.size).toBe(324);
    expect(surprise(counts)).toBeLessThan(4);
    expect([...numbers.keys()].every((facelets) => cubiesOf(facelets) !== null)).toBe(true);
  });
});
