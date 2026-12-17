import { describe, expect, it } from 'vitest';

import { analyze } from '../cube/analysis';
import { casesOf } from '../cube/cases';
import { toMovesJson } from '../cube/moves';
import { applied, inverted, parseMoves, SOLVED } from '../cube/state';
import { STAGES, STEP_IDS, type Analysis, type Stage, type Step } from '../cube/types';
import {
  evolutionOf,
  MEAN_SIZE,
  RANGES,
  readStagedSolve,
  slowestCases,
  solvesIn,
  solvesNeeded,
  stagedSolve,
  summarize,
  type StagedSolve,
} from './stages';

let seed = 1;
function random(limit: number): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return Math.floor((seed / 4294967296) * limit);
}
const oneOf = <Item>(items: readonly Item[]): Item => items[random(items.length)]!;

type Parts = [recognition: number, execution: number, moves: number, name?: string | null][];

/** An analysis from its seven steps: pause, turning, how many turns and the case. */
function analysisOf(parts: Parts): Analysis {
  let from = 0;
  const steps = parts.map(([recognition, execution, moves, name = null], index): Step => {
    const step = { recognition, execution, from, to: from + moves, turns: moves, case: name };
    from += moves;
    return { id: STEP_IDS[index]!, ...step };
  });
  const duration = parts.reduce(
    (sum, [recognition, execution]) => sum + recognition + execution,
    0,
  );
  return { version: 1, cross: 'D', steps, turns: from, duration };
}

const solveOf = (parts: Parts): StagedSolve => stagedSolve(analysisOf(parts))!;

/** A plain solve: 1 s of cross, 4 s of pairs, 1.5 s of OLL and 2 s of PLL. */
const plain = (): Parts => [
  [0, 1000, 6],
  [300, 700, 7, 'F2L 1'],
  [300, 700, 7, 'F2L 2'],
  [300, 700, 7, 'F2L 3'],
  [300, 700, 7, 'F2L 4'],
  [500, 1000, 9, 'OLL 33'],
  [700, 1300, 14, 'PLL T'],
];
const changed = (...changes: [step: number, part: Parts[number]][]): StagedSolve => {
  const parts = plain();
  for (const [step, part] of changes) parts[step] = part;
  return solveOf(parts);
};
const NOTHING: Parts[number] = [0, 0, 0];

const OLLS = ['OLL 1', 'OLL 2', 'OLL 21', 'OLL 33', 'OLL 45'];
const PLLS = ['PLL Aa', 'PLL H', 'PLL T', 'PLL Y'];

/** Any solve: now and then with a pair, a stage or the turns of the PLL missing. */
function anySolve(): Parts {
  const time = () => 50 + random(2000);
  const step = (name: string): Parts[number] => [time(), time(), 1 + random(15), name];
  const parts: Parts = [
    random(40) === 0 ? NOTHING : [0, time(), 1 + random(9)],
    random(15) === 0 ? NOTHING : step('F2L 1'),
    step('F2L 2'),
    step('F2L 3'),
    step('F2L 4'),
    random(8) === 0 ? NOTHING : step(oneOf(OLLS)),
    random(8) === 0
      ? random(2) === 0
        ? NOTHING
        : [time(), random(300), 1, null]
      : step(oneOf(PLLS)),
  ];
  return parts;
}

// The same figures from the parts, worked out another way.
const STEPS_OF: Record<Stage, number[]> = { cross: [0], f2l: [1, 2, 3, 4], oll: [5], pll: [6] };
const add = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0);
const stageTime = (parts: Parts, stage: Stage) =>
  add(STEPS_OF[stage].flatMap((index) => [parts[index]![0], parts[index]![1]]));
const wasMade = (parts: Parts, stage: Stage) =>
  stage === 'pll'
    ? typeof parts[6]![3] === 'string'
    : STEPS_OF[stage].some((index) => parts[index]![2] > 0);
/** How many of the values are at least a share of them, without sorting. */
const rank = (values: readonly number[], share: number) =>
  Math.min(
    ...values.filter(
      (value) => values.filter((other) => other <= value).length >= share * values.length - 1e-9,
    ),
  );

