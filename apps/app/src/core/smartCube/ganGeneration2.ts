/**
 * GAN's generation 2: GAN12 ui, GAN12 ui FreePlay, GAN Mini ui FreePlay,
 * GAN356 i 3, i Carry and i Carry S, Monster Go 3Ai. Packets are 20 bytes and
 * the first four bits say what they are (bits are counted from 0):
 *
 *   1  orientation  4: w, x, y, z, 16 bits each
 *   2  turns        4: serial (8). 12: the last 7 turns, the newest first, 5 bits each (face in
 *                   4, anticlockwise in 1). 47: milliseconds before each one, 16 bits each
 *   4  state        4: serial (8). 12: the pieces (see ganFacelets.ts)
 *   5  hardware     40: name (8 bytes). 104: has a gyroscope (1)
 *   9  battery      8: percent (8)
 *   D  it is going to disconnect
 *
 * There is no check sum: a packet is taken for noise when what it says can't
 * be. There is no history to ask for either: each packet carries the last 7
 * turns, and past that only the state is left.
 */
import { FACES, moveOf } from '../cube/state';
import { bitsOf, textOf } from './ganBits';
import { readGanState, type GanStatePlace } from './ganFacelets';
import {
  GAN_SOLVED,
  ganBattery,
  ganCommand,
  ganReading,
  readGanQuaternion,
  type GanGeneration,
  type GanReader,
  type GanReading,
} from './ganGeneration';
import { createGanMoveQueue, type GanTurn, type Outcome } from './ganMoveQueue';

export const GENERATION_2_LENGTH = 20;
export const GENERATION_2_TURNS = 7;
export const GENERATION_2_STATE: GanStatePlace = { start: 12, gap: 0 };
/** The time before a turn when it didn't fit in 16 bits. */
const TOO_LONG = 0xffff;

const COMMANDS = {
  state: ganCommand(GENERATION_2_LENGTH, 0x04),
  hardware: ganCommand(GENERATION_2_LENGTH, 0x05),
  battery: ganCommand(GENERATION_2_LENGTH, 0x09),
  reset: ganCommand(GENERATION_2_LENGTH, 0x0a, ...GAN_SOLVED),
};

/** The 7 turns in a packet, oldest first; null when they can't be turns. */
function turnsOf(plain: readonly number[]): GanTurn[] | null {
  const serial = bitsOf(plain, 4, 8);
  const turns: GanTurn[] = [];
  for (let back = GENERATION_2_TURNS - 1; back >= 0; back--) {
    const face = FACES[bitsOf(plain, 12 + back * 5, 4)];
    if (face === undefined) return null;
    const move = moveOf(face, bitsOf(plain, 16 + back * 5, 1) === 1 ? 3 : 1)!;
    const clock = bitsOf(plain, 47 + back * 16, 16);
    turns.push({ serial: (serial - back) & 0xff, move, clock });
  }
  return turns;
}

/** Short packets end in zeros, which noise doesn't. */
const endsInZeros = (plain: readonly number[]) => plain.slice(10).every((byte) => byte === 0);

export function createGeneration2Reader(): GanReader {
  const queue = createGanMoveQueue({ hasHistory: false });
  let time = 0;
  let lost = false;

  /**
   * The cube says how long after the one before each turn came: 0 (and, in older ones, the
   * most that fits) when it was longer than it can count, so that turn's time isn't known.
   */
  const timeOf = ({ clock }: { clock: number | null }) => {
    const elapsed = clock ?? 0;
    time += elapsed;
    const known = !lost && elapsed !== 0 && elapsed !== TOO_LONG;
    lost = false;
    return known ? time : null;
  };
  const reading = (outcome: Outcome): GanReading =>
    ganReading(
      outcome,
      timeOf,
      () => COMMANDS.state,
      () => {
        lost = true;
      },
    );

  return {
    forget: queue.forget,
    read: (plain) => {
      if (plain.length < GENERATION_2_LENGTH) return null;
      switch (bitsOf(plain, 0, 4)) {
        case 0x1: {
          const orientation = readGanQuaternion(plain, 4);
          return orientation && { events: [orientation], send: [] };
        }
        case 0x2: {
          const turns = turnsOf(plain);
          return turns && reading(queue.turns(turns));
        }
        case 0x4: {
          const facelets = readGanState(plain, GENERATION_2_STATE);
          return facelets === null ? null : reading(queue.state(bitsOf(plain, 4, 8), facelets));
        }
        case 0x5: {
          const name = textOf(plain.slice(5, 13));
          if (name === null) return null;
          const gyroscope = bitsOf(plain, 104, 1) === 1;
          return { events: [{ kind: 'hardware', name: name || null, gyroscope }], send: [] };
        }
        case 0x9:
          if (!endsInZeros(plain)) return null;
          return { events: [ganBattery(plain[1]!)], send: [] };
        case 0xd:
          return endsInZeros(plain) ? { events: [], send: [] } : null;
        default:
          return null;
      }
    },
  };
}

export const generation2: GanGeneration = {
  service: '6e400001-b5a3-f393-e0a9-e50e24dc4179',
  state: '28be4cb6-cd67-11e9-a32f-2a2ae2dbcce4',
  command: '28be4a4a-cd67-11e9-a32f-2a2ae2dbcce4',
  commands: COMMANDS,
  asksAfterTurns: false,
  createReader: createGeneration2Reader,
};
