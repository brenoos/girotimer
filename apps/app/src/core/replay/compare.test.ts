import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

import { readMovesJson, toMovesJson } from '../cube/moves';
import type { SolveMoves, Step, StepId } from '../cube/types';
import {
  averagesOf,
  bestStages,
  COMPARED,
  differenceText,
  newestSteps,
  sharesOf,
  stageBestsSql,
  timeOf,
  type StageBests,
} from './compare';
import { SAMPLE_SCRAMBLE, sampleSolve, solveFrom } from './sample';

/** The sample's steps, some of them with another time (0 is a skip). */
function stepsWith(times: Partial<Record<StepId, number>> = {}): Step[] {
  return sampleSolve().analysis.steps.map((step) => {
    const time = times[step.id];
    if (time === undefined) return step;
    if (time === 0) return { ...step, recognition: 0, execution: 0, to: step.from, case: null };
    return { ...step, recognition: 0, execution: time };
  });
}
/** A solve that could have been stored: what is skipped gives its turns to the cross. */
function stored(times: Partial<Record<StepId, number>> = {}): string {
  const solve = sampleSolve();
  const lengths = solve.analysis.steps.map((step) =>
    times[step.id] === 0 ? 0 : step.to - step.from,
  );
  lengths[0]! += solve.moves.length - lengths.reduce((sum, length) => sum + length, 0);
  let from = 0;
  const steps = stepsWith(times).map((step, index) => {
    const to = from + lengths[index]!;
    const made = { ...step, from, to, turns: Math.min(step.turns, lengths[index]!) };
    from = to;
    return made;
  });
  const duration = steps.reduce((sum, step) => sum + step.recognition + step.execution, 0);
  return toMovesJson({ ...solve, analysis: { ...solve.analysis, steps, duration } });
}
/** One that isn't CFOP. */
const loose = toMovesJson(solveFrom([{ move: 'R', at: 0 }], "R'"));
const row = (movesJson: string | null) => ({ movesJson, scramble: SAMPLE_SCRAMBLE });

describe('the solves compared with', () => {
  it('are the newest that have steps', () => {
    const found = newestSteps([
      row(null),
      row(stored({ oll: 1000 })),
      row('{nothing'),
      row(loose),
      row(stored({ oll: 2000 })),
    ]);
    expect(found.map((steps) => timeOf(steps, 'oll'))).toEqual([1000, 2000]);
  });

  it('are fifty, and nothing is read past the last one', () => {
    let reads = 0;
    const read = (): SolveMoves => {
      reads++;
      return sampleSolve();
    };
    const many = Array.from({ length: 10_000 }, () => row('something'));
    expect(newestSteps(many, COMPARED, read)).toHaveLength(50);
    expect(reads).toBe(50);
    expect(newestSteps(many, 0, read)).toHaveLength(0);
    expect(reads).toBe(50);
  });

  it('are read with their scramble, for an analysis by older rules', () => {
    const old = JSON.parse(stored()) as { analysis: unknown[] };
    old.analysis = [0, '', 55, 10_480];
    expect(newestSteps([row(JSON.stringify(old))])).toHaveLength(1);
    expect(newestSteps([{ movesJson: JSON.stringify(old), scramble: '' }])).toHaveLength(0);
  });
});

describe('the time of a part', () => {
  it('is recognition and execution, and of the first two layers all four pairs', () => {
    const steps = stepsWith();
    expect(timeOf(steps, 'cross')).toBe(1120);
    expect(timeOf(steps, 'pair2')).toBe(1520);
    expect(timeOf(steps, 'f2l')).toBe(5590);
    expect(timeOf(steps, 'oll')).toBe(1350);
    expect(timeOf(steps, 'pll')).toBe(2420);
  });

  it('is nothing when it was skipped, and of the first two layers when all of it was', () => {
    const extended = stepsWith({ pair1: 0, oll: 0 });
    expect(timeOf(extended, 'pair1')).toBeNull();
    expect(timeOf(extended, 'f2l')).toBe(5590 - 1320);
    expect(timeOf(extended, 'oll')).toBeNull();
    expect(timeOf(stepsWith({ pair1: 0, pair2: 0, pair3: 0, pair4: 0 }), 'f2l')).toBeNull();
    // Turns in no time aren't a skip: some cubes lose it.
    const instant = stepsWith().map((step) => ({ ...step, recognition: 0, execution: 0 }));
    expect(timeOf(instant, 'oll')).toBe(0);
  });
});

describe('the averages', () => {
  it('are each part’s, over the solves', () => {
    const solves = [1000, 1100, 1200, 1300, 1500].map((oll) => stepsWith({ oll }));
    expect(averagesOf(solves).oll).toBe(1220);
    expect(averagesOf(solves).f2l).toBe(5590);
    expect(averagesOf(solves).pair3).toBe(1600);
  });

  it('need five solves', () => {
    const four = [1000, 1000, 1000, 1000].map((oll) => stepsWith({ oll }));
    expect(averagesOf(four).oll).toBeNull();
    expect(averagesOf([...four, stepsWith({ oll: 1000 })]).oll).toBe(1000);
    expect(averagesOf([]).cross).toBeNull();
  });

  it('don’t count a skip as a fast one, nor towards the five', () => {
    const solves = [1000, 1000, 1000, 1000, 0].map((oll) => stepsWith({ oll }));
    expect(averagesOf(solves).oll).toBeNull();
    expect(averagesOf(solves).pll).toBe(2420);
    expect(averagesOf([...solves, stepsWith({ oll: 1000 })]).oll).toBe(1000);
  });
});

