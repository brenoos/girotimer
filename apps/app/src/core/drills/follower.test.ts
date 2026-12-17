import { describe, expect, it, vi } from 'vitest';

import { caseNamed, setupOf } from '../cube/cases';
import { toHands } from '../cube/moves';
import { applied, inverted, parseMoves, SOLVED, turned, type Move } from '../cube/state';
import { createFollower } from './follower';
import type { Target } from './scrambler';

const moves = (text: string) => parseMoves(text)!;
const targetOf = (name: string): Target => {
  const scramble = toHands(setupOf(caseNamed(name)!), 'U');
  return {
    order: { kind: 'pll', case: name, cross: 'U', length: 'any' },
    scramble,
    facelets: applied(SOLVED, scramble),
    shortest: null,
    face: 'U',
  };
};
const FIRST = targetOf('PLL T');
const SECOND = targetOf('PLL Y');
const solutionOf = ({ scramble }: Target) => inverted(scramble);

/** A follower whose ways are given by hand, and a cube in someone's hands. */
function followerOf() {
  const asked: { target: Target; from: string; answer: (way: readonly Move[] | null) => void }[] =
    [];
  const events = { ready: vi.fn(), start: vi.fn(), done: vi.fn(), next: vi.fn(), lost: vi.fn() };
  let at = 0;
  let cube = SOLVED;
  const follower = createFollower({
    wayTo: (target, from) =>
      new Promise((answer) => asked.push({ target, from, answer: (way) => answer(way) })),
    now: () => at,
  });
  follower.listen(events);
  const turn = (made: readonly Move[], every = 100) => {
    for (const move of made) {
      at += every;
      cube = turned(cube, move);
      follower.hear({ kind: 'move', move, cubeMs: at, heardAt: at, facelets: cube });
    }
  };
  const jump = (facelets: string) => {
    cube = facelets;
    follower.hear({ kind: 'jump', facelets });
  };
  const answer = async (way: readonly Move[] | null) => {
    asked.shift()!.answer(way);
    await Promise.resolve();
    await Promise.resolve();
  };
  const connect = (facelets: string | null = SOLVED) => {
    if (facelets !== null) cube = facelets;
    follower.connect(facelets);
  };
  return { follower, asked, events, turn, jump, answer, connect, pass: (ms: number) => (at += ms) };
}

/** Connected, aimed at the first one, with its way found. */
async function setting() {
  const kit = followerOf();
  kit.connect();
  kit.follower.aim(FIRST);
  await kit.answer(FIRST.scramble);
  return kit;
}
async function done() {
  const kit = await setting();
  kit.turn(FIRST.scramble);
  kit.turn(solutionOf(FIRST));
  return kit;
}

describe('a follower', () => {
  it('looks for a way once there are a cube and a target', async () => {
    const { follower, asked, connect, answer } = followerOf();
    follower.aim(FIRST);
    expect(asked).toHaveLength(0);
    connect();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ target: FIRST, from: SOLVED });
    expect(follower.shown()).toMatchObject({ phase: 'waiting', target: FIRST });
    await answer(FIRST.scramble);
    expect(follower.shown()).toMatchObject({ phase: 'setting', way: FIRST.scramble });
  });

  it('says when it is ready, when it begins and how it ended', async () => {
    const { follower, events, turn, pass } = await setting();
    turn(FIRST.scramble);
    expect(events.ready).toHaveBeenCalledTimes(1);
    expect(follower.shown().phase).toBe('ready');
    pass(400);
    turn(solutionOf(FIRST));
    expect(events.start).toHaveBeenCalledTimes(1);
    expect(events.done).toHaveBeenCalledTimes(1);
    expect(events.done).toHaveBeenCalledWith(FIRST, {
      timeMs: 500 + (FIRST.scramble.length - 1) * 100,
      recognitionMs: 500,
      turns: FIRST.scramble.length,
    });
    expect(follower.shown().phase).toBe('done');
  });

  it('draws nothing again for the turns of a try', async () => {
    const { follower, turn } = await setting();
    turn(FIRST.scramble);
    const listener = vi.fn();
    const stop = follower.subscribe(listener);
    const solution = solutionOf(FIRST);
    turn(solution.slice(0, -1));
    expect(listener).toHaveBeenCalledTimes(1);
    turn(solution.slice(-1));
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    follower.connect(null);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('begins from where the cube is when it was turned meanwhile', async () => {
    const { follower, asked, turn, answer, connect, events } = followerOf();
    connect();
    follower.aim(FIRST);
    turn(moves('R'));
    await answer(FIRST.scramble);
    expect(follower.shown().phase).toBe('waiting');
    expect(asked).toHaveLength(1);
    expect(asked[0]!.from).toBe(turned(SOLVED, 'R'));
    await answer([...moves("R'"), ...FIRST.scramble]);
    turn([...moves("R'"), ...FIRST.scramble]);
    expect(events.ready).toHaveBeenCalledTimes(1);
  });

  it('is ready at once when the cube is already there', async () => {
    const { follower, connect, answer, events } = followerOf();
    connect(FIRST.facelets);
    follower.aim(FIRST);
    await answer([]);
    expect(events.ready).toHaveBeenCalledTimes(1);
    expect(follower.shown().phase).toBe('ready');
  });

  it('looks for another way when it is lost', async () => {
    const { follower, asked, jump, events } = await setting();
    jump(turned(SOLVED, 'R'));
    expect(events.lost).toHaveBeenCalledTimes(1);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ target: FIRST, from: turned(SOLVED, 'R') });
    expect(follower.shown()).toMatchObject({ phase: 'waiting', started: false });
  });

  it('is not started over once it is done', async () => {
    const { follower, connect, answer, events, asked, turn } = followerOf();
    connect(FIRST.facelets);
    follower.aim(FIRST);
    await answer([]);
    turn(inverted(FIRST.scramble));
    expect(events.done).toHaveBeenCalledTimes(1);
    const before = asked.length;
    follower.restart();
    expect(asked).toHaveLength(before);
    expect(follower.shown().phase).toBe('done');
  });

  it('only listens to the last search', async () => {
    const { follower, asked, answer, connect } = followerOf();
    connect();
    follower.aim(FIRST);
    follower.aim(SECOND);
    expect(asked).toHaveLength(2);
    await answer(FIRST.scramble);
    expect(follower.shown().phase).toBe('waiting');
    await answer(SECOND.scramble);
    expect(follower.shown()).toMatchObject({ phase: 'setting', target: SECOND });
  });

  it('gives up for the same one again', async () => {
    const { follower, asked, turn } = await setting();
    turn(FIRST.scramble);
    turn(solutionOf(FIRST).slice(0, 3));
    follower.restart();
    expect(follower.shown().phase).toBe('waiting');
    expect(asked[0]).toMatchObject({ target: FIRST });
    expect(asked[0]!.from).not.toBe(SOLVED);
  });
});

