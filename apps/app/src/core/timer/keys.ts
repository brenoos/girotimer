/**
 * The timer's keys on a computer: Space holds and starts, any key stops a
 * solve that runs, Escape gives up. Pure, so the rules are tested apart from
 * the page that listens.
 */

import type { TimerState } from './machine';

/** What the page says about a key. */
export type Key = { code: string; key: string; repeat: boolean };

export type KeyAction = {
  /** What the key does to the timer. */
  event: 'press' | 'release' | 'cancel' | null;
  /**
   * The key is the timer's alone: the browser does nothing with it, and nothing
   * else on the page hears it. The key that stops a solve isn't also a shortcut
   * acting on the solve before it (+2, DNF, delete) or folding the desk's columns.
   */
  taken: boolean;
};

const NOTHING: KeyAction = { event: null, taken: false };

/**
 * A key pressed. `covered`: a sheet or a menu is over the timer, so no key
 * starts a solve, though a running one still stops.
 */
export function keyDown(phase: TimerState['phase'], key: Key, covered: boolean): KeyAction {
  if (covered && phase === 'idle') return NOTHING;
  const space = key.code === 'Space';
  if (key.key === 'Escape') {
    // Idle there's nothing to give up, and Escape is still the page's.
    return { event: key.repeat ? null : 'cancel', taken: phase !== 'idle' };
  }
  const stops = phase === 'running';
  // Space never also presses the button that has the focus after a click
  // (Enter still does), not even while it's held.
  if (!space && !stops) return NOTHING;
  return { event: key.repeat ? null : 'press', taken: true };
}

/** A key released: Space, or whichever key stopped the solve. */
export function keyUp(phase: TimerState['phase'], key: Pick<Key, 'code'>): KeyAction {
  if (key.code !== 'Space' && phase !== 'stopping') return NOTHING;
  return { event: 'release', taken: true };
}
