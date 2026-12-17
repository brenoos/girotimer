/**
 * A QiYi cube that only exists in memory: it says what a real one would,
 * encrypted. It shares no code with the protocol that reads it (`qiyi.ts`), so
 * a mistake there can't hide behind the same mistake here.
 */
import { createAes128 } from '../bluetooth/aes';
import { crc16Modbus } from '../bluetooth/crc';
import { SOLVED, turned, type Face, type Facelets, type Move } from '../cube/state';

const cipher = createAes128([
  0x57, 0xb1, 0xf9, 0xab, 0xcd, 0x5a, 0xe8, 0xa7, 0x9c, 0xb9, 0x8c, 0xe7, 0x57, 0x8c, 0x51, 0x08,
]);

/** The color of each face: white up, green in front, red on the right. */
const COLOR_OF: Record<Face, number> = { L: 0, R: 1, D: 2, U: 3, F: 4, B: 5 };

const CODE_OF: Partial<Record<Move, number>> = {
  "L'": 1,
  L: 2,
  "R'": 3,
  R: 4,
  "D'": 5,
  D: 6,
  "U'": 7,
  U: 8,
  "F'": 9,
  F: 10,
  "B'": 11,
  B: 12,
};

/** The turns a cube can say: quarters. */
export const QIYI_QUARTERS = Object.keys(CODE_OF) as Move[];

/** Checksum, zeros and encryption. `message` goes from the start byte to before the checksum. */
export function sealQiyi(message: readonly number[]): number[] {
  const checksum = crc16Modbus(message);
  return encryptQiyi([...message, checksum & 0xff, checksum >> 8]);
}

/** Zeros and encryption only, for messages whose checksum is wrong on purpose. */
export function encryptQiyi(message: readonly number[]): number[] {
  const padded = [...message];
  while (padded.length % 16 > 0) padded.push(0);
  return Array.from({ length: padded.length / 16 }, (_, block) => [
    ...cipher.encryptBlock(padded.slice(block * 16, block * 16 + 16)),
  ]).flat();
}

/** A packet as it was before encryption, zeros included. */
export function decryptQiyi(packet: readonly number[]): number[] {
  return Array.from({ length: packet.length / 16 }, (_, block) => [
    ...cipher.decryptBlock(packet.slice(block * 16, block * 16 + 16)),
  ]).flat();
}

export function qiyiStateBytes(facelets: Facelets): number[] {
  const bytes = new Array<number>(27).fill(0);
  [...facelets].forEach((letter, index) => {
    const color = COLOR_OF[letter as Face];
    bytes[Math.floor(index / 2)]! += index % 2 === 0 ? color : color * 16;
  });
  return bytes;
}

const clockBytes = (ticks: number) => [24, 16, 8, 0].map((shift) => (ticks >>> shift) & 0xff);

export type QiyiTurn = { move: Move; ticks: number };

export type QiyiChange = QiyiTurn & {
  facelets: Facelets;
  battery: number;
  /** Oldest first. Only the last eleven fit. */
  previous: readonly QiyiTurn[];
  needsAnswer: boolean;
};

const turnBytes = ({ move, ticks }: QiyiTurn) => [...clockBytes(ticks), CODE_OF[move]!];

/** A turn, from the start byte to before the checksum. */
export function qiyiChangeMessage(change: QiyiChange): number[] {
  const previous = change.previous.slice(-11).flatMap(turnBytes);
  const blank = new Array<number>(55 - previous.length).fill(0xff);
  return [
    ...[0xfe, 94, 3, ...clockBytes(change.ticks), ...qiyiStateBytes(change.facelets)],
    ...[CODE_OF[change.move]!, change.battery, ...blank, ...previous, change.needsAnswer ? 1 : 0],
  ];
}

