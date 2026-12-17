import { describe, expect, it } from 'vitest';

import { recognizeOll, recognizePair, recognizePll, SLOTS } from '../cube/cases';
import { crossLength } from '../cube/solver/cross';
import { createSolver } from '../cube/solver/solver';
import { seeded } from '../cube/solver/testing';
import { applied, FACES, parseMoves, SOLVED, turned } from '../cube/state';
import { isDone } from './done';
import { createScrambler, goalOf, shortestFace, SHORTEST_CROSS, type Order } from './scrambler';

const solver = createSolver();
const CROSS: Order = { kind: 'cross', case: null, cross: 'U', length: 'any' };
const pll = (name: string): Order => ({ ...CROSS, kind: 'pll', case: name });

/** A scrambler whose slices are run by hand, one at a time. */
function scramblerOf(timing = () => false, sliceMs = 20) {
  const tasks: { task: () => void; waitMs: number }[] = [];
  const scrambler = createScrambler({
    solver,
    random: seeded(5),
    later: (task, waitMs) => void tasks.push({ task, waitMs }),
    isTiming: timing,
    sliceMs,
  });
  const run = () => {
    const next = tasks.shift();
    next?.task();
    return next;
  };
  /** Goes on until it has nothing to do, or for this many slices. */
  const settle = async (most = 10_000) => {
    let slices = 0;
    while (tasks.length > 0 && slices < most) {
      run();
      slices++;
      await Promise.resolve();
    }
    return slices;
  };
  return { scrambler, tasks, run, settle };
}

describe('a target', () => {
  it.each([
    [{ ...CROSS, kind: 'f2l', case: 'F2L 9' } as Order, 'f2l'],
    [{ ...CROSS, kind: 'oll', case: 'OLL 10' } as Order, 'oll'],
    [pll('PLL T'), 'pll'],
    [{ ...CROSS, kind: 'f2lFull' } as Order, 'f2lFull'],
  ])('is what was asked for, undone, and its scramble leads to it', async (order, kind) => {
    const { scrambler, settle } = scramblerOf();
    const promise = scrambler.take(order);
    await settle();
    const target = await promise;
    expect(applied(SOLVED, target.scramble)).toBe(target.facelets);
    expect(target.shortest).toBeNull();
    expect(goalOf(target)).toEqual({ kind, cross: 'U', facelets: target.facelets });
    expect(isDone(order.kind, target.facelets, 'U')).toBe(false);
    const { facelets } = target;
    if (kind === 'f2l')
      expect(SLOTS.map((slot) => recognizePair(facelets, 'U', slot))).toContain('F2L 9');
    if (kind === 'oll') expect(recognizeOll(facelets, 'U')).toBe('OLL 10');
    if (kind === 'pll') expect(recognizePll(facelets, 'U')).toBe('PLL T');
    if (kind === 'f2lFull') expect(isDone('cross', facelets, 'U')).toBe(true);
  });

  it('of the cross says how long the shortest is, of white or of any color', async () => {
    const { scrambler, settle } = scramblerOf();
    const white = scrambler.take({ ...CROSS, length: 6 });
    const any = scrambler.take({ ...CROSS, cross: 'any', length: 'upTo5' });
    await settle();
    const first = await white;
    expect(first.shortest).toBe(6);
    expect(first.face).toBe('U');
    expect(goalOf(first).cross).toBe('U');
    const second = await any;
    expect(second.shortest).toBe(
      Math.min(...FACES.map((face) => crossLength(second.facelets, face))),
    );
    expect(crossLength(second.facelets, second.face)).toBe(second.shortest);
    expect(goalOf(second).cross).toBe('any');
  });

  it('is never a cross that takes no time', async () => {
    const { scrambler, settle } = scramblerOf();
    const order: Order = { ...CROSS, cross: 'any', length: 'upTo5' };
    for (let time = 0; time < 120; time++) {
      const promise = scrambler.take(order);
      await settle();
      expect((await promise).shortest).toBeGreaterThanOrEqual(SHORTEST_CROSS);
    }
  });

  it('leaves one of those for another when it comes', async () => {
    // Every draw 0 gives the cross that is already done.
    const after = seeded(8);
    let zeros = 38;
    const tasks: (() => void)[] = [];
    const scrambler = createScrambler({
      solver,
      random: () => (zeros-- > 0 ? 0 : after()),
      later: (task) => void tasks.push(task),
      isTiming: () => false,
      sliceMs: 20,
    });
    const promise = scrambler.take({ ...CROSS, length: 'any' });
    while (tasks.length > 0) tasks.shift()!();
    expect((await promise).shortest).toBeGreaterThanOrEqual(SHORTEST_CROSS);
  });

  it('has the face with the shortest cross, the first of two alike', () => {
    expect(shortestFace(SOLVED, 'any')).toEqual({ face: 'U', length: 0 });
    const turnedUp = applied(SOLVED, parseMoves('U R F')!);
    const { face, length } = shortestFace(turnedUp, 'any');
    const lengths = FACES.map((each) => crossLength(turnedUp, each));
    expect(length).toBe(Math.min(...lengths));
    expect(face).toBe(FACES[lengths.indexOf(length)]);
    expect(shortestFace(turnedUp, 'R').face).toBe('R');
  });
});

