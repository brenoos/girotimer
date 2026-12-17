import { describe, expect, it } from 'vitest';

import { analyze, ANALYSIS_VERSION } from './analysis';
import { caseFacelets, caseNamed, HOLDS } from './cases';
import { faceInHands, handsFacelets, readMovesJson, toHands, toMovesJson, trueFace } from './moves';
import {
  applied,
  faceOf,
  FACES,
  inverted,
  moveOf,
  OPPOSITE,
  parseMoves,
  quartersOf,
  SOLVED,
  type Face,
  type Move,
} from './state';
import type { SolveMoves, TimedMove } from './types';

const moves = (text: string): Move[] => parseMoves(text)!;

/** 60 turns: a cross with a wrong turn undone, four pairs, OLL and PLL, with the cross on D. */
const SOLUTION = moves(
  [
    "D L' F D2 B B' R' D",
    "U R U' R'",
    "U' U' U U' F' U F",
    "U' L' U2 L U' L' U L",
    "B U' B' U B U' B'",
    "U R U R' U R U2 R'",
    "U U' U R U R' U' R' F R2 U' R' U' R U R' F' U2",
  ].join(' '),
);
const SCRAMBLE = inverted(SOLUTION);
const TIMED: TimedMove[] = SOLUTION.map((move, index) => ({
  move,
  at: index * 187 + (index % 7) * 9,
}));
const SOLVE: SolveMoves = {
  version: 1,
  device: 'gan',
  moves: TIMED,
  analysis: analyze(applied(SOLVED, SCRAMBLE), TIMED),
};

const text = toMovesJson(SOLVE);
const stored = () => JSON.parse(text) as Record<string, unknown> & { analysis: unknown[] };
/** The stored text with something else in it. */
const changed = (change: (copy: ReturnType<typeof stored>) => void): string => {
  const copy = stored();
  change(copy);
  return JSON.stringify(copy);
};

let seed = 3;
function random(limit: number): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return Math.floor((seed / 4294967296) * limit);
}