describe('a solve by its stages', () => {
  it('adds the four pairs up', () => {
    const solve = changed();
    expect(solve.times).toEqual({ cross: 1000, f2l: 4000, oll: 1500, pll: 2000 });
    expect(solve.duration).toBe(8500);
    expect(solve.skipped).toEqual({ cross: false, f2l: false, oll: false, pll: false });
    expect(solve.cases).toEqual({ oll: 'OLL 33', pll: 'PLL T' });
    expect(solve.turns).toBe(57);
  });

  it('is null for a solve that was not read as CFOP', () => {
    expect(stagedSolve({ ...analysisOf(plain()), cross: null, steps: [] })).toBeNull();
  });

  it('knows what was skipped: nothing to turn in any of its steps', () => {
    expect(changed([5, NOTHING]).skipped.oll).toBe(true);
    expect(changed([6, NOTHING]).skipped.pll).toBe(true);
    expect(changed([0, NOTHING]).skipped.cross).toBe(true);
    // One pair done with the cross is still a first two layers.
    expect(changed([1, NOTHING]).skipped.f2l).toBe(false);
    expect(changed([4, NOTHING]).skipped.f2l).toBe(false);
    const layers = changed([1, NOTHING], [2, NOTHING], [3, NOTHING], [4, NOTHING]);
    expect(layers.skipped.f2l).toBe(true);
    // A pair of one turn was made, however little its time.
    const quick: Parts[number] = [0, 0, 1];
    expect(changed([1, quick], [2, NOTHING], [3, NOTHING], [4, NOTHING]).skipped.f2l).toBe(false);
  });

  it('takes a cross of one turn, which starts the time and so takes none, as skipped', () => {
    const solve = changed([0, [0, 0, 1]]);
    expect(solve.skipped.cross).toBe(true);
    expect(summarize([solve, changed()])!.stages[0]!.best).toBe(1000);
    expect(changed([0, [0, 80, 2]]).skipped.cross).toBe(false);
  });

  it('takes the last turn of the last layer alone as a skipped PLL, and keeps its time', () => {
    const solve = changed([6, [200, 0, 1, null]]);
    expect(solve.skipped.pll).toBe(true);
    expect(solve.times.pll).toBe(200);
    expect(solve.duration).toBe(6700);
  });
});

describe('a stored solve', () => {
  const pll = casesOf('pll').find(({ name }) => name === 'PLL T')!.algorithm;
  const oll = casesOf('oll').find(({ name }) => name === 'OLL 27')!.algorithm;
  const pairs = ["U R U' R'", "U' L' U' L", "U B U' B'", "U' F' U' F"];
  const solution = [
    ...parseMoves("F R D' L2 B")!,
    ...pairs.flatMap((text) => parseMoves(text)!),
    ...oll,
    ...pll,
  ];
  const scramble = inverted(solution);
  const moves = solution.map((move, index) => ({ move, at: index * 150 }));
  const analysis = analyze(applied(SOLVED, scramble), moves);
  const movesJson = toMovesJson({ version: 1, device: 'gan', moves, analysis });

  it('gives its stages', () => {
    expect(analysis.steps).toHaveLength(7);
    const solve = readStagedSolve({ movesJson, penalty: 'none', scramble: scramble.join(' ') });
    expect(solve).toEqual(stagedSolve(analysis));
    expect(solve!.cases).toEqual({ oll: 'OLL 27', pll: 'PLL T' });
    expect(add(STAGES.map((stage) => solve!.times[stage]))).toBe(150 * (solution.length - 1));
  });

  it('counts the time of the turns of a +2, without the two seconds', () => {
    expect(readStagedSolve({ movesJson, penalty: 'plus2' })).toEqual(stagedSolve(analysis));
  });

  it('gives none when it is a DNF', () => {
    expect(readStagedSolve({ movesJson, penalty: 'dnf' })).toBeNull();
  });

  it('gives none without turns, with turns that cannot be read, or when it was not CFOP', () => {
    expect(readStagedSolve({ movesJson: null, penalty: 'none' })).toBeNull();
    expect(readStagedSolve({ movesJson: '{"version":9}', penalty: 'none' })).toBeNull();
    const turns = moves.slice(0, 20);
    const other = analyze(SOLVED, turns);
    expect(other.steps).toEqual([]);
    const text = toMovesJson({ version: 1, device: 'qiyi', moves: turns, analysis: other });
    expect(readStagedSolve({ movesJson: text, penalty: 'none' })).toBeNull();
  });
});

