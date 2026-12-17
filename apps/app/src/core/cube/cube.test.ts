import * as cstimer from 'cstimer_module';
import { describe, expect, it } from 'vitest';

import { followScramble } from './follow';
import {
  applied,
  FACES,
  inverted,
  isFacelets,
  merged,
  parseMoves,
  PIECES,
  SOLVED,
  turned,
  type Move,
} from './state';

const moves = (text: string): Move[] => parseMoves(text)!;

/** csTimer's drawing of a scramble: the color of each cell of the flat cube, by column and row. */
function drawn(scramble: string): Map<string, string> {
  const svg = cstimer.getImage(scramble, '333');
  const cells = [...svg.matchAll(/<polygon[^>]*points="([^"]+)"[^>]*>/g)].map((match) => {
    const points = match[1]!
      .trim()
      .split(/\s+/)
      .map((point) => point.split(',').map(Number));
    const middle = (axis: 0 | 1) =>
      Math.round((points.reduce((sum, point) => sum + point[axis]!, 0) / points.length) * 10);
    const color = /fill[:=]"?([^;"]+)/.exec(match[0])![1]!;
    return { x: middle(0), y: middle(1), color };
  });
  const columns = [...new Set(cells.map(({ x }) => x))].sort((first, second) => first - second);
  const rows = [...new Set(cells.map(({ y }) => y))].sort((first, second) => first - second);
  return new Map(
    cells.map(({ x, y, color }) => [`${columns.indexOf(x)},${rows.indexOf(y)}`, color]),
  );
}
const CORNERS = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] } as const;

describe('the cube', () => {
  it('comes back after four turns, and after a turn and its inverse', () => {
    for (const face of FACES) {
      expect(applied(SOLVED, [face, face, face, face])).toBe(SOLVED);
      expect(applied(SOLVED, [face, `${face}'`])).toBe(SOLVED);
      expect(applied(SOLVED, [face, face])).toBe(turned(SOLVED, `${face}2`));
      expect(turned(SOLVED, face)).not.toBe(SOLVED);
    }
  });

  it('knows how often algorithms repeat', () => {
    const repeated = (text: string, times: number) =>
      applied(SOLVED, Array.from({ length: times }, () => moves(text)).flat());
    expect(repeated("R U R' U'", 6)).toBe(SOLVED);
    expect(repeated("R U R' U'", 3)).not.toBe(SOLVED);
    expect(repeated("R U R' U' R' F R2 U' R' U' R U R' F'", 2)).toBe(SOLVED);
    expect(repeated('R U', 105)).toBe(SOLVED);
  });

  it('draws the same cube as csTimer, for 200 scrambles', () => {
    for (let round = 0; round < 200; round++) {
      const scramble = cstimer.getScramble('333', 0).trim();
      const facelets = applied(SOLVED, moves(scramble));
      expect(isFacelets(facelets)).toBe(true);
      const cells = drawn(scramble);
      const colors = new Map<string, string>();
      FACES.forEach((face, faceIndex) => {
        for (let cell = 0; cell < 9; cell++) {
          const [left, top] = CORNERS[face];
          const color = cells.get(`${left * 3 + (cell % 3)},${top * 3 + Math.floor(cell / 3)}`)!;
          const letter = facelets[faceIndex * 9 + cell]!;
          expect(colors.get(letter) ?? color).toBe(color);
          colors.set(letter, color);
        }
      });
      expect(new Set(colors.values()).size).toBe(6);
    }
  });

  it('has 8 corners, 12 edges and 6 centers', () => {
    const sizes = [...PIECES.values()].map((stickers) => stickers.length);
    expect(sizes.filter((size) => size === 3)).toHaveLength(8);
    expect(sizes.filter((size) => size === 2)).toHaveLength(12);
    expect(sizes.filter((size) => size === 1)).toHaveLength(6);
  });

  it('undoes a scramble', () => {
    const scramble = moves("U R B' D' L2 D U2 F2");
    expect(applied(applied(SOLVED, scramble), inverted(scramble))).toBe(SOLVED);
  });

  it('reads only turns of one face', () => {
    expect(parseMoves(" R  U2 F' ")).toEqual(['R', 'U2', "F'"]);
    expect(parseMoves('')).toEqual([]);
    for (const text of ['Rw', 'x', 'R3', "R2'", 'r', 'M']) expect(parseMoves(text)).toBeNull();
  });

  it('refuses what is not a cube', () => {
    expect(isFacelets(SOLVED)).toBe(true);
    expect(isFacelets(SOLVED.slice(1))).toBe(false);
    expect(isFacelets('R' + SOLVED.slice(1))).toBe(false);
    // Nine of each, but two centers swapped.
    const swapped = [...SOLVED];
    [swapped[4], swapped[13]] = ['R', 'U'];
    expect(isFacelets(swapped.join(''))).toBe(false);
  });

  it('joins turns of the same face', () => {
    expect(merged(moves("R R U U' F F F"))).toEqual(['R2', "F'"]);
    expect(merged(moves("R U U' R"))).toEqual(['R2']);
    expect(merged(moves('R2 R2'))).toEqual([]);
  });
});