describe('what is made ahead', () => {
  it('is there at once when it is asked for, and only once', async () => {
    const { scrambler, tasks, settle } = scramblerOf();
    scrambler.ahead(pll('PLL T'));
    await settle();
    let first: unknown = null;
    void scrambler.take(pll('PLL T')).then((target) => (first = target));
    expect(tasks).toHaveLength(0);
    await Promise.resolve();
    expect(first).not.toBeNull();
    void scrambler.take(pll('PLL T'));
    expect(tasks).toHaveLength(1);
  });

  it('is not made twice', async () => {
    const { scrambler, tasks, settle } = scramblerOf();
    scrambler.ahead(pll('PLL T'));
    scrambler.ahead(pll('PLL T'));
    await settle();
    scrambler.ahead(pll('PLL T'));
    expect(tasks).toHaveLength(0);
  });

  it('of another order is another', async () => {
    const { scrambler, settle } = scramblerOf();
    scrambler.ahead(pll('PLL T'));
    scrambler.ahead({ ...CROSS, length: 6 });
    scrambler.ahead({ ...CROSS, length: 'from7' });
    await settle();
    const all = Promise.all([
      scrambler.take({ ...CROSS, length: 'from7' }),
      scrambler.take({ ...CROSS, length: 6 }),
      scrambler.take(pll('PLL T')),
    ]);
    const [long, six, named] = await all;
    expect(long.shortest).toBeGreaterThan(6);
    expect(six.shortest).toBe(6);
    expect(named.order.case).toBe('PLL T');
  });

  it('waits while a time is being made', async () => {
    let timing = true;
    const { scrambler, run, tasks } = scramblerOf(() => timing);
    scrambler.ahead(pll('PLL T'));
    run();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.waitMs).toBeGreaterThan(100);
    timing = false;
    run();
    expect(tasks.every(({ waitMs }) => waitMs === 0)).toBe(true);
  });

  it('does not keep them without end', async () => {
    const { scrambler, tasks, settle } = scramblerOf();
    const names = ['PLL T', 'PLL Y', 'PLL F', 'PLL H', 'PLL Z', 'PLL V'];
    for (const name of names) scrambler.ahead(pll(name));
    await settle();
    void scrambler.take(pll('PLL V'));
    expect(tasks).toHaveLength(0);
    void scrambler.take(pll('PLL T'));
    expect(tasks).toHaveLength(1);
  });
});

describe('who waits', () => {
  it('comes before what is made ahead, even while a time is made', async () => {
    const { scrambler, settle, tasks } = scramblerOf(() => true);
    scrambler.ahead(pll('PLL Y'));
    const promise = scrambler.take(pll('PLL T'));
    let got = false;
    void promise.then(() => (got = true));
    for (let slice = 0; slice < 2000 && !got; slice++) {
      tasks.shift()?.task();
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(got).toBe(true);
    await settle(3);
    expect(tasks.length).toBe(1);
  });

  it('for what is already being made does not begin again', async () => {
    const { scrambler, settle, tasks } = scramblerOf(() => true);
    scrambler.ahead(pll('PLL T'));
    let got: string | null = null;
    void scrambler.take(pll('PLL T')).then(({ order }) => (got = order.case));
    await settle(2000);
    await Promise.resolve();
    expect(got).toBe('PLL T');
    // And nothing was left for later.
    expect(tasks).toHaveLength(0);
    void scrambler.take(pll('PLL T'));
    expect(tasks).toHaveLength(1);
  });

  it('twice for the same gets two', async () => {
    const { scrambler, settle } = scramblerOf();
    const both = Promise.all([scrambler.take(pll('PLL T')), scrambler.take(pll('PLL T'))]);
    await settle();
    const [first, second] = await both;
    expect(first.scramble).not.toEqual(second.scramble);
  });
});

describe('the way there', () => {
  it('is the scramble itself, from a solved cube', async () => {
    const { scrambler, settle } = scramblerOf();
    const promise = scrambler.take(pll('PLL T'));
    await settle();
    const target = await promise;
    expect(await scrambler.wayTo(target, SOLVED)).toBe(target.scramble);
  });

  it('leads there from anywhere, and is none from what is not a cube', async () => {
    const { scrambler, settle } = scramblerOf();
    const promise = scrambler.take(pll('PLL T'));
    await settle();
    const target = await promise;
    const from = turned(applied(SOLVED, parseMoves("R U F' D2 L")!), 'B');
    const asked = scrambler.wayTo(target, from);
    await settle();
    expect(applied(from, (await asked)!)).toBe(target.facelets);
    const impossible = [...SOLVED];
    [impossible[7], impossible[19]] = [impossible[19]!, impossible[7]!];
    const never = scrambler.wayTo(target, impossible.join(''));
    await settle();
    expect(await never).toBeNull();
  });
});

describe('the tables', () => {
  it('are made in slices', async () => {
    const fresh = createSolver();
    let slices = 0;
    const tasks: (() => void)[] = [];
    const scrambler = createScrambler({
      solver: fresh,
      random: seeded(1),
      later: (task) => void tasks.push(task),
      isTiming: () => false,
      sliceMs: 1,
    });
    scrambler.prepare();
    while (tasks.length > 0) {
      tasks.shift()!();
      slices++;
    }
    expect(slices).toBeGreaterThan(5);
    expect(fresh.prepare(0)).toBe(true);
  });
});
