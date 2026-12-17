import type { ScrambleProgress } from '../cube/follow';
import type { Facelets, Move } from '../cube/state';
import type { CubeSignal } from '../smartCube/tracker';
import {
  beginDrill,
  drillSignal,
  giveUpDrill,
  restDrill,
  type DrillEffect,
  type DrillPhase,
  type DrillResult,
  type DrillState,
} from './drilling';
import { goalOf, type Target } from './scrambler';

/** What is drawn of a try. The turns of one change nothing here. */
export type Followed = {
  phase: DrillPhase;
  /** Set up, or being set up. */
  target: Target | null;
  /** The turns that lead to it, from where the cube was. */
  way: readonly Move[];
  progress: ScrambleProgress;
  /** Whether the first of them was made. */
  started: boolean;
  /** The cube says it is what no cube can be. */
  impossible: boolean;
};

export type FollowerEvents = {
  ready: () => void;
  start: () => void;
  done: (target: Target, result: DrillResult) => void;
  next: () => void;
  /** It had been set up, and isn't any more: another way is being looked for. */
  lost: () => void;
};

export type Follower = {
  /** Who is told what happens, from now on. */
  listen: (events: FollowerEvents) => void;
  /** The cube, as it is now; null when there's none. */
  connect: (facelets: Facelets | null) => void;
  hear: (signal: CubeSignal) => void;
  /** What there is to set up. After a result it waits for the turn that asks for it. */
  aim: (target: Target | null) => void;
  /** Leaves the result without a turn; another target is to come. */
  leaveResult: () => void;
  /** Begins the same one again, from wherever the cube is. */
  restart: () => void;
  shown: () => Followed;
  subscribe: (listener: () => void) => () => void;
};

/**
 * Keeps a try going on a smart cube (see `drilling`): looks for the way from where
 * the cube is to the target, again when it's lost, and says what happens.
 */
export function createFollower({
  wayTo,
  now,
}: {
  wayTo: (target: Target, from: Facelets) => Promise<readonly Move[] | null>;
  now: () => number;
}): Follower {
  let events: FollowerEvents | null = null;
  let state: DrillState = restDrill(null);
  let target: Target | null = null;
  /** What comes after the result on the screen. */
  let queued: Target | null = null;
  let impossible = false;
  /** Grows with each search, so an old one that ends late changes nothing. */
  let search = 0;
  let shown: Followed = read();
  const listeners = new Set<() => void>();

  function read(): Followed {
    const { phase, way, progress, made } = state;
    return { phase, target, way, progress, started: made.length > 0, impossible };
  }

  function publish() {
    const next = read();
    const changed = (Object.keys(next) as (keyof Followed)[]).some(
      (key) => next[key] !== shown[key],
    );
    if (!changed) return;
    shown = next;
    for (const listener of listeners) listener();
  }

  function act(effects: readonly DrillEffect[]) {
    for (const effect of effects) {
      switch (effect.kind) {
        case 'ready':
          events?.ready();
          break;
        case 'start':
          events?.start();
          break;
        case 'done':
          events?.done(target!, effect.result);
          break;
        case 'next':
          target = queued;
          queued = null;
          events?.next();
          find();
          break;
        case 'lost':
          events?.lost();
          find();
          break;
      }
    }
  }

  function find() {
    const current = ++search;
    const from = state.facelets;
    const to = target;
    state = giveUpDrill(state);
    impossible = false;
    publish();
    if (to === null || from === null) return;
    void wayTo(to, from).then((way) => {
      if (search !== current) return;
      // Turned meanwhile: the way begins somewhere else.
      if (state.facelets !== from) return find();
      if (way === null) {
        impossible = true;
        return publish();
      }
      const step = beginDrill(from, goalOf(to), way, now());
      state = step.state;
      publish();
      act(step.effects);
    });
  }

  return {
    listen(next) {
      events = next;
    },
    connect(facelets) {
      if (state.phase === 'done') target = queued;
      queued = null;
      state = restDrill(facelets);
      find();
    },
    hear(signal) {
      const { phase } = state;
      const step = drillSignal(state, signal, now());
      state = step.state;
      publish();
      act(step.effects);
      if (phase === 'waiting' && impossible && signal.kind === 'jump') find();
    },
    aim(next) {
      if (state.phase === 'done') {
        queued = next;
        return;
      }
      target = next;
      find();
    },
    leaveResult() {
      target = null;
      queued = null;
      state = restDrill(state.facelets);
      find();
    },
    restart: () => {
      // A key that came just after the last turn gives up nothing.
      if (state.phase !== 'done') find();
    },
    shown: () => shown,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
