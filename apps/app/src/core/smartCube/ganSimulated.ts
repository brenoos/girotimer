/**
 * Packets a GAN cube of generation 2 would send, really encrypted, for the
 * pretend cube in development and for the tests. `createSimulatedGanCube`
 * keeps the cube (state, serial, last turns) and answers commands:
 *
 *   const cube = createSimulatedGanCube(GAN_SIMULATED_ADDRESS);
 *   cube.turn('R2', 120)          // two packets, one per quarter turn
 *   cube.answer(packetWritten)    // what it would reply to a command
 */
import { FACES, faceOf, quartersOf, SOLVED, turned, type Facelets, type Move } from '../cube/state';
import { writeBits } from './ganBits';
import { createGanCipher } from './ganCipher';
import { writeGanState } from './ganFacelets';
import { GENERATION_2_LENGTH, GENERATION_2_STATE, GENERATION_2_TURNS } from './ganGeneration2';
import type { Packet, Quaternion } from './types';

/** The pretend cube's address: one set aside for local use, which no real cube has. */
export const GAN_SIMULATED_ADDRESS: readonly number[] = [0x02, 0x00, 0x47, 0x49, 0x52, 0x4f];
export const GAN_SIMULATED_NAME = 'GAN Simulated';

/** A quarter turn and the milliseconds since the one before. */
export type SimulatedTurn = { move: Move; elapsed: number };

function packet(
  address: readonly number[],
  type: number,
  write: (bytes: number[]) => void,
): Packet {
  const bytes = new Array<number>(GENERATION_2_LENGTH).fill(0);
  writeBits(bytes, 0, 4, type);
  write(bytes);
  return createGanCipher(address).encrypt(bytes);
}

/** `turns` are the last ones, the newest first; a cube sends seven. */
export function ganMovePacket(
  address: readonly number[],
  serial: number,
  turns: readonly SimulatedTurn[],
): Packet {
  return packet(address, 0x2, (bytes) => {
    writeBits(bytes, 4, 8, serial & 0xff);
    turns.slice(0, GENERATION_2_TURNS).forEach(({ move, elapsed }, index) => {
      writeBits(bytes, 12 + index * 5, 4, FACES.indexOf(faceOf(move)));
      writeBits(bytes, 16 + index * 5, 1, quartersOf(move) === 3 ? 1 : 0);
      // What doesn't fit in 16 bits is told as 0.
      writeBits(bytes, 47 + index * 16, 16, elapsed > 0xffff ? 0 : Math.round(elapsed));
    });
  });
}

export function ganStatePacket(
  address: readonly number[],
  serial: number,
  facelets: Facelets,
): Packet {
  return packet(address, 0x4, (bytes) => {
    writeBits(bytes, 4, 8, serial & 0xff);
    writeGanState(bytes, GENERATION_2_STATE, facelets);
  });
}

export function ganBatteryPacket(address: readonly number[], percent: number): Packet {
  return packet(address, 0x9, (bytes) => writeBits(bytes, 8, 8, percent));
}

export function ganOrientationPacket(address: readonly number[], turn: Quaternion): Packet {
  return packet(address, 0x1, (bytes) => {
    [turn.w, turn.x, turn.y, turn.z].forEach((part, index) => {
      writeBits(bytes, 4 + index * 16, 1, part < 0 ? 1 : 0);
      const size = Math.round(Math.min(Math.abs(part), 1) * 0x7fff);
      writeBits(bytes, 5 + index * 16, 15, size);
    });
  });
}

/** `name` goes up to eight letters. */
export function ganHardwarePacket(
  address: readonly number[],
  name: string,
  gyroscope: boolean,
): Packet {
  return packet(address, 0x5, (bytes) => {
    for (let index = 0; index < Math.min(name.length, 8); index++) {
      writeBits(bytes, 40 + index * 8, 8, name.charCodeAt(index));
    }
    writeBits(bytes, 104, 1, gyroscope ? 1 : 0);
  });
}

export type SimulatedGanCube = {
  /** Turns a face `elapsed` ms after the last turn: one packet per quarter turn. */
  turn: (move: Move, elapsed: number) => Packet[];
  facelets: () => Facelets;
  /** Puts the cube in a state without telling anyone, as if it had been turned while off. */
  place: (facelets: Facelets) => void;
  setBattery: (percent: number) => Packet;
  orient: (quaternion: Quaternion) => Packet;
  /** What the cube replies to a packet written to it. */
  answer: (command: readonly number[]) => Packet[];
};

export function createSimulatedGanCube(
  address: readonly number[] = GAN_SIMULATED_ADDRESS,
  { facelets: initial = SOLVED, serial: first = 0, battery: charge = 100, gyroscope = true } = {},
): SimulatedGanCube {
  const { decrypt } = createGanCipher(address);
  let facelets = initial;
  let serial = first;
  let battery = charge;
  let turns: SimulatedTurn[] = [];

  return {
    turn: (move, elapsed) => {
      const face = faceOf(move);
      const quarters = quartersOf(move);
      const quarter = quarters === 2 ? face : move;
      const times = quarters === 2 ? [elapsed, 40] : [elapsed];
      return times.map((since) => {
        facelets = turned(facelets, quarter);
        serial = (serial + 1) & 0xff;
        turns = [{ move: quarter, elapsed: since }, ...turns].slice(0, GENERATION_2_TURNS);
        return ganMovePacket(address, serial, turns);
      });
    },
    facelets: () => facelets,
    place: (next) => {
      facelets = next;
    },
    setBattery: (percent) => {
      battery = percent;
      return ganBatteryPacket(address, battery);
    },
    orient: (quaternion) => ganOrientationPacket(address, quaternion),
    answer: (command) => {
      switch (command.length < GENERATION_2_LENGTH ? null : decrypt(command)[0]) {
        case 0x04:
          return [ganStatePacket(address, serial, facelets)];
        case 0x05:
          return [ganHardwarePacket(address, 'GANgiro', gyroscope)];
        case 0x09:
          return [ganBatteryPacket(address, battery)];
        case 0x0a:
          facelets = SOLVED;
          return [];
        default:
          return [];
      }
    },
  };
}
