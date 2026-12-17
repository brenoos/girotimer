/** Only for the tests: pretend GAN cubes of every generation, and a link that loses packets. */
import { crc16Ccitt } from '../bluetooth/crc';
import {
  faceOf,
  quartersOf,
  SOLVED,
  turned,
  type Face,
  type Facelets,
  type Move,
} from '../cube/state';
import { writeBits } from './ganBits';
import { createGanCipher } from './ganCipher';
import { writeGanState } from './ganFacelets';
import { GAN_STATE_PLACE } from './ganGenerations3And4';
import { createSimulatedGanCube } from './ganSimulated';
import type { Packet, Quaternion } from './types';

export const TEST_ADDRESS = [0xab, 0x12, 0x34, 0x56, 0x78, 0x9a];

// Written out again here, so that a mistake in the reader's own tables shows.
const TURN_BITS: Record<Face, number> = { U: 2, R: 32, F: 8, D: 1, L: 16, B: 4 };
const HISTORY_FACES: Record<Face, number> = { U: 1, R: 5, F: 3, D: 0, L: 4, B: 2 };

export type TestCube = {
  turn: (move: Move, elapsed: number) => Packet[];
  facelets: () => Facelets;
  state: () => Packet;
  answer: (command: readonly number[]) => Packet[];
  /** What was asked of it, as plain bytes. */
  asked: number[][];
};

const littleEndianBytes = (value: number, count: number) =>
  Array.from({ length: count }, (_, index) => Math.floor(value / 256 ** index) & 0xff);

type Options = {
  serial?: number;
  clock?: number;
  /** Whether generation 4 packets end in a CRC. */
  crc?: boolean;
  /** Whether it answers when its history is asked for. */
  history?: boolean;
  name?: string;
};

/** A packet of generation 3 or 4 as the cube would send it. */
export function packetOf(
  generation: 3 | 4,
  address: readonly number[],
  type: number,
  payload: readonly number[],
  crc = true,
): Packet {
  const header = generation === 3 ? [0x55, type, payload.length] : [type, payload.length];
  const plain = [...header, ...payload];
  while (plain.length < 18) plain.push(0);
  plain.push(...(generation === 4 && crc ? littleEndianBytes(crc16Ccitt(plain), 2) : [0, 0]));
  return createGanCipher(address).encrypt(plain);
}

export function orientationPayload({ w, x, y, z }: Quaternion): number[] {
  const payload = new Array<number>(10).fill(0);
  [w, x, y, z].forEach((part, index) => {
    const bits = (part < 0 ? 0x8000 : 0) | Math.round(Math.abs(part) * 0x7fff);
    writeBits(payload, index * 16, 16, bits);
  });
  return payload;
}

export function createTestCube3Or4(generation: 3 | 4, options: Options = {}): TestCube {
  const { crc = true, history = true, name = generation === 4 ? 'GAN16ui' : 'GANi3' } = options;
  const { decrypt } = createGanCipher(TEST_ADDRESS);
  const log = new Map<number, Move>();
  let facelets = SOLVED;
  let serial = options.serial ?? 0;
  let clock = options.clock ?? 1000;
  const asked: number[][] = [];
  const send = (type: number, payload: readonly number[]) =>
    packetOf(generation, TEST_ADDRESS, type, payload, crc);

  const state = () => {
    const payload = [serial, 0, ...new Array<number>(12).fill(0)];
    writeGanState(payload, GAN_STATE_PLACE, facelets);
    return send(generation === 3 ? 0x02 : 0xed, payload);
  };

  /** Two turns to a byte, from an odd serial back; what goes below 0 comes as zeros. */
  const historyOf = (from: number, count: number) => {
    const start = from % 2 === 0 ? (from - 1) & 0xff : from;
    const nibbles = Array.from({ length: Math.min(count, 24) }, (_, index) => {
      const move = index > start ? undefined : log.get(start - index);
      if (move === undefined) return 0;
      const face = HISTORY_FACES[faceOf(move)];
      return face * 2 + (quartersOf(move) === 3 ? 1 : 0);
    });
    const payload = [start];
    for (let index = 0; index < nibbles.length; index += 2) {
      payload.push(nibbles[index]! * 16 + (nibbles[index + 1] ?? 0));
    }
    return send(generation === 3 ? 0x06 : 0xd1, payload);
  };

  return {
    asked,
    facelets: () => facelets,
    state,
    turn: (move, elapsed) => {
      facelets = turned(facelets, move);
      serial = (serial + 1) & 0xff;
      clock = (clock + elapsed) % 2 ** 32;
      log.set(serial, move);
      const direction = quartersOf(move) === 3 ? 0x40 : 0;
      const face = TURN_BITS[faceOf(move)];
      return [send(0x01, [...littleEndianBytes(clock, 4), serial, 0, direction | face])];
    },
    answer: (command) => {
      const plain = decrypt(command);
      asked.push(plain);
      const text = [...name].map((letter) => letter.charCodeAt(0));
      switch (plain.slice(0, 2).join()) {
        case '104,1':
          return [state()];
        case '104,3':
        case '209,4':
          return history ? [historyOf(plain[2]!, plain[4]!)] : [];
        case '104,4':
          return [send(0x07, [0, ...text, 0x12, 0x34])];
        case '104,7':
          return [send(0x10, [88])];
        case '221,4':
          return [plain[3] === 0xed ? state() : send(0xef, [0, 88])];
        case '223,3':
          return [send(0xfe, [0, 0x10]), send(0xfc, [0, ...text])];
        case '104,5':
        case '210,13':
          facelets = SOLVED;
          return [];
        default:
          throw new Error(`Not a command: ${plain.join(' ')}`);
      }
    },
  };
}

export function createTestCube2(options: { serial?: number } = {}): TestCube {
  const cube = createSimulatedGanCube(TEST_ADDRESS, options);
  const { decrypt, encrypt } = createGanCipher(TEST_ADDRESS);
  const asked: number[][] = [];
  const askForState = encrypt([0x04, ...new Array<number>(19).fill(0)]);
  return {
    asked,
    turn: cube.turn,
    facelets: cube.facelets,
    state: () => cube.answer(askForState)[0]!,
    answer: (command) => {
      asked.push(decrypt(command));
      return cube.answer(command);
    },
  };
}

/** Numbers from 0 to 1, always the same ones for a seed. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}
