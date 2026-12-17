import { endOf, positionAt, positionOf, START, type Position, type Replay } from './timeline';

export const SPEEDS = [1, 0.5, 2] as const;
export type Speed = (typeof SPEEDS)[number];

/** What the screen draws from. While it plays, a new one comes only with each turn. */
export type PlaybackState = { position: Position; playing: boolean; speed: Speed };

/** The clock and the frames, so the rules can be tested without a screen. */
export type Frames = {
  now: () => number;
  request: (callback: () => void) => number;
  cancel: (request: number) => void;
};

export type Playback = ReturnType<typeof createPlayback>;

/**
 * Plays a solve by the real times of its turns. The position always comes from
 * the clock, so late frames don't add up: it is where it would be had none
 * been late.
 */
export function createPlayback(replay: Replay, frames: Frames) {
  let state: PlaybackState = { position: START, playing: false, speed: 1 };
  /** Where it was, and when, the last time it started or changed speed. */
  let base = { moment: 0, time: 0 };
  let request: number | null = null;
  const listeners = new Set<() => void>();
  const followers = new Set<(moment: number) => void>();

  /** The moment, every frame; `state` follows with the turns. */
  const move = (moment: number) => {
    for (const follower of followers) follower(moment);
  };
  const change = (next: Partial<PlaybackState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  const stop = () => {
    if (request !== null) frames.cancel(request);
    request = null;
  };

  const here = (): Position => {
    if (!state.playing) return state.position;
    const moment = base.moment + (frames.now() - base.time) * state.speed;
    if (moment >= replay.duration) return endOf(replay);
    // It never goes back: not with the clock, nor over a turn made at that same moment.
    const position = positionAt(replay, Math.max(moment, state.position.moment));
    return { ...position, made: Math.max(position.made, state.position.made) };
  };

  const frame = () => {
    request = null;
    if (!state.playing) return;
    const position = here();
    const over = position.made >= replay.moves.length;
    if (over) change({ position, playing: false });
    else if (position.made !== state.position.made) change({ position });
    move(position.moment);
    if (!over) request = frames.request(frame);
  };

  const goTo = (position: Position) => {
    stop();
    change({ position, playing: false });
    move(position.moment);
  };

  return {
    getState: () => state,
    /** Every turn, and whenever it starts, stops or jumps. */
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** The moment, every frame while it plays; called at once with where it is. */
    follow: (follower: (moment: number) => void) => {
      followers.add(follower);
      follower(here().moment);
      return () => void followers.delete(follower);
    },
    /** From where it is, or from the beginning when it's over. */
    play: () => {
      if (state.playing) return;
      const over = state.position.made >= replay.moves.length;
      const position = over ? START : state.position;
      base = { moment: position.moment, time: frames.now() };
      change({ position, playing: true });
      move(position.moment);
      request = frames.request(frame);
    },
    pause: () => {
      if (!state.playing) return;
      const position = here();
      goTo(position);
    },
    goTo,
    /** To the next turn, or back to the one before: −1. */
    step: (direction: 1 | -1) => goTo(positionOf(replay, here().made + direction)),
    setSpeed: (speed: Speed) => {
      const { moment } = here();
      base = { moment, time: frames.now() };
      change({ speed });
    },
  };
}

export const nextSpeed = (speed: Speed): Speed =>
  SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