describe('a range', () => {
  const solves = Array.from({ length: 70 }, () => changed());

  it('takes the last solves, or all', () => {
    expect(solvesIn(solves, 12)).toEqual(solves.slice(58));
    expect(solvesIn(solves, 50)[0]).toBe(solves[20]);
    expect(solvesIn(solves, 'all')).toHaveLength(70);
    expect(solvesIn(solves.slice(0, 5), 12)).toHaveLength(5);
  });

  it('needs the solves the mean at its start takes', () => {
    expect(RANGES.map(solvesNeeded)).toEqual([23, 61, Infinity]);
    for (const range of [12, 50] as const) {
      const known = solves.map((solve, index) => ({
        ...solve,
        times: { ...solve.times, oll: index * 10 },
      }));
      const tail = known.slice(-solvesNeeded(range));
      const all = evolutionOf(known, 'oll', range).means;
      expect(evolutionOf(tail, 'oll', range).means).toEqual(all);
      expect(evolutionOf(tail.slice(1), 'oll', range).means).not.toEqual(all);
    }
  });
});

describe('what the solves say', () => {
  it('is null without any', () => {
    expect(summarize([])).toBeNull();
  });

  it('is the solve itself when there is one', () => {
    const summary = summarize([changed()])!;
    expect(summary).toMatchObject({ count: 1, mean: 8500, pauses: 2400, turns: 57 });
    expect(summary.stages.map(({ mean, best }) => [mean, best])).toEqual([
      [1000, 1000],
      [4000, 4000],
      [1500, 1500],
      [2000, 2000],
    ]);
    expect(summary.stages[1]!.spread).toEqual({
      low: 4000,
      lower: 4000,
      median: 4000,
      upper: 4000,
      high: 4000,
    });
    expect(summary.stages.map(({ percentage }) => percentage)).toEqual([12, 47, 18, 23]);
    expect(summary.turnsPerSecond).toBeCloseTo(57 / 8.5, 10);
    expect(summary.pausePercentage).toBe(28);
    expect(summary.longestPause).toBe('pll');
  });

  it('counts a skip as nothing in the means, and not as a best nor in the spread', () => {
    const solves = [changed(), changed([5, NOTHING]), changed([5, [400, 800, 9, 'OLL 27']])];
    const oll = summarize(solves)!.stages[2]!;
    expect(oll.mean).toBe((1500 + 0 + 1200) / 3);
    expect(oll.best).toBe(1200);
    expect(oll.spread).toMatchObject({ low: 1200, high: 1500 });
  });

  it('counts the time of a last turn alone in the means, and not as a best', () => {
    const pll = summarize([changed(), changed([6, [150, 50, 1, null]])])!.stages[3]!;
    expect(pll.mean).toBe(1100);
    expect(pll.best).toBe(2000);
    expect(pll.spread!.low).toBe(2000);
  });

  it('has no best nor spread of a stage that was always skipped', () => {
    const oll = summarize([changed([5, NOTHING]), changed([5, NOTHING])])!.stages[2]!;
    expect(oll).toMatchObject({ mean: 0, percentage: 0, best: null, spread: null });
  });

  it('has no longest pause when there are none', () => {
    const still = plain().map(([, execution, moves, name]): Parts[number] => {
      return [0, execution, moves, name];
    });
    const summary = summarize([solveOf(still)])!;
    expect(summary).toMatchObject({ longestPause: null, pauses: 0, pausePercentage: 0 });
  });

  it('says nothing strange of a solve that took no time', () => {
    const summary = summarize([solveOf(plain().map(([, , moves]) => [0, 0, moves, 'PLL H']))])!;
    expect(summary).toMatchObject({ mean: 0, pausePercentage: 0, turnsPerSecond: 0 });
    expect(summary.stages.map(({ percentage }) => percentage)).toEqual([0, 0, 0, 0]);
  });

  it('is what the solves add up to, over thousands of them', () => {
    seed = 21;
    for (let round = 0; round < 60; round++) {
      const all = Array.from({ length: 1 + random(round < 50 ? 60 : 300) }, anySolve);
      const solves = all.map(solveOf);
      for (const range of RANGES) {
        const parts = range === 'all' ? all : all.slice(Math.max(0, all.length - range));
        const summary = summarize(solvesIn(solves, range))!;
        const count = parts.length;
        expect(summary.count).toBe(count);
        const totals = parts.map((each) => add(each.flatMap((part) => [part[0], part[1]])));
        expect(summary.mean).toBeCloseTo(add(totals) / count, 6);

        for (const stage of STAGES) {
          const found = summary.stages.find((each) => each.stage === stage)!;
          expect(found.mean).toBeCloseTo(
            add(parts.map((each) => stageTime(each, stage))) / count,
            6,
          );
          const made = parts
            .filter((each) => wasMade(each, stage))
            .map((each) => stageTime(each, stage));
          expect(found.best).toBe(made.length > 0 ? Math.min(...made) : null);
          if (made.length === 0) expect(found.spread).toBeNull();
          else {
            expect(found.spread).toEqual({
              low: rank(made, 0.1),
              lower: rank(made, 0.25),
              median: rank(made, 0.5),
              upper: rank(made, 0.75),
              high: rank(made, 0.9),
            });
          }
          const exact = (found.mean / summary.mean) * 100;
          expect(Math.abs(found.percentage - exact)).toBeLessThan(1);
        }
        expect(add(summary.stages.map(({ percentage }) => percentage))).toBe(100);

        STEP_IDS.forEach((step, index) => {
          const found = summary.steps[index]!;
          expect(found.step).toBe(step);
          const meanOf = (which: 0 | 1) => add(parts.map((each) => each[index]![which])) / count;
          expect(found.recognition).toBeCloseTo(meanOf(0), 6);
          expect(found.execution).toBeCloseTo(meanOf(1), 6);
        });
        // Nothing is lost between the steps, the stages and the total.
        const steps = summary.steps.map(({ recognition, execution }) => recognition + execution);
        for (const { stage, mean } of summary.stages) {
          expect(add(STEPS_OF[stage].map((index) => steps[index]!))).toBeCloseTo(mean, 6);
        }
        expect(add(summary.stages.map(({ mean }) => mean))).toBeCloseTo(summary.mean, 6);

        const pauses = parts.map((each) => add(each.map((part) => part[0])));
        expect(summary.pauses).toBeCloseTo(add(pauses) / count, 6);
        const share = (add(pauses) / add(totals)) * 100;
        expect(Math.abs(summary.pausePercentage - share)).toBeLessThanOrEqual(0.5 + 1e-9);
        const longest = Math.max(...summary.steps.map(({ recognition }) => recognition));
        const named = summary.steps.find(({ step }) => step === summary.longestPause);
        expect(named?.recognition).toBe(longest);
        const turns = parts.map((each) => add(each.map((part) => part[2])));
        expect(summary.turns).toBeCloseTo(add(turns) / count, 6);
        const speeds = turns.map((value, index) => value / (totals[index]! / 1000));
        expect(summary.turnsPerSecond).toBeCloseTo(add(speeds) / count, 6);
      }
    }
  });

  it('does not change the solves it is given', () => {
    const solves = [changed(), changed([5, NOTHING]), changed([0, [0, 400, 5]])];
    const before = JSON.stringify(solves);
    summarize(solves);
    evolutionOf(solves, 'oll', 12);
    slowestCases(solves, 3);
    expect(JSON.stringify(solves)).toBe(before);
  });
});