describe('what is stored of a solve', () => {
  it('comes back the same', () => {
    expect(SOLVE.analysis.steps).toHaveLength(7);
    expect(SOLVE.analysis.steps.filter((step) => step.case !== null).length).toBeGreaterThan(4);
    expect(readMovesJson(text)).toEqual(SOLVE);
    expect(readMovesJson(text, SCRAMBLE.join(' '))).toEqual(SOLVE);
    expect(toMovesJson(readMovesJson(text)!)).toBe(text);
  });

  it('comes back the same for any solve, CFOP or not', () => {
    for (let round = 0; round < 200; round++) {
      let at = 0;
      const turns = Array.from({ length: random(80) }, (_, index): TimedMove => {
        if (index > 0) at += random(3000);
        return { move: moveOf(FACES[random(6)]!, 1 + random(3))!, at };
      });
      const solve: SolveMoves = {
        version: 1,
        device: round % 2 ? 'gan' : 'qiyi',
        moves: turns,
        analysis: analyze(SOLVED, turns, at + random(20)),
      };
      expect(readMovesJson(toMovesJson(solve))).toEqual(solve);
    }
    for (const face of FACES) {
      const turns = SOLUTION.map((move) => moveOf(faceOnto(faceOf(move), face), quartersOf(move))!);
      const solve = TIMED.map(({ at }, index): TimedMove => ({ move: turns[index]!, at }));
      const analysis = analyze(applied(SOLVED, inverted(turns)), solve);
      expect(analysis.cross).toBe(face);
      const whole: SolveMoves = { version: 1, device: 'qiyi', moves: solve, analysis };
      expect(readMovesJson(toMovesJson(whole))).toEqual(whole);
    }
  });

  it('is small', () => {
    expect(SOLUTION).toHaveLength(60);
    expect(text.length).toBeLessThan(1100);
    expect(text.length).toBeLessThan(700);
  });

  it('takes a step that was skipped', () => {
    const turns = [...SOLUTION.slice(0, 43)];
    const solve = TIMED.slice(0, 43).map((turn, index) => ({ ...turn, move: turns[index]! }));
    const analysis = analyze(applied(SOLVED, inverted(turns)), solve);
    const skipped: SolveMoves = { version: 1, device: 'gan', moves: solve, analysis };
    expect(readMovesJson(toMovesJson(skipped))).toEqual(skipped);
  });

  it('is nothing when it is not what was written', () => {
    const wrong: (string | null)[] = [
      null,
      '',
      'x',
      'null',
      'true',
      '7',
      '"R U"',
      '[]',
      '{}',
      text.slice(0, -1),
      `${text}}`,
    ];
    for (const each of wrong) expect(readMovesJson(each), String(each)).toBeNull();
    for (const key of ['version', 'device', 'moves', 'times', 'analysis']) {
      for (const value of [undefined, null, 3.5, 'x', [], {}, true]) {
        const copy = changed((each) => (each[key] = value));
        expect(readMovesJson(copy), copy).toBeNull();
      }
    }
  });

  it('is nothing when it comes from a newer version', () => {
    expect(readMovesJson(changed((copy) => (copy.version = 2)))).toBeNull();
    const newer = changed((copy) => (copy.analysis[0] = ANALYSIS_VERSION + 1));
    expect(readMovesJson(newer)).toBeNull();
    expect(readMovesJson(newer, SCRAMBLE.join(' '))).toBeNull();
  });

  it('is nothing with turns or times that can not be', () => {
    const turnsText = stored().moves as string;
    const times = (stored().times as string).split(' ');
    const wrong = [
      changed((copy) => (copy.moves = turnsText.replace('L', 'M'))),
      changed((copy) => (copy.moves = `${turnsText} R`)),
      changed((copy) => (copy.moves = '')),
      changed((copy) => (copy.times = times.slice(1).join(' '))),
      changed((copy) => (copy.times = `${copy.times as string} 5`)),
      changed((copy) => (copy.times = ['-1', ...times.slice(1)].join(' '))),
      changed((copy) => (copy.times = ['0.5', ...times.slice(1)].join(' '))),
      changed((copy) => (copy.times = ['1e3', ...times.slice(1)].join(' '))),
      changed((copy) => (copy.times = ['Infinity', ...times.slice(1)].join(' '))),
      changed((copy) => (copy.times = ['', ...times.slice(1)].join(' '))),
      changed((copy) => (copy.times = ['99999999', ...times.slice(1)].join(' '))),
    ];
    for (const each of wrong) expect(readMovesJson(each), each).toBeNull();
  });

  it('is nothing with more than 2000 turns', () => {
    const long = (count: number): string => {
      const turns = Array.from({ length: count }, (_, index): TimedMove => ({
        move: index % 2 ? "R'" : "U'",
        at: index * 1000,
      }));
      return toMovesJson({ ...SOLVE, moves: turns, analysis: analyze(SOLVED, turns) });
    };
    expect(readMovesJson(long(2000))?.moves).toHaveLength(2000);
    expect(readMovesJson(long(2001))).toBeNull();
    // Not even looked at.
    expect(readMovesJson(text + ' '.repeat(64_000))).toBeNull();
    expect(readMovesJson(text + ' '.repeat(60_000))).toEqual(SOLVE);
  });

  it('is nothing with an analysis of something else', () => {
    const step = (index: number, place: number, value: unknown) =>
      changed((copy) => ((copy.analysis[index + 4] as unknown[])[place] = value));
    // Values that still add up to the same.
    const shared = (place: number, amount: number) =>
      changed((copy) => {
        const [first, second] = copy.analysis.slice(6, 8) as number[][];
        first![place]! -= amount;
        second![place]! += amount;
      });
    const traded = (amount: number) =>
      changed((copy) => {
        const step = copy.analysis[6] as number[];
        step[0]! += amount;
        step[1]! -= amount;
      });
    expect(readMovesJson(shared(0, 0))).toEqual(SOLVE);
    expect(readMovesJson(traded(0))).toEqual(SOLVE);
    expect(readMovesJson(traded(1))).not.toBeNull();
    const wrong = [
      shared(2, 0.5),
      shared(0, 100_000),
      traded(0.5),
      traded(-100_000),
      traded(100_000),
      changed((copy) => (copy.analysis = [1, '', 5, 1.5])),
      changed((copy) => (copy.analysis = [1, '', 5, 1e12])),
      changed((copy) => (copy.analysis[6] = [...(copy.analysis[6] as unknown[]), 1])),
      changed((copy) => (copy.analysis[0] = -1)),
      changed((copy) => (copy.analysis[0] = 0.5)),
      changed((copy) => (copy.analysis[0] = '1')),
      changed((copy) => (copy.analysis[1] = 'X')),
      changed((copy) => (copy.analysis[1] = null)),
      // Steps and no cross, or a cross and no steps.
      changed((copy) => (copy.analysis[1] = '')),
      changed((copy) => (copy.analysis = copy.analysis.slice(0, 4))),
      changed((copy) => (copy.analysis[2] = SOLUTION.length + 1)),
      changed((copy) => (copy.analysis[2] = -1)),
      changed((copy) => (copy.analysis[3] = (copy.analysis[3] as number) + 1)),
      changed((copy) => (copy.analysis[3] = 1e12)),
      changed((copy) => copy.analysis.pop()),
      changed((copy) => copy.analysis.push([0, 0, 0, 0])),
      changed((copy) => (copy.analysis[5] = 'step')),
      changed((copy) => (copy.analysis[5] = [0, 0, 0])),
      changed((copy) => (copy.analysis[5] = [...(copy.analysis[5] as unknown[]), 1])),
      step(1, 0, -1),
      step(1, 0, 10.5),
      step(1, 1, '300'),
      step(1, 2, 3),
      step(1, 2, 2001),
      step(1, 3, 5),
      step(1, 4, '42'),
      step(1, 4, 'Aa'),
      step(1, 4, 7),
      step(5, 4, 'Aa'),
      step(6, 4, '27'),
      step(0, 4, '1'),
    ];
    wrong.forEach((each, index) => expect(readMovesJson(each), `${index} ${each}`).toBeNull());
  });

  it('is analyzed again when its rules were older and the scramble is known', () => {
    const asItWas = { version: 0, cross: null, steps: [], turns: 1, duration: 12_345 };
    const older = changed((copy) => (copy.analysis = [0, '', 1, 12_345]));
    for (const scramble of [undefined, null, '', 'Rw U', 'x']) {
      expect(readMovesJson(older, scramble)?.analysis, String(scramble)).toEqual(asItWas);
    }
    const again = readMovesJson(older, SCRAMBLE.join(' '))!;
    expect(again.analysis).toEqual(analyze(applied(SOLVED, SCRAMBLE), TIMED, 12_345));
    expect(again.analysis).toMatchObject({
      version: ANALYSIS_VERSION,
      cross: 'D',
      duration: 12_345,
    });
    expect(again.moves).toEqual(TIMED);
    // By today's rules, it is taken as it is.
    const today = changed((copy) => (copy.analysis = [ANALYSIS_VERSION, '', 1, 12_345]));
    const kept = readMovesJson(today, SCRAMBLE.join(' '))?.analysis;
    expect(kept).toEqual({ ...asItWas, version: ANALYSIS_VERSION });
  });
});