describe('following a scramble', () => {
  const scramble = moves("R U2 F'");
  const after = (text: string) => followScramble(scramble, moves(text));

  it('moves on with each turn', () => {
    expect(after('')).toMatchObject({ index: 0, undo: null, done: false });
    expect(after('R')).toMatchObject({ index: 1, undo: null, done: false });
    expect(after("R U2 F'")).toMatchObject({ index: 3, undo: null, done: true });
  });

  it('takes a half turn as two quarters, either way round', () => {
    expect(after('R U')).toMatchObject({ index: 1, half: true, undo: null });
    expect(after('R U U')).toMatchObject({ index: 2, half: false });
    expect(after("R U' U'")).toMatchObject({ index: 2, half: false });
    expect(after("R U U'")).toMatchObject({ index: 1, half: false, undo: null });
    expect(after("R U U' U U")).toMatchObject({ index: 2, half: false });
    expect(after('R U U2')).toMatchObject({ index: 1, half: true, undo: null });
    expect(after("R U U2 U'")).toMatchObject({ index: 2, half: false });
  });

  it('says what undoes a wrong turn, one at a time', () => {
    expect(after('L')).toMatchObject({ index: 0, undo: "L'", wrong: 1 });
    expect(after('L B')).toMatchObject({ undo: "B'", wrong: 2 });
    expect(after("L B B'")).toMatchObject({ undo: "L'", wrong: 1 });
    expect(after("L B B' L' R")).toMatchObject({ index: 1, undo: null, wrong: 0 });
    expect(after('L L')).toMatchObject({ undo: 'L2', wrong: 1 });
    expect(after("L L L'")).toMatchObject({ undo: "L'", wrong: 1 });
    expect(after('L L L L R')).toMatchObject({ index: 1, wrong: 0 });
  });

  it('keeps half a half turn while a wrong turn is undone', () => {
    expect(after("R U L L'")).toMatchObject({ index: 1, half: true, undo: null });
    expect(after("R U L L' U")).toMatchObject({ index: 2 });
  });

  it('treats the wrong way of a quarter turn as a wrong turn', () => {
    expect(after("R'")).toMatchObject({ index: 0, undo: 'R', wrong: 1 });
  });

  it('takes opposite faces in either order', () => {
    const pair = moves("R D' U2 F");
    const at = (text: string) => followScramble(pair, moves(text));
    expect(at('R U')).toMatchObject({ index: 1, undo: null });
    expect(at("R U D'")).toMatchObject({ index: 2, half: true, undo: null });
    expect(at("R U D' U")).toMatchObject({ index: 3, half: false });
    expect(at("R U U D'")).toMatchObject({ index: 3, half: false, undo: null });
    expect(at("R U2 D' F")).toMatchObject({ done: true });
    expect(at("R U U' D'")).toMatchObject({ index: 2, half: false, undo: null });
    expect(at('R U2 U')).toMatchObject({ index: 1, undo: "U'" });
    expect(at('R D')).toMatchObject({ index: 1, undo: "D'" });
    // Not together: F comes after U2, so it can't be early.
    expect(at('R F')).toMatchObject({ undo: "F'" });
  });

  it('is not done with a wrong turn after the end', () => {
    expect(after("R U2 F' L")).toMatchObject({ index: 3, done: false, undo: "L'" });
  });

  it('leads to the scrambled cube from any turns that end well', () => {
    const faces = [...FACES];
    const turnOf = (move: Move) => move[0] as Move;
    let seed = 7;
    const next = (limit: number) => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return Math.floor((seed / 4294967296) * limit);
    };
    let finished = 0;
    for (let round = 0; round < 300; round++) {
      const target = moves(cstimer.getScramble('333', 0).trim());
      const made: Move[] = [];
      for (let step = 0; step < 200; step++) {
        const progress = followScramble(target, made);
        if (progress.done) break;
        if (next(5) === 0) made.push(faces[next(6)]!);
        else if (!progress.undo && target[progress.index + 1] && next(3) === 0)
          made.push(target[progress.index + 1]!);
        else if (progress.undo) made.push(progress.undo);
        else if (progress.half) made.push(turnOf(target[progress.index]!));
        else made.push(target[progress.index]!);
      }
      if (!followScramble(target, made).done) continue;
      finished++;
      expect(applied(SOLVED, made)).toBe(applied(SOLVED, target));
    }
    expect(finished).toBeGreaterThan(250);
  });
});