describe('the evolution of a stage', () => {
  it('has a mean only from the twelfth solve on', () => {
    const eleven = Array.from({ length: MEAN_SIZE - 1 }, () => changed());
    expect(evolutionOf(eleven, 'f2l', 50).means.every((mean) => mean === null)).toBe(true);
    const twelve = evolutionOf([...eleven, changed()], 'f2l', 50);
    expect(twelve.means.slice(-2)).toEqual([null, 4000]);
    expect(evolutionOf([changed()], 'oll', 12)).toEqual({
      values: [1500],
      means: [null],
      first: 1,
    });
    expect(evolutionOf([], 'oll', 'all')).toEqual({ values: [], means: [], first: 1 });
  });

  it('leaves a gap where the stage was skipped, and counts it in the mean', () => {
    const solves = Array.from({ length: 12 }, (_, index) =>
      index === 4 ? changed([5, NOTHING]) : changed(),
    );
    const { values, means } = evolutionOf(solves, 'oll', 'all');
    expect(values[4]).toBeNull();
    expect(values[5]).toBe(1500);
    expect(means[11]).toBe((11 * 1500) / 12);
  });

  it('ends, over the last twelve, on the mean of the table', () => {
    seed = 22;
    const solves = Array.from({ length: 40 }, () => solveOf(anySolve()));
    const summary = summarize(solvesIn(solves, 12))!;
    for (const { stage, mean } of summary.stages) {
      expect(evolutionOf(solves, stage, 12).means[11]).toBeCloseTo(mean, 6);
    }
  });

  it('is each solve and the mean of the twelve up to it, over thousands of them', () => {
    seed = 23;
    for (let round = 0; round < 40; round++) {
      const all = Array.from({ length: 1 + random(250) }, anySolve);
      const solves = all.map(solveOf);
      for (const range of RANGES) {
        for (const stage of STAGES) {
          const { values, means, first } = evolutionOf(solves, stage, range);
          const count = range === 'all' ? all.length : Math.min(range, all.length);
          expect(first).toBe(all.length - count + 1);
          expect(values).toHaveLength(count);
          expect(means).toHaveLength(count);
          values.forEach((value, place) => {
            const index = first - 1 + place;
            const made = wasMade(all[index]!, stage);
            expect(value).toBe(made ? stageTime(all[index]!, stage) : null);
            const window = all.slice(Math.max(0, index - 11), index + 1);
            const mean = add(window.map((parts) => stageTime(parts, stage))) / window.length;
            if (window.length < 12) expect(means[place]).toBeNull();
            else expect(means[place]).toBeCloseTo(mean, 6);
          });
        }
      }
    }
  });
});