/** The face that does what `face` does, for someone with the cross on `cross` instead of on D. */
function faceOnto(face: Face, cross: Face): Face {
  return FACES.find((each) => HOLDS[cross][each] === face)!;
}

describe('the hands', () => {
  it('have the cross at the bottom, and only turn the cube', () => {
    expect(toHands(moves("U R2 F' D L B"), 'U')).toEqual(moves("D L2 F' U R B"));
    expect(toHands(moves("U R2 F'"), 'D')).toEqual(moves("U R2 F'"));
    for (const cross of FACES) {
      expect(faceInHands(cross, cross)).toBe('D');
      expect(new Set(FACES.map((face) => faceInHands(face, cross))).size).toBe(6);
      for (const face of FACES) {
        expect(trueFace(faceInHands(face, cross), cross)).toBe(face);
        expect(OPPOSITE[faceInHands(face, cross)]).toBe(faceInHands(OPPOSITE[face], cross));
      }
      expect(handsFacelets(SOLVED, cross)).toBe(SOLVED);
    }
  });

  it('see what their turns do, as the cube says it is', () => {
    for (let round = 0; round < 300; round++) {
      const cross = FACES[round % 6]!;
      const setup = Array.from({ length: 12 }, () => moveOf(FACES[random(6)]!, 1 + random(3))!);
      const turns = Array.from({ length: 8 }, () => moveOf(FACES[random(6)]!, 1 + random(3))!);
      const facelets = applied(SOLVED, setup);
      const seen = handsFacelets(facelets, cross);
      expect(handsFacelets(applied(facelets, turns), cross)).toBe(
        applied(seen, toHands(turns, cross)),
      );
      // The centers say where each color is: the sticker in the middle of each face is its own.
      FACES.forEach((face, index) => expect(seen[index * 9 + 4]).toBe(face));
    }
  });

  it('give back the true color of each sticker', () => {
    // A cross on U: the corner that the hands see at the bottom, in front on the right, is UFL's.
    const facelets = applied(SOLVED, moves("F R' D2 L B U"));
    const seen = handsFacelets(facelets, 'U');
    const handsCorner = [29, 26, 15];
    const trueCorner = [6, 18, 38];
    expect(handsCorner.map((index) => trueFace(seen[index] as Face, 'U'))).toEqual(
      trueCorner.map((index) => facelets[index]),
    );
    const letters = (cube: string) => [...cube].sort().join('');
    for (const cross of FACES) {
      const painted = [...handsFacelets(facelets, cross)].map((letter) =>
        trueFace(letter as Face, cross),
      );
      expect(letters(painted.join(''))).toBe(letters(facelets));
    }
  });

  it('see the case as it is in the tables', () => {
    for (const cross of FACES) {
      const item = caseNamed('PLL Ra')!;
      const setup = inverted(item.algorithm).map((move) =>
        moveOf(trueFace(faceOf(move), cross), quartersOf(move))!,
      );
      expect(handsFacelets(applied(SOLVED, setup), cross)).toBe(caseFacelets(item));
      expect(toHands(setup, cross)).toEqual(inverted(item.algorithm));
    }
  });
});
