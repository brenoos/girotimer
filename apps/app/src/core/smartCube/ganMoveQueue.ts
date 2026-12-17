/**
 * Puts a GAN cube's turns in order. The cube numbers them from 0 to 255 and
 * over again, so a hole in the numbers is a lost packet. Turns after a hole
 * wait here while the cube is asked for the missing ones (generations 3 and 4
 * keep a history) or, when it can't or doesn't answer, for its whole state,
 * from which everything starts over. A state one turn ahead may tell the turn
 * at once (`guess`): a turn made with another, as in an M, is the one lost most. What comes out is always in order, once
 * each; a state comes out only after every turn that led to it.
 */
import type { Facelets, Move } from '../cube/state';

/** A turn as the cube sent it; `clock` is whatever the generation knows about when. */
export type GanTurn = { serial: number; move: Move; clock: number | null };

export type Delivered =
  | { kind: 'move'; move: Move; clock: number | null }
  /** `jumped` when turns were lost for good just before it. */
  | { kind: 'state'; facelets: Facelets; jumped: boolean };

/** What to ask the cube: turns from `serial` back, `count` of them, or its state. */
export type Wanted = { kind: 'history'; serial: number; count: number } | { kind: 'state' };

export type Outcome = { delivered: Delivered[]; wanted: Wanted | null };

/** How much is put up with before giving a missing turn up: a turn costs 1, a state 2. */
const PATIENCE = 6;

/** As many states in a row older than what was delivered mean the cube counts from elsewhere now. */
const OLD_STATES = 3;

/** As many old turns in a row mean that half a cycle or more was lost: the state will tell. */
const OLD_TURNS = 8;

/** Half a cycle: a serial farther ahead than this is taken for an old one. */
const HALF = 128;

const wrapped = (serial: number) => serial & 0xff;

export type GanMoveQueue = {
  /** Turns from one packet, oldest first. */
  turns: (turns: readonly GanTurn[]) => Outcome;
  /** An answer to `Wanted` history: `moves` from `serial` back, null where they made no sense. */
  history: (serial: number, moves: readonly (Move | null)[]) => Outcome;
  state: (serial: number, facelets: Facelets) => Outcome;
  /** Starts over from the next state. */
  forget: () => void;
};