describe('after a result', () => {
  it('keeps it until a turn asks for the next', async () => {
    const { follower, asked, turn, events, pass, answer } = await done();
    follower.aim(null);
    follower.aim(SECOND);
    expect(follower.shown()).toMatchObject({ phase: 'done', target: FIRST });
    expect(asked).toHaveLength(0);
    pass(2000);
    turn(moves('R'));
    expect(events.next).toHaveBeenCalledTimes(1);
    expect(asked[0]).toMatchObject({ target: SECOND, from: turned(SOLVED, 'R') });
    await answer([...moves("R'"), ...SECOND.scramble]);
    expect(follower.shown()).toMatchObject({ phase: 'setting', target: SECOND });
  });

  it('waits for a next one that is still being made', async () => {
    const { follower, asked, turn, pass } = await done();
    follower.aim(null);
    pass(2000);
    turn(moves('R'));
    expect(follower.shown()).toMatchObject({ phase: 'waiting', target: null });
    expect(asked).toHaveLength(0);
    follower.aim(SECOND);
    expect(asked).toHaveLength(1);
  });

  it('never goes back to the one before', async () => {
    const { follower, asked, turn, pass } = await done();
    pass(2000);
    turn(moves('R'));
    expect(asked).toHaveLength(0);
    expect(follower.shown().target).toBeNull();
  });

  it('can be left without a turn', async () => {
    const { follower, asked } = await done();
    follower.aim(SECOND);
    follower.leaveResult();
    expect(follower.shown()).toMatchObject({ phase: 'waiting', target: null });
    expect(asked).toHaveLength(0);
    follower.aim(FIRST);
    expect(asked[0]).toMatchObject({ target: FIRST });
  });
});

describe('a cube that goes away', () => {
  it('leaves the try, and comes back to the same one', async () => {
    const { follower, asked, turn, connect, events } = await setting();
    turn(FIRST.scramble);
    turn(solutionOf(FIRST).slice(0, 3));
    connect(null);
    expect(follower.shown()).toMatchObject({ phase: 'waiting', target: FIRST });
    expect(asked).toHaveLength(0);
    connect(turned(SOLVED, 'R'));
    expect(asked[0]).toMatchObject({ target: FIRST, from: turned(SOLVED, 'R') });
    expect(events.done).not.toHaveBeenCalled();
  });

  it('after a result, comes back to the next', async () => {
    const { follower, asked, connect } = await done();
    follower.aim(SECOND);
    connect(null);
    connect(SOLVED);
    expect(asked[0]).toMatchObject({ target: SECOND });
  });

  it('that says it is impossible waits until it says something else', async () => {
    const { follower, asked, answer, turn, jump, connect } = followerOf();
    connect();
    follower.aim(FIRST);
    await answer(null);
    expect(follower.shown()).toMatchObject({ phase: 'waiting', impossible: true });
    turn(moves('R'));
    expect(asked).toHaveLength(0);
    jump(SOLVED);
    expect(asked).toHaveLength(1);
    expect(follower.shown().impossible).toBe(false);
  });
});