describe('the slowest cases', () => {
  const oll = (name: string, time: number) => changed([5, [0, time, 8, name]], [6, NOTHING]);
  const pll = (name: string, time: number) => changed([5, NOTHING], [6, [0, time, 8, name]]);

  it('are of OLL and PLL, by mean time, the slowest first', () => {
    const solves = [1, 2, 3].flatMap((extra) => [
      oll('OLL 1', 1000 + extra),
      oll('OLL 2', 3000 + extra),
      pll('PLL T', 2000 + extra),
      pll('PLL H', 500 + extra),
    ]);
    expect(slowestCases(solves, 3)).toEqual([
      { name: 'OLL 2', count: 3, mean: 3002 },
      { name: 'PLL T', count: 3, mean: 2002 },
      { name: 'OLL 1', count: 3, mean: 1002 },
    ]);
  });

  it('met fewer than three times come after all the others', () => {
    const solves = [
      ...[1, 2, 3].map(() => oll('OLL 1', 1000)),
      ...[1, 2].map(() => oll('OLL 2', 9000)),
      pll('PLL T', 8000),
    ];
    expect(slowestCases(solves, 5).map(({ name }) => name)).toEqual(['OLL 1', 'OLL 2', 'PLL T']);
    expect(slowestCases(solves, 1)).toEqual([{ name: 'OLL 1', count: 3, mean: 1000 }]);
  });

  it('are none for what was skipped or not recognized', () => {
    expect(slowestCases([changed([5, NOTHING], [6, NOTHING])], 3)).toEqual([]);
    expect(slowestCases([changed([5, NOTHING], [6, [300, 0, 1, null]])], 3)).toEqual([]);
    // An OLL that isn't in the tables is a time, and no case.
    expect(slowestCases([changed([5, [500, 900, 9, null]], [6, NOTHING])], 3)).toEqual([]);
    expect(slowestCases([], 3)).toEqual([]);
  });

  it('never have the pairs among them', () => {
    expect(slowestCases([changed()], 9).map(({ name }) => name)).toEqual(['PLL T', 'OLL 33']);
  });

  it('are the means of each, over thousands of solves', () => {
    seed = 24;
    for (let round = 0; round < 60; round++) {
      const all = Array.from({ length: 1 + random(150) }, anySolve);
      const expected = [...OLLS, ...PLLS]
        .map((name) => {
          const times = all
            .filter((parts) => parts[5]![3] === name || parts[6]![3] === name)
            .map((parts) => stageTime(parts, name.startsWith('OLL') ? 'oll' : 'pll'));
          return { name, count: times.length, mean: add(times) / times.length };
        })
        .filter(({ count }) => count > 0);
      const often = expected.filter(({ count }) => count >= 3);
      const seldom = expected.filter(({ count }) => count < 3);
      const slowest = (cases: typeof expected) =>
        [...cases].sort((first, second) => second.mean - first.mean);
      const order = [...slowest(often), ...slowest(seldom)];
      const found = slowestCases(all.map(solveOf), 99);
      expect(found.map(({ name, count }) => [name, count])).toEqual(
        order.map(({ name, count }) => [name, count]),
      );
      found.forEach(({ mean }, index) => expect(mean).toBeCloseTo(order[index]!.mean, 6));
    }
  });
});