describe('the difference', () => {
  it('has its sign, and none when there is no difference', () => {
    expect(differenceText(5590, 5200, 2)).toBe('+0.39');
    expect(differenceText(1120, 1420, 2)).toBe('−0.30');
    expect(differenceText(1350, 1350, 2)).toBe('0.00');
    expect(differenceText(1350, 1345.2, 3)).toBe('+0.005');
    expect(differenceText(90_000, 1000, 2)).toBe('+1:29.00');
  });

  it('is of what is on the screen: a time is cut and an average rounded', () => {
    expect(differenceText(1349, 1339.9, 2)).toBe('0.00');
    expect(differenceText(1359, 1344.9, 2)).toBe('+0.01');
  });

  it('is a dash with nothing to compare', () => {
    expect(differenceText(null, 1000, 2)).toBe('–');
    expect(differenceText(1000, null, 2)).toBe('–');
  });
});

describe('the share of the solve', () => {
  it('is in whole percentages that add up to 100', () => {
    expect(sharesOf(stepsWith())).toEqual({ cross: 11, f2l: 53, oll: 13, pll: 23 });
  });

  it('leaves out what was skipped, and the rest still adds up', () => {
    const shares = sharesOf(stepsWith({ oll: 0 }));
    expect(shares.oll).toBeNull();
    expect(shares.cross! + shares.f2l! + shares.pll!).toBe(100);
  });
});

describe('the session’s bests', () => {
  const bests: StageBests = { cross: 1120, f2l: 5000, oll: 1400, pll: null, count: 8 };

  it('are the stages no other solve beat', () => {
    expect(bestStages(stepsWith(), bests)).toEqual(['cross', 'oll']);
    expect(bestStages(stepsWith({ oll: 1401 }), bests)).toEqual(['cross']);
  });

  it('aren’t the first solve’s, nor a skip’s', () => {
    expect(bestStages(stepsWith(), { ...bests, count: 1 })).toEqual([]);
    expect(bestStages(stepsWith({ oll: 0 }), bests)).toEqual(['cross']);
  });

  const read = (rows: (string | null)[]): StageBests => {
    const database = new DatabaseSync(':memory:');
    database.exec('CREATE TABLE solves (moves_json text)');
    const insert = database.prepare('INSERT INTO solves VALUES (?)');
    for (const text of rows) insert.run(text);
    const fields = Object.entries(stageBestsSql('moves_json')).map(
      ([name, sql]) => `${sql} AS ${name}`,
    );
    return { ...database.prepare(`SELECT ${fields.join(', ')} FROM solves`).get() } as StageBests;
  };

  it('come from the database as the app reads them from each solve', () => {
    const rows = [
      stored({ oll: 900, cross: 2000 }),
      stored({ oll: 1500, cross: 1800, pair1: 10 }),
      stored({ pll: 3000 }),
    ];
    const all = rows.map((text) => readMovesJson(text)!.analysis.steps);
    const expected = (stage: 'cross' | 'f2l' | 'oll' | 'pll') =>
      Math.min(...all.map((steps) => timeOf(steps, stage)!));
    expect(read(rows)).toEqual({
      cross: expected('cross'),
      f2l: expected('f2l'),
      oll: expected('oll'),
      pll: expected('pll'),
      count: 3,
    });
    expect(read(rows).oll).toBe(900);
    expect(read(rows).f2l).toBe(4280);
  });

  it('pass over skips, other methods and what can’t be read', () => {
    const rows = [stored({ oll: 0 }), stored({ oll: 1200 }), loose, null, '{broken', '[]', '7'];
    expect(read(rows)).toMatchObject({ oll: 1200, count: 2 });
    // Only the last turn of the last layer: made, but no PLL.
    const lastTurn = stored({ pll: 90 }).replace(/,"Aa"\]\]\}$/, ']]}');
    const steps = readMovesJson(lastTurn)!.analysis.steps;
    expect(steps[6]).toMatchObject({ case: null, execution: 90 });
    expect(timeOf(steps, 'pll')).toBeNull();
    expect(read([lastTurn, stored({ pll: 2500 })]).pll).toBe(2500);
    // A cross of one turn takes no time: it starts it.
    const oneTurn = readMovesJson(stored({ cross: 0 }))!.analysis.steps;
    expect(timeOf(oneTurn, 'cross')).toBeNull();
    expect(read([stored({ cross: 0 }), stored({ cross: 1500 })]).cross).toBe(1500);
    expect(read([loose, null, 'x'])).toEqual({
      cross: null,
      f2l: null,
      oll: null,
      pll: null,
      count: 0,
    });
  });
});