/** A hello (2), a confirmation of synchronizing (4) or a state (5), to before the checksum. */
export function qiyiStateMessage(
  opcode: 2 | 4 | 5,
  { ticks, facelets, battery }: { ticks: number; facelets: Facelets; battery: number },
): number[] {
  return [0xfe, 38, opcode, ...clockBytes(ticks), ...qiyiStateBytes(facelets), 0, battery];
}

export type SimulatedQiyiCube = {
  readonly facelets: Facelets;
  /** The cube's clock, which goes back to zero at 32 bits. */
  readonly ticks: number;
  /** The opcode and the clock of everything acknowledged so far. */
  readonly acknowledged: readonly (readonly number[])[];
  battery: number;
  /** What the cube notifies in answer to a packet written to it. */
  write: (packet: readonly number[]) => number[][];
  /** Turns a face, `later` units of its clock after the last thing that happened. */
  turn: (move: Move, later?: number) => number[];
  /**
   * Both turns of a slice so fast that the second is never said: the cube asks
   * for an answer, being solved, with the state between the two. It may take
   * note of the second among the previous turns.
   */
  slice: (moves: readonly [Move, Move], noted: boolean, later?: number) => number[];
};

export function createSimulatedQiyiCube({
  address,
  facelets = SOLVED,
  ticks = 1000,
  battery = 100,
}: {
  address: readonly number[];
  facelets?: Facelets;
  ticks?: number;
  battery?: number;
}): SimulatedQiyiCube {
  let current = facelets;
  let clock = ticks;
  let isOpen = false;
  let turns: QiyiTurn[] = [];
  const acknowledged: number[][] = [];
  const backwards = [...address].reverse();

  function make(move: Move, later: number) {
    if (!CODE_OF[move]) throw new Error('A cube says quarter turns only');
    clock += later;
    const turn = { move, ticks: clock >>> 0 };
    current = turned(current, move);
    const previous = turns;
    turns = [...turns, turn].slice(-12);
    return { turn, previous };
  }

  const cube: SimulatedQiyiCube = {
    get facelets() {
      return current;
    },
    get ticks() {
      return clock >>> 0;
    },
    acknowledged,
    battery,
    write: (packet) => {
      const message = decryptQiyi(packet);
      const length = message[1]!;
      const checksum = crc16Modbus(message.slice(0, length - 2));
      if (message[0] !== 0xfe || checksum !== message[length - 2]! + message[length - 1]! * 256) {
        return [];
      }
      const state = (opcode: 2 | 4 | 5) =>
        sealQiyi(
          qiyiStateMessage(opcode, { ticks: clock, facelets: current, battery: cube.battery }),
        );
      if (length === 21) {
        isOpen = message.slice(13, 19).join() === backwards.join();
        return isOpen ? [state(2)] : [];
      }
      if (!isOpen) return [];
      if (length === 38 && message[2] === 4) {
        const letters = Object.entries(COLOR_OF);
        current = message
          .slice(7, 34)
          .flatMap((byte) => [byte & 15, byte >> 4])
          .map((color) => letters.find(([, number]) => number === color)?.[0] ?? '?')
          .join('');
        return [state(4)];
      }
      if (length === 9 && message[2] === 5) return [state(5)];
      if (length === 9) acknowledged.push(message.slice(2, 7));
      return [];
    },
    turn: (move, later = 160) => {
      const { turn, previous } = make(move, later);
      return sealQiyi(
        qiyiChangeMessage({
          ...turn,
          facelets: current,
          battery: cube.battery,
          previous,
          needsAnswer: current === SOLVED,
        }),
      );
    },
    slice: ([first, second], noted, later = 160) => {
      const { turn, previous } = make(first, later);
      const between = current;
      const kept = turns;
      make(second, 16);
      if (!noted) turns = kept;
      return sealQiyi(
        qiyiChangeMessage({
          ...turn,
          facelets: between,
          battery: cube.battery,
          previous,
          needsAnswer: true,
        }),
      );
    },
  };
  return cube;
}
