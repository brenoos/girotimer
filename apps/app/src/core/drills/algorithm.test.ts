import { describe, expect, it } from 'vitest';

import { analyze } from '../cube/analysis';
import { casesOf, caseNamed } from '../cube/cases';
import { toHands } from '../cube/moves';
import { AROUND, rotatedMoves } from '../cube/solver/rotation';
import { applied, inverted, parseMoves, SOLVED, type Face, type Move } from '../cube/state';
import type { SolveMoves } from '../cube/types';
import { algorithmsOf, usualAlgorithm } from './algorithm';

const moves = (text: string) => parseMoves(text)!;

/** A solve whose hands turn `parts`, with the cross on a face. */
function solveOf(parts: readonly (readonly Move[])[], cross: Face = 'U') {
  const made = toHandsBack(parts.flat(), cross);
  const scramble = inverted(made);
  const timed = made.map((move, index) => ({ move, at: index * 100 }));
  const analysis = analyze(applied(SOLVED, scramble), timed);
  return { solve: { version: 1, device: 'gan', moves: timed, analysis } as SolveMoves, scramble };
}
/** From the hands to the cube. */
function toHandsBack(made: readonly Move[], cross: Face): Move[] {
  return made.map((move) => {
    const found = moves("U R F D L B U' R' F' D' L' B' U2 R2 F2 D2 L2 B2").find(
      (each) => toHands([each], cross)[0] === move,
    );
    return found!;
  });
}
const CROSS = moves("F' U' B2 R D F'");
const PAIRS = [moves("R U R'"), moves("U L' U L"), moves("U2 R' U' R"), moves("U L U' L'")];
const spun = (made: readonly Move[], quarters: number) => rotatedMoves(made, AROUND[quarters]!);

describe('what someone does on a case of the last layer', () => {
  const PLL = caseNamed('PLL Jb')!;

  it.each([0, 1, 2, 3])('is told as the case is drawn, held %i quarters around', (quarters) => {
    for (const cross of ['U', 'F'] as const) {
      const algorithm = spun(PLL.algorithm, quarters);
      const { solve, scramble } = solveOf(
        [CROSS, ...PAIRS, caseNamed('OLL 33')!.algorithm, algorithm],
        cross,
      );
      expect(algorithmsOf(solve, scramble, 'PLL Jb')).toEqual([[...PLL.algorithm]]);
    }
  });

  it('leaves out the turns that bring it round', () => {
    const algorithm = [...moves("U'"), ...PLL.algorithm, ...moves('U2')];
    const { solve, scramble } = solveOf([
      CROSS,
      ...PAIRS,
      caseNamed('OLL 33')!.algorithm,
      algorithm,
    ]);
    expect(algorithmsOf(solve, scramble, 'PLL Jb')).toEqual([[...PLL.algorithm]]);
  });

  it('is told for every orientation too', () => {
    for (const name of ['OLL 33', 'OLL 10', 'OLL 45']) {
      const item = caseNamed(name)!;
      const { solve, scramble } = solveOf([
        CROSS,
        ...PAIRS,
        [...moves('U'), ...spun(item.algorithm, 1)],
        PLL.algorithm,
      ]);
      const step = solve.analysis.steps[5]!;
      expect(step.case).toBe(name);
      const [algorithm] = algorithmsOf(solve, scramble, name);
      expect(algorithm).toHaveLength(item.algorithm.length);
      // However it was held, it does what the table's does.
      const start = applied(SOLVED, inverted(item.algorithm));
      expect(
        ['', 'U', 'U2', "U'"].some((turn) => {
          const end = applied(start, [...algorithm!, ...moves(turn)]);
          return [...end.slice(0, 9)].every((letter) => letter === 'U');
        }),
      ).toBe(true);
    }
  });

  it('joins the quarters of a half turn', () => {
    const algorithm = PLL.algorithm.flatMap((move) =>
      move.endsWith('2') ? ([move[0], move[0]] as Move[]) : [move],
    );
    const { solve, scramble } = solveOf([
      CROSS,
      ...PAIRS,
      caseNamed('OLL 33')!.algorithm,
      algorithm,
    ]);
    expect(algorithmsOf(solve, scramble, 'PLL Jb')).toEqual([[...PLL.algorithm]]);
  });

  it('is none of a case that was not met', () => {
    const { solve, scramble } = solveOf([
      CROSS,
      ...PAIRS,
      caseNamed('OLL 33')!.algorithm,
      PLL.algorithm,
    ]);
    expect(algorithmsOf(solve, scramble, 'PLL T')).toEqual([]);
    expect(algorithmsOf(solve, scramble, 'nothing')).toEqual([]);
  });
});

describe('what someone does on a pair', () => {
  it.each([0, 1, 2, 3])(
    'is told with its slot at the front right, %i quarters around',
    (quarters) => {
      const item = caseNamed('F2L 9')!;
      const others = [moves("R U R'"), moves("U L' U L"), moves("U2 R' U' R"), moves("U L U' L'")];
      // The pair in question is the last one, in the slot that the rotation says.
      const { solve, scramble } = solveOf([
        CROSS,
        ...others.map((pair) => spun(pair, quarters)),
        spun(item.algorithm, quarters),
        caseNamed('OLL 33')!.algorithm,
        caseNamed('PLL Jb')!.algorithm,
      ]);
      const step = solve.analysis.steps.find((each) => each.case === 'F2L 9');
      expect(step).toBeDefined();
      expect(algorithmsOf(solve, scramble, 'F2L 9')).toContainEqual([...item.algorithm]);
    },
  );
});

describe('the usual one', () => {
  const first = moves("R U R'");
  const second = moves("L' U' L");

  it('is the one made most times', () => {
    expect(usualAlgorithm([first, second, [...second]])).toEqual(second);
    expect(usualAlgorithm([first, second, first])).toEqual(first);
  });

  it('is the newest of two alike', () => {
    expect(usualAlgorithm([first, second])).toEqual(first);
    expect(usualAlgorithm([])).toBeNull();
  });
});

describe('every case of the last layer', () => {
  it('is told as its own algorithm when that is what was made', () => {
    for (const item of casesOf('pll')) {
      const { solve, scramble } = solveOf([
        CROSS,
        ...PAIRS,
        caseNamed('OLL 33')!.algorithm,
        item.algorithm,
      ]);
      expect([item.name, algorithmsOf(solve, scramble, item.name)]).toEqual([
        item.name,
        [
          [...item.algorithm].filter(
            (move, index, all) => !(move[0] === 'U' && (index === 0 || index === all.length - 1)),
          ),
        ],
      ]);
    }
  });
});
