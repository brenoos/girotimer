import { describe, expect, it } from 'vitest';

import { analyze } from '../cube/analysis';
import { caseNamed, casesOf } from '../cube/cases';
import { toHands } from '../cube/moves';
import { crossLength } from '../cube/solver/cross';
import { applied, inverted, parseMoves, SOLVED, type Move } from '../cube/state';
import type { SolveMoves, TimedMove } from '../cube/types';
import {
  crossFigures,
  entriesOf,
  listedCases,
  untrainedNames,
  slowestNames,
  statisticsOf,
  triesOf,
  type Try,
} from './records';

const one = (patch: Partial<Try> = {}): Try => ({
  kind: 'pll',
  case: 'PLL T',
  timeMs: 2000,
  recognitionMs: 500,
  turns: 14,
  shortest: null,
  createdAt: 0,
  ...patch,
});

/** A solve made of a cross, four pairs, an OLL and a PLL, with the white cross. */
function solveOf(parts: readonly (readonly Move[])[]): { solve: SolveMoves; scramble: string } {
  const hands = parts.flat();
  const moves = toHands(hands, 'U');
  const scramble = inverted(moves);
  const timed: TimedMove[] = moves.map((move, index) => ({ move, at: index * 100 }));
  const analysis = analyze(applied(SOLVED, scramble), timed);
  return {
    solve: { version: 1, device: 'gan', moves: timed, analysis },
    scramble: scramble.join(' '),
  };
}
const moves = (text: string) => parseMoves(text)!;
const PARTS = [
  moves("F' U' B2 R D F'"),
  moves("R U R'"),
  moves("U L' U L"),
  moves("U2 R' U' R"),
  moves("U L U' L'"),
  caseNamed('OLL 33')!.algorithm,
  caseNamed('PLL T')!.algorithm,
];

describe('a solve', () => {
  const { solve, scramble } = solveOf(PARTS);

  it('says its cross, its pairs and its last layer', () => {
    expect(solve.analysis.cross).toBe('U');
    const tries = triesOf(solve, scramble, 77);
    expect(tries.filter(({ kind }) => kind === 'f2l').length).toBeGreaterThan(0);
    const cross = tries.find(({ kind }) => kind === 'cross')!;
    const step = solve.analysis.steps[0]!;
    expect(cross).toEqual({
      kind: 'cross',
      case: null,
      timeMs: step.execution,
      recognitionMs: null,
      turns: step.turns,
      shortest: crossLength(applied(SOLVED, moves(scramble)), 'U'),
      createdAt: 77,
    });
    const pll = tries.find(({ kind }) => kind === 'pll')!;
    const last = solve.analysis.steps[6]!;
    expect(pll).toEqual({
      kind: 'pll',
      case: last.case,
      timeMs: last.recognition + last.execution,
      recognitionMs: last.recognition,
      turns: last.turns,
      shortest: null,
      createdAt: 77,
    });
    const named = solve.analysis.steps.filter((each) => each.case !== null);
    expect(tries).toHaveLength(named.length + 1);
  });

  it('whose scramble cannot be read has no shortest cross', () => {
    for (const unread of [null, '', 'R U ?']) {
      const cross = triesOf(solve, unread, 0).find(({ kind }) => kind === 'cross')!;
      expect(cross.shortest).toBeNull();
    }
  });

  it('that was not read as CFOP says nothing', () => {
    const none = { ...solve, analysis: { ...solve.analysis, cross: null, steps: [] } };
    expect(triesOf(none, scramble, 0)).toEqual([]);
    const unread = { ...solve, analysis: { ...solve.analysis, cross: null } };
    expect(triesOf(unread, scramble, 0)).toEqual([]);
  });

  it('with a case that was not recognized says nothing of that step', () => {
    const { steps } = solve.analysis;
    const unnamed = {
      ...solve,
      analysis: {
        ...solve.analysis,
        steps: steps.map((step) => (step.id === 'oll' ? { ...step, case: null } : step)),
      },
    };
    expect(triesOf(unnamed, scramble, 0)).toHaveLength(triesOf(solve, scramble, 0).length - 1);
  });

  it('that skipped a step says nothing of it', () => {
    const skipped = {
      ...solve,
      analysis: {
        ...solve.analysis,
        steps: solve.analysis.steps.map((step) =>
          step.id === 'oll' ? { ...step, to: step.from, case: 'OLL 33' } : step,
        ),
      },
    };
    expect(triesOf(skipped, scramble, 0).some(({ kind }) => kind === 'oll')).toBe(false);
  });
});

describe('what is known of a case', () => {
  it('is nothing without times', () => {
    expect(statisticsOf([])).toBeNull();
  });

  it('is its mean, its best and every time, oldest first', () => {
    const statistics = statisticsOf([
      one({ timeMs: 3000, createdAt: 2 }),
      one({ timeMs: 1000, createdAt: 1 }),
    ])!;
    expect(statistics).toMatchObject({
      count: 2,
      mean: 2000,
      best: 1000,
      times: [1000, 3000],
      last: 2,
    });
  });

  it('tells looking from turning only by the times that tell them', () => {
    const statistics = statisticsOf([
      one({ timeMs: 3000, recognitionMs: 1000 }),
      one({ timeMs: 2000, recognitionMs: 500 }),
      one({ timeMs: 9000, recognitionMs: null }),
    ])!;
    expect(statistics.recognition).toBe(750);
    expect(statistics.execution).toBe(1750);
    const byHand = statisticsOf([one({ recognitionMs: null })])!;
    expect(byHand.recognition).toBeNull();
    expect(byHand.execution).toBeNull();
  });
});

