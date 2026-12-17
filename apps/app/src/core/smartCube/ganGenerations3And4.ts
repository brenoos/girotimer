/**
 * GAN's generations 3 (GAN356 i Carry 2) and 4 (GAN12 ui Maglev, GAN14 ui
 * FreePlay, GAN16 ui, GAN i4). They say the same things in almost the same way:
 *
 *   generation 3   55  type  length  payload…
 *   generation 4   type  length  payload…  zeros  crc(2, little endian)
 *
 *   turn         01, 01   milliseconds(4, little endian)  serial(2, little endian)  turn: the
 *                         first 2 bits are the direction, the other 6 have one bit on, the face
 *   state        02, ED   serial(2, little endian)  the pieces (see ganFacelets.ts)
 *   history      06, D1   serial  turns from it back, 4 bits each: face in 3, anticlockwise in 1
 *   battery      10, EF   percent (generation 4: the last byte)
 *   hardware     07, FC   something  name
 *   orientation  —,  EC   w, x, y, z, 16 bits each
 *   disconnect   11, EA
 *
 * The cube sends its state about once a second without being asked. The CRC
 * (CCITT-FALSE, over everything before it) isn't in gan-web-bluetooth: it was
 * found in the recordings of two cubes, where every packet has it. Other
 * models may not, so it is only demanded once the cube has sent one.
 */
import { crc16Ccitt } from '../bluetooth/crc';
import { FACES, moveOf, turned, type Facelets, type Move } from '../cube/state';
import { littleEndian, textOf } from './ganBits';
import { ganStateEnd, readGanState, type GanStatePlace } from './ganFacelets';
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
import { createGanMoveQueue, type Outcome, type Wanted } from './ganMoveQueue';

/** The bit of each face in a turn, and its number in the history, in the order of `FACES`. */
const TURN_BITS = [2, 32, 8, 1, 16, 4] as const;
const HISTORY_FACES = [1, 5, 3, 0, 4, 2] as const;

/** Where the state is in its payload. */
export const GAN_STATE_PLACE: GanStatePlace = { start: 16, gap: 2 };

const STATE_BYTES = Math.ceil(ganStateEnd(GAN_STATE_PLACE) / 8);

/** These cubes don't say whether they have a gyroscope. The ones known to, all of generation 4: */
const WITH_GYROSCOPE: readonly (string | null)[] = ['GAN12uiM', 'GAN16ui', 'GANi4'];

/** The types that are known, and those with nothing for us in them. */
type Types = {
  turn: number;
  state: number;
  history: number;
  battery: number;
  hardware: number;
  orientation: number | null;
  ignored: readonly number[];
};

type Format = {
  types: Types;
  /** Bytes before the type. */
  magic: readonly number[];
  /** Where in the payload the battery's percent is, given its length. */
  batteryAt: (length: number) => number;
  /** Where in the payload the name ends; it starts at its second byte. */
  nameEnd: (length: number) => number;
  hasCrc: boolean;
  stateCommand: number[];
  historyCommand: (serial: number, count: number) => number[];
};

function moveFor(faceIndex: number, anticlockwise: number): Move | null {
  const face = FACES[faceIndex];
  return face === undefined || anticlockwise > 1 ? null : moveOf(face, anticlockwise === 1 ? 3 : 1);
}

const QUARTER_TURNS: readonly Move[] = FACES.flatMap((face) => [
  moveOf(face, 1)!,
  moveOf(face, 3)!,
]);

