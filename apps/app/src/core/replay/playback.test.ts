import { describe, expect, it } from 'vitest';

import { createPlayback, nextSpeed, type Frames } from './playback';
import { SAMPLE_SCRAMBLE, sampleSolve, solveFrom } from './sample';
import { endOf, replayOf, START, type Replay } from './timeline';

const replay = replayOf(sampleSolve(), SAMPLE_SCRAMBLE)!;

/** A screen whose clock is moved by hand: each tick is a frame that much later. */
function screen(shown: Replay = replay) {
  let time = 5000;
  let waiting: (() => void) | null = null;
  let requested = 0;
  const frames: Frames = {
    now: () => time,
    request: (callback) => {
      waiting = callback;
      return ++requested;
    },
    cancel: () => {
      waiting = null;
    },
  };
  const playback = createPlayback(shown, frames);
  return {
    playback,
    /** Waits without drawing anything. */
    wait: (ms: number) => {
      time += ms;
    },
    tick: (ms: number) => {
      time += ms;
      const callback = waiting;
      waiting = null;
      callback?.();
    },
    drawing: () => waiting !== null,
  };
}

describe('playing a solve', () => {
  it('begins still, with the scramble', () => {
    const { playback, drawing } = screen();
    expect(playback.getState()).toEqual({ position: START, playing: false, speed: 1 });
    expect(drawing()).toBe(false);
  });

  it('makes each turn at its time', () => {
    const { playback, tick } = screen();
    playback.play();
    tick(1);
    expect(playback.getState().position.made).toBe(1);
    tick(222);
    expect(playback.getState().position.made).toBe(1);
    tick(1);
    expect(playback.getState().position.made).toBe(2);
  });

  it('is never late for long: the position is the clock’s, not the sum of the frames', () => {
    const { playback, tick, wait } = screen();
    playback.play();
    for (let frame = 0; frame < 100; frame++) tick(7.3);
    wait(1270);
    tick(0);
    let moment = 0;
    playback.follow((at) => (moment = at));
    expect(moment).toBeCloseTo(2000, 6);
    expect(playback.getState().position.made).toBe(10);
  });

  it('goes twice as fast, or half, and changing it loses nothing', () => {
    const { playback, tick } = screen();
    playback.play();
    tick(1000);
    playback.setSpeed(2);
    tick(1000);
    playback.setSpeed(0.5);
    tick(1000);
    playback.pause();
    expect(playback.getState().position.moment).toBe(3500);
    expect(playback.getState().speed).toBe(0.5);
  });

  it('changes the speed while still without moving', () => {
    const { playback, wait } = screen();
    playback.goTo({ moment: 1120, made: 6 });
    wait(500);
    playback.setSpeed(2);
    expect(playback.getState()).toEqual({
      position: { moment: 1120, made: 6 },
      playing: false,
      speed: 2,
    });
  });

  it('ends on the last turn and stops', () => {
    const { playback, tick, drawing } = screen();
    playback.play();
    tick(10_479);
    expect(playback.getState().playing).toBe(true);
    tick(1);
    expect(playback.getState().playing).toBe(false);
    expect(playback.getState().position).toEqual(endOf(replay));
    expect(drawing()).toBe(false);
  });

  it('starts over when it was at the end', () => {
    const { playback, tick } = screen();
    playback.goTo(endOf(replay));
    playback.play();
    expect(playback.getState().position).toEqual(START);
    tick(10);
    expect(playback.getState().position.made).toBe(1);
  });

  it('pauses where the clock says, even if the last frame was long ago', () => {
    const { playback, tick, wait, drawing } = screen();
    playback.play();
    tick(100);
    wait(1400);
    playback.pause();
    expect(playback.getState()).toEqual({
      position: { moment: 1500, made: 7 },
      playing: false,
      speed: 1,
    });
    expect(drawing()).toBe(false);
  });

  it('carries on from where it was paused', () => {
    const { playback, tick, wait } = screen();
    playback.play();
    tick(1000);
    playback.pause();
    wait(60_000);
    playback.play();
    tick(500);
    playback.pause();
    expect(playback.getState().position.moment).toBe(1500);
  });

  it('pressing play twice doesn’t start it over, nor draw it twice', () => {
    const { playback, tick } = screen();
    playback.play();
    tick(1000);
    tick(50);
    playback.play();
    tick(450);
    playback.pause();
    expect(playback.getState().position.moment).toBe(1500);
  });

  it('stops when it is taken elsewhere', () => {
    const { playback, tick, drawing } = screen();
    playback.play();
    tick(700);
    playback.goTo({ moment: 6710, made: 38 });
    expect(drawing()).toBe(false);
    tick(5000);
    expect(playback.getState()).toEqual({
      position: { moment: 6710, made: 38 },
      playing: false,
      speed: 1,
    });
  });

  it('steps by turns, from where the clock is', () => {
    const { playback, tick, wait } = screen();
    playback.step(-1);
    expect(playback.getState().position).toEqual(START);
    playback.step(1);
    expect(playback.getState().position).toEqual({ moment: 0, made: 1 });
    playback.play();
    tick(1200);
    playback.step(1);
    expect(playback.getState()).toMatchObject({ position: { made: 7 }, playing: false });
    playback.step(-1);
    expect(playback.getState().position).toEqual({ moment: 1120, made: 6 });
    // No frame was drawn since: the turns made meanwhile count.
    playback.play();
    wait(380);
    playback.step(1);
    expect(playback.getState().position.made).toBe(8);
  });

  it('keeps a turn made at the moment it starts from', () => {
    const { playback, tick } = screen();
    playback.step(1);
    playback.play();
    tick(0);
    expect(playback.getState().position.made).toBe(1);
  });

  it('never goes back, not even with the clock', () => {
    const { playback, tick } = screen();
    playback.play();
    tick(1600);
    const { made } = playback.getState().position;
    tick(-1500);
    expect(playback.getState().position.made).toBe(made);
    playback.pause();
    expect(playback.getState().position).toEqual({ moment: 1600, made });
  });

  it('plays a turn that took no time', () => {
    const single = replayOf(solveFrom([{ move: 'R', at: 0 }], "R'"), "R'")!;
    const { playback, tick } = screen(single);
    playback.play();
    tick(16);
    expect(playback.getState()).toMatchObject({ position: { made: 1 }, playing: false });
    playback.play();
    expect(playback.getState().position).toEqual(START);
  });

  it('tells the screen of the turns, and each frame’s moment only to who follows it', () => {
    const { playback, tick } = screen();
    let changes = 0;
    const moments: number[] = [];
    const leave = playback.subscribe(() => changes++);
    const stop = playback.follow((moment) => moments.push(moment));
    playback.play();
    tick(16);
    const before = changes;
    tick(16);
    tick(16);
    expect(changes).toBe(before);
    expect(moments.slice(-3)).toEqual([16, 32, 48]);
    leave();
    stop();
    tick(16);
    playback.pause();
    expect(changes).toBe(before);
    expect(moments[moments.length - 1]).toBe(48);
  });

  it('goes round the speeds', () => {
    expect(nextSpeed(1)).toBe(0.5);
    expect(nextSpeed(0.5)).toBe(2);
    expect(nextSpeed(2)).toBe(1);
  });
});
