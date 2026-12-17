import { describe, expect, it } from 'vitest';

import { SOLVED, turned } from '../cube/state';
import { createCubeTracker } from './tracker';

describe('following a cube', () => {
  it('starts from its first state', () => {
    const tracker = createCubeTracker();
    expect(tracker.follow({ kind: 'move', move: 'R', cubeMs: 1 }, 10)).toBeNull();
    expect(tracker.facelets()).toBeNull();
    expect(tracker.follow({ kind: 'state', facelets: SOLVED }, 11)).toEqual({
      kind: 'jump',
      facelets: SOLVED,
    });
    expect(tracker.follow({ kind: 'move', move: 'R', cubeMs: 1 }, 12)).toEqual({
      kind: 'move',
      move: 'R',
      cubeMs: 1,
      heardAt: 12,
      facelets: turned(SOLVED, 'R'),
    });
  });

  it('says a state only when it is news', () => {
    const tracker = createCubeTracker();
    tracker.follow({ kind: 'state', facelets: SOLVED }, 0);
    tracker.follow({ kind: 'move', move: 'U', cubeMs: 1 }, 1);
    const after = turned(SOLVED, 'U');
    expect(tracker.follow({ kind: 'state', facelets: after }, 2)).toBeNull();
    expect(tracker.follow({ kind: 'state', facelets: SOLVED }, 3)).toEqual({
      kind: 'jump',
      facelets: SOLVED,
    });
    expect(tracker.facelets()).toBe(SOLVED);
  });

  it('starts over when told', () => {
    const tracker = createCubeTracker();
    tracker.follow({ kind: 'state', facelets: SOLVED }, 0);
    tracker.forget();
    expect(tracker.follow({ kind: 'move', move: 'U', cubeMs: 1 }, 1)).toBeNull();
    expect(tracker.follow({ kind: 'state', facelets: SOLVED }, 2)).toMatchObject({ kind: 'jump' });
  });

  it('lets the rest through', () => {
    const tracker = createCubeTracker();
    for (const event of [
      { kind: 'battery', percent: 8 },
      { kind: 'hardware', name: 'GAN12ui', gyroscope: true },
      { kind: 'orientation', quaternion: { w: 1, x: 0, y: 0, z: 0 } },
    ] as const) {
      expect(tracker.follow(event, 0)).toEqual(event);
    }
  });
});