function createReader(format: Format): GanReader {
  const { types, magic } = format;
  /** The cube after everything delivered; null before its first state. */
  let known: Facelets | null = null;
  const guess = (facelets: Facelets) => {
    if (known === null) return null;
    const from = known;
    const found = QUARTER_TURNS.filter((move) => turned(from, move) === facelets);
    return found.length === 1 ? found[0]! : null;
  };
  const queue = createGanMoveQueue({ hasHistory: true, guess });
  /** The cube's clock at the last turn, and the time given for it. */
  let clock: number | null = null;
  let time = 0;
  let sealed = false;
  let turnedInHand = false;

  const timeOf = (turn: { clock: number | null }) => {
    if (turn.clock === null) return null;
    // The clock has 32 bits; a step of more than half of them is a step back.
    const elapsed = clock === null ? turn.clock : (turn.clock - clock) >>> 0;
    if (clock === null || elapsed < 2 ** 31) time += elapsed;
    clock = turn.clock;
    return time;
  };
  const commandFor = (wanted: Wanted) =>
    wanted.kind === 'state'
      ? format.stateCommand
      : format.historyCommand(wanted.serial, wanted.count);
  const reading = (outcome: Outcome): GanReading => {
    for (const item of outcome.delivered) {
      if (item.kind === 'state') known = item.facelets;
      else if (known !== null) known = turned(known, item.move);
    }
    return ganReading(outcome, timeOf, commandFor);
  };

  function isIntact(plain: readonly number[]): boolean {
    if (!format.hasCrc) return true;
    const end = plain.length - 2;
    if (crc16Ccitt(plain.slice(0, end)) === littleEndian(plain, end, 2)) sealed = true;
    else if (sealed) return false;
    return true;
  }

  function readPayload(type: number, length: number, payload: number[]): GanReading | null {
    switch (type) {
      case types.turn: {
        const faceIndex = TURN_BITS.findIndex((bit) => bit === (payload[6]! & 0x3f));
        const move = moveFor(faceIndex, payload[6]! >> 6);
        if (move === null) return null;
        const turn = { serial: payload[4]!, move, clock: littleEndian(payload, 0, 4) };
        return reading(queue.turns([turn]));
      }
      case types.state: {
        const facelets =
          payload.length < STATE_BYTES ? null : readGanState(payload, GAN_STATE_PLACE);
        return facelets === null ? null : reading(queue.state(payload[0]!, facelets));
      }
      case types.history: {
        const moves = payload.slice(1, length).flatMap((byte) =>
          [byte >> 4, byte & 0xf].map((turn) =>
            moveFor(
              HISTORY_FACES.findIndex((face) => face === turn >> 1),
              turn & 1,
            ),
          ),
        );
        return reading(queue.history(payload[0]!, moves));
      }
      case types.battery: {
        const percent = payload[format.batteryAt(length)]!;
        return { events: [ganBattery(percent)], send: [] };
      }
      case types.hardware: {
        const name = textOf(payload.slice(1, format.nameEnd(length)));
        if (name === null) return null;
        const gyroscope = turnedInHand || WITH_GYROSCOPE.includes(name);
        return { events: [{ kind: 'hardware', name: name || null, gyroscope }], send: [] };
      }
      case types.orientation: {
        const orientation = readGanQuaternion(payload, 0);
        if (orientation === null) return null;
        turnedInHand = true;
        return { events: [orientation], send: [] };
      }
      default:
        return types.ignored.includes(type) || sealed ? { events: [], send: [] } : null;
    }
  }

  return {
    forget: () => {
      known = null;
      queue.forget();
    },
    read: (plain) => {
      const header = magic.length + 2;
      if (magic.some((byte, index) => plain[index] !== byte)) return null;
      const length = plain[header - 1]!;
      if (length === 0 || header + length > plain.length || !isIntact(plain)) return null;
      return readPayload(plain[magic.length]!, length, plain.slice(header));
    },
  };
}

const STATE_3 = ganCommand(16, 0x68, 0x01);

export const generation3: GanGeneration = {
  service: '8653000a-43e6-47b7-9cb0-5fc21d4ae340',
  state: '8653000b-43e6-47b7-9cb0-5fc21d4ae340',
  command: '8653000c-43e6-47b7-9cb0-5fc21d4ae340',
  commands: {
    state: STATE_3,
    hardware: ganCommand(16, 0x68, 0x04),
    battery: ganCommand(16, 0x68, 0x07),
    reset: ganCommand(16, 0x68, 0x05, ...GAN_SOLVED),
  },
  asksAfterTurns: true,
  createReader: () =>
    createReader({
      types: {
        turn: 0x01,
        state: 0x02,
        history: 0x06,
        battery: 0x10,
        hardware: 0x07,
        orientation: null,
        ignored: [0x11],
      },
      magic: [0x55],
      batteryAt: () => 0,
      nameEnd: () => 6,
      hasCrc: false,
      stateCommand: STATE_3,
      historyCommand: (serial, count) => ganCommand(16, 0x68, 0x03, serial, 0, count, 0),
    }),
};

const STATE_4 = ganCommand(20, 0xdd, 0x04, 0, 0xed);

export const generation4: GanGeneration = {
  service: '00000010-0000-fff7-fff6-fff5fff4fff0',
  state: '0000fff6-0000-1000-8000-00805f9b34fb',
  command: '0000fff5-0000-1000-8000-00805f9b34fb',
  commands: {
    state: STATE_4,
    hardware: ganCommand(20, 0xdf, 0x03),
    battery: ganCommand(20, 0xdd, 0x04, 0, 0xef),
    reset: ganCommand(20, 0xd2, 0x0d, ...GAN_SOLVED),
  },
  asksAfterTurns: true,
  createReader: () =>
    createReader({
      types: {
        turn: 0x01,
        state: 0xed,
        history: 0xd1,
        battery: 0xef,
        hardware: 0xfc,
        orientation: 0xec,
        // Dates, versions and the address, sent with the name; and the one it says goodbye with.
        ignored: [0xea, 0xf5, 0xf6, 0xfa, 0xfd, 0xfe, 0xff],
      },
      magic: [],
      batteryAt: (length) => length - 1,
      nameEnd: (length) => length,
      hasCrc: true,
      stateCommand: STATE_4,
      historyCommand: (serial, count) => ganCommand(20, 0xd1, 0x04, serial, 0, count, 0),
    }),
};