export function createGanMoveQueue({
  hasHistory,
  guess = () => null,
}: {
  hasHistory: boolean;
  /** The one quarter turn from what was delivered to `facelets`; null when it isn't one. */
  guess?: (facelets: Facelets) => Move | null;
}): GanMoveQueue {
  /** The serial of the last turn delivered; null before the first state. */
  let last: number | null = null;
  const pending = new Map<number, GanTurn>();
  /** A state that can't come out yet, because turns before it are missing. */
  let waiting: { serial: number; facelets: Facelets } | null = null;
  let asked = false;
  let patience = PATIENCE;
  let oldStates = 0;
  let oldTurns = 0;

  /** How many turns after the last one a serial is; from 128 on it is before it. */
  const ahead = (serial: number) => wrapped(serial - last!);
  const isNew = (serial: number) => ahead(serial) > 0 && ahead(serial) < HALF;

  function drained(): Delivered[] {
    const delivered: Delivered[] = [];
    for (;;) {
      if (waiting !== null && waiting.serial === last) {
        delivered.push({ kind: 'state', facelets: waiting.facelets, jumped: false });
        waiting = null;
      }
      const serial = wrapped(last! + 1);
      const turn = pending.get(serial);
      if (turn === undefined) break;
      pending.delete(serial);
      last = serial;
      delivered.push({ kind: 'move', move: turn.move, clock: turn.clock });
    }
    if (delivered.length > 0) {
      patience = PATIENCE;
      oldStates = 0;
      oldTurns = 0;
    }
    return delivered;
  }

  /** The serial right after the first hole; null when nothing is missing. */
  function holeEnd(): number | null {
    let nearest: number | null = null;
    for (const serial of pending.keys()) {
      if (nearest === null || ahead(serial) < ahead(nearest)) nearest = serial;
    }
    return nearest ?? (waiting === null ? null : wrapped(waiting.serial + 1));
  }

  function wanted(cost: number): Wanted | null {
    const end = holeEnd();
    if (end === null) return null;
    if (!hasHistory || patience <= 0) return { kind: 'state' };
    patience -= cost;
    asked = true;
    // The cube answers two turns to a byte, starting at an odd number whatever was asked.
    const serial = end % 2 === 0 ? wrapped(end - 1) : end;
    const even = ahead(end) + (ahead(end) % 2);
    // Asked for turns from before 0, its firmware makes them up. They are asked for next.
    return { kind: 'history', serial, count: Math.min(even, serial + 1) };
  }

  /** Everything starts over from here. */
  function restarted(serial: number, facelets: Facelets, jumped: boolean): Outcome {
    last = serial;
    waiting = null;
    asked = false;
    patience = PATIENCE;
    oldStates = 0;
    oldTurns = 0;
    for (const key of [...pending.keys()]) if (!isNew(key)) pending.delete(key);
    const delivered: Delivered[] = [{ kind: 'state', facelets, jumped }, ...drained()];
    return { delivered, wanted: wanted(1) };
  }

  return {
    turns: (turns) => {
      if (last === null) return { delivered: [], wanted: { kind: 'state' } };
      const fresh = turns.filter(({ serial }) => isNew(serial));
      if (fresh.length === 0) {
        oldTurns += 1;
        if (oldTurns < OLD_TURNS) return { delivered: [], wanted: null };
        oldTurns = 0;
        return { delivered: [], wanted: { kind: 'state' } };
      }
      for (const turn of fresh) if (!pending.has(turn.serial)) pending.set(turn.serial, turn);
      return { delivered: drained(), wanted: wanted(1) };
    },

    history: (serial, moves) => {
      const end = last === null || !asked ? null : holeEnd();
      if (end === null) return { delivered: [], wanted: null };
      asked = false;
      let found = false;
      moves.forEach((move, index) => {
        // What goes below 0 is made up.
        if (move === null || index > serial) return;
        const recovered = serial - index;
        if (!isNew(recovered) || ahead(recovered) >= ahead(end)) return;
        pending.set(recovered, { serial: recovered, move, clock: null });
        found = true;
      });
      const delivered = drained();
      if (!found) return { delivered, wanted: null };
      patience = PATIENCE;
      return { delivered, wanted: wanted(1) };
    },

    state: (serial, facelets) => {
      if (last === null) return restarted(serial, facelets, false);
      if (ahead(serial) >= HALF) {
        oldStates += 1;
        if (oldStates < OLD_STATES) return { delivered: [], wanted: { kind: 'state' } };
        pending.clear();
        return restarted(serial, facelets, true);
      }
      if (ahead(serial) === 0) {
        oldStates = 0;
        oldTurns = 0;
        const delivered: Delivered[] = [{ kind: 'state', facelets, jumped: false }];
        return { delivered, wanted: wanted(2) };
      }
      // At the end of a cycle the firmware says 0 with the state of 255: not to be trusted.
      if (hasHistory && serial === 0) return { delivered: [], wanted: wanted(2) };
      // One turn missing, and the state says which: no need to ask.
      const found = ahead(serial) === 1 && pending.size === 0 ? guess(facelets) : null;
      if (found !== null) {
        pending.set(serial, { serial, move: found, clock: null });
        waiting = { serial, facelets };
        return { delivered: drained(), wanted: null };
      }
      if (!hasHistory || patience <= 0) return restarted(serial, facelets, true);
      waiting = { serial, facelets };
      return { delivered: [], wanted: wanted(2) };
    },

    forget: () => {
      last = null;
      pending.clear();
      waiting = null;
      asked = false;
      patience = PATIENCE;
      oldStates = 0;
      oldTurns = 0;
    },
  };
}
