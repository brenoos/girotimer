import { turned, type Facelets, type Move } from '../cube/state';
import type { Quaternion, SmartCubeEvent } from './types';

/** What a connected cube means to the rest of the app. */
export type CubeSignal =
  /** One quarter turn. `heardAt` is this device's clock, when the news came. */
  | { kind: 'move'; move: Move; cubeMs: number | null; heardAt: number; facelets: Facelets }
  /** The cube isn't how the turns heard would leave it: what was being followed is lost. */
  | { kind: 'jump'; facelets: Facelets }
  | { kind: 'orientation'; quaternion: Quaternion }
  | { kind: 'battery'; percent: number }
  | { kind: 'hardware'; name: string | null; gyroscope: boolean };

/**
 * Follows a cube's events. Cubes say their whole state now and then, unasked:
 * it only means something when it isn't the one their turns led to.
 */
export function createCubeTracker() {
  let facelets: Facelets | null = null;

  return {
    facelets: () => facelets,
    /** Told it is solved, or connected again. */
    forget: () => {
      facelets = null;
    },
    follow(event: SmartCubeEvent, heardAt: number): CubeSignal | null {
      switch (event.kind) {
        case 'state': {
          if (event.facelets === facelets) return null;
          facelets = event.facelets;
          return { kind: 'jump', facelets };
        }
        case 'move': {
          // Turns before the first state can't be placed.
          if (facelets === null) return null;
          facelets = turned(facelets, event.move);
          return { kind: 'move', move: event.move, cubeMs: event.cubeMs, heardAt, facelets };
        }
        default:
          return event;
      }
    },
  };
}
