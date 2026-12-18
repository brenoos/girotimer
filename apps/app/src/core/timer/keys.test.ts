import { describe, expect, it } from 'vitest';

import { keyDown, keyUp, type Key } from './keys';
import type { TimerState } from './machine';

const key = (code: string, name: string, repeat = false): Key => ({ code, key: name, repeat });
const space = key('Space', ' ');
const escape = key('Escape', 'Escape');
/** The last solve's shortcuts and the desk's, which the key that stops must not reach. */
const shortcuts = [
  key('Digit2', '2'),
  key('Numpad2', '2'),
  key('KeyD', 'd'),
  key('Backspace', 'Backspace'),
  key('Delete', 'Delete'),
  key('Comma', ','),
  key('Period', '.'),
  key('KeyZ', 'z'),
];
const phases: TimerState['phase'][] = [
  'idle',
  'starting',
  'inspecting',
  'holding',
  'ready',
  'running',
  'stopping',
];

describe('keyDown', () => {
  it('stops a running solve with any key, which is then the timer’s alone', () => {
    for (const each of [...shortcuts, key('KeyA', 'a'), key('Enter', 'Enter')]) {
      expect(keyDown('running', each, false), each.code).toEqual({ event: 'press', taken: true });
      // A sheet that opened over it doesn't keep the time running.
      expect(keyDown('running', each, true), each.code).toEqual({ event: 'press', taken: true });
    }
  });

  it('leaves the shortcuts to the page when no solve runs', () => {
    for (const phase of phases.filter((each) => each !== 'running')) {
      for (const each of shortcuts) {
        expect(keyDown(phase, each, false), `${phase} ${each.code}`).toEqual({
          event: null,
          taken: false,
        });
      }
    }
  });

  it('holds with Space, which never reaches the page', () => {
    expect(keyDown('idle', space, false)).toEqual({ event: 'press', taken: true });
    expect(keyDown('inspecting', space, false)).toEqual({ event: 'press', taken: true });
    // Held down: it isn't pressed again, and still doesn't scroll or press a button.
    expect(keyDown('holding', key('Space', ' ', true), false)).toEqual({
      event: null,
      taken: true,
    });
  });

  it('starts nothing under a sheet or a menu', () => {
    expect(keyDown('idle', space, true)).toEqual({ event: null, taken: false });
    expect(keyDown('idle', escape, true)).toEqual({ event: null, taken: false });
  });

  it('gives up with Escape, which is the page’s while nothing is under way', () => {
    expect(keyDown('idle', escape, false)).toEqual({ event: 'cancel', taken: false });
    for (const phase of phases.filter((each) => each !== 'idle')) {
      expect(keyDown(phase, escape, false), phase).toEqual({ event: 'cancel', taken: true });
    }
  });

  it('doesn’t stop again with a key that repeats', () => {
    expect(keyDown('running', key('KeyA', 'a', true), false)).toEqual({
      event: null,
      taken: true,
    });
  });
});

describe('keyUp', () => {
  it('releases the key that stopped the solve, whichever it was', () => {
    for (const each of shortcuts) {
      expect(keyUp('stopping', each), each.code).toEqual({ event: 'release', taken: true });
    }
  });

  it('releases Space in any phase', () => {
    for (const phase of phases) {
      expect(keyUp(phase, space), phase).toEqual({ event: 'release', taken: true });
    }
  });

  it('leaves other keys alone', () => {
    for (const phase of phases.filter((each) => each !== 'stopping')) {
      expect(keyUp(phase, key('KeyD', 'd')), phase).toEqual({ event: null, taken: false });
    }
  });
});