describe('the list of cases', () => {
  const tries = [
    one({ case: 'PLL T', timeMs: 2000 }),
    one({ case: 'PLL Y', timeMs: 4000 }),
    one({ case: 'PLL Aa', timeMs: 3000 }),
    one({ kind: 'oll', case: 'OLL 2', timeMs: 9000 }),
  ];

  it('has every case of the kind, only with its own times', () => {
    const entries = entriesOf('pll', tries);
    expect(entries.map(({ name }) => name)).toEqual(casesOf('pll').map(({ name }) => name));
    expect(entries.filter(({ statistics }) => statistics).map(({ name }) => name)).toEqual([
      'PLL Aa',
      'PLL T',
      'PLL Y',
    ]);
  });

  it('with a cube goes from the slowest to the fastest, and then those never met', () => {
    const { withSplit, order, entries } = listedCases(entriesOf('pll', tries));
    expect(withSplit).toBe(true);
    expect(order).toBe('slowest');
    expect(entries.slice(0, 4).map(({ name }) => name)).toEqual([
      'PLL Y',
      'PLL Aa',
      'PLL T',
      'PLL Ab',
    ]);
    expect(entries).toHaveLength(21);
  });

  it('by hand is in the order of the tables', () => {
    const byHand = tries.map((each) => ({ ...each, recognitionMs: null }));
    const { withSplit, order, entries } = listedCases(entriesOf('pll', byHand));
    expect(withSplit).toBe(false);
    expect(order).toBe('number');
    expect(entries).toEqual(entriesOf('pll', byHand));
    expect(listedCases(entriesOf('oll', [])).withSplit).toBe(false);
  });

  it('follows the order chosen, those never met last', () => {
    const dated = [
      one({ case: 'PLL T', timeMs: 2000, createdAt: 30 }),
      one({ case: 'PLL Y', timeMs: 4000, createdAt: 10 }),
      one({ case: 'PLL Aa', timeMs: 3000, createdAt: 20 }),
    ].map((each) => ({ ...each, recognitionMs: null }));
    const names = (order: 'number' | 'slowest' | 'recent') =>
      listedCases(entriesOf('pll', dated), order)
        .entries.slice(0, 4)
        .map(({ name }) => name);
    expect(names('recent')).toEqual(['PLL T', 'PLL Aa', 'PLL Y', 'PLL Ab']);
    expect(names('slowest')).toEqual(['PLL Y', 'PLL Aa', 'PLL T', 'PLL Ab']);
    expect(names('number')).toEqual(['PLL Aa', 'PLL Ab', 'PLL E', 'PLL F']);
    // A choice holds with a cube too.
    expect(listedCases(entriesOf('pll', tries), 'number').order).toBe('number');
  });

  it('knows those never met, in the order of the tables', () => {
    const untrained = untrainedNames(entriesOf('pll', tries));
    expect(untrained).toHaveLength(18);
    expect(untrained.slice(0, 3)).toEqual(['PLL Ab', 'PLL E', 'PLL F']);
    expect(untrainedNames(entriesOf('pll', []))).toHaveLength(21);
  });

  it('has the slowest by their mean, only of those known', () => {
    const entries = entriesOf('pll', [...tries, one({ case: 'PLL Y', timeMs: 1000 })]);
    expect(slowestNames(entries, 8)).toEqual(['PLL Aa', 'PLL Y', 'PLL T']);
    expect(slowestNames(entries, 2)).toEqual(['PLL Aa', 'PLL Y']);
    expect(slowestNames(entriesOf('pll', []), 8)).toEqual([]);
  });
});

describe('the crosses', () => {
  const cross = (patch: Partial<Try>) =>
    one({ kind: 'cross', case: null, recognitionMs: null, turns: 7, shortest: 6, ...patch });

  it('are nothing without any', () => {
    expect(crossFigures([one()])).toBeNull();
  });

  it('are told by the length of the shortest way', () => {
    const figures = crossFigures([
      cross({ timeMs: 1400, shortest: 6, turns: 7 }),
      cross({ timeMs: 1000, shortest: 5, turns: 5 }),
      cross({ timeMs: 1600, shortest: 6, turns: 8 }),
      one(),
    ])!;
    expect(figures.mean).toBeCloseTo(4000 / 3);
    expect(figures.turns).toBeCloseTo(20 / 3);
    expect(figures.shortest).toBeCloseTo(17 / 3);
    expect(figures.rows).toEqual([
      { shortest: 5, count: 1, turns: 5, mean: 1000 },
      { shortest: 6, count: 2, turns: 7.5, mean: 1500 },
    ]);
  });

  it('made by hand only count in the mean', () => {
    const figures = crossFigures([
      cross({ timeMs: 1000, shortest: 5, turns: 6 }),
      cross({ timeMs: 3000, turns: null }),
      cross({ timeMs: 2000, shortest: null }),
    ])!;
    expect(figures.mean).toBe(2000);
    expect(figures.turns).toBe(6);
    expect(figures.shortest).toBe(5);
    expect(figures.rows).toHaveLength(1);
    const byHand = crossFigures([cross({ turns: null })])!;
    expect(byHand).toMatchObject({ turns: null, shortest: null, rows: [] });
  });
});
