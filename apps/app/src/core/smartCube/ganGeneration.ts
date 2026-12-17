import type { SmartCubeEvent } from './types';
import { bitsOf } from './ganBits';
import type { Delivered, Outcome, Wanted } from './ganMoveQueue';

/** What one packet said and what to answer with, before it is encrypted. */
export type GanReading = { events: SmartCubeEvent[]; send: number[][] };

/** Reads the packets of one connection, already decrypted. */
export type GanReader = {
  /** Null when the bytes make no sense. */
  read: (plain: readonly number[]) => GanReading | null;
  /** The cube was told it is solved: turns count again from its next state. */
  forget: () => void;
};

export type GanGeneration = {
  service: string;
  state: string;
  command: string;
  commands: { state: number[]; battery: number[]; hardware: number[]; reset: number[] };
  /**
   * Whether its state is asked for after turns: it says which turns it has made, and a
   * lost one is then asked for from its history. Generation 2 tells the last turns again
   * with the next one instead.
   */
  asksAfterTurns: boolean;
  createReader: () => GanReader;
};

/** A command is as long as the packet it goes in, filled with zeros. */
export function ganCommand(length: number, ...bytes: number[]): number[] {
  return [...bytes, ...new Array<number>(length - bytes.length).fill(0)];
}

/** "The cube is solved now", the same in every generation after its first bytes. */
export const GAN_SOLVED = [0x05, 0x39, 0x77, 0, 0, 0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0, 0, 0];

/** How far from 1 the length of a quaternion may be. */
const QUATERNION_SLACK = 0.05;

/** Four numbers of 16 bits from bit `start`, the first bit the sign: w, x, y, z. */
export function readGanQuaternion(plain: readonly number[], start: number): SmartCubeEvent | null {
  const part = (index: number) => {
    const bits = bitsOf(plain, start + index * 16, 16);
    // `+ 0` turns −0 into 0.
    return ((bits & 0x8000 ? -1 : 1) * (bits & 0x7fff)) / 0x7fff + 0;
  };
  const quaternion = { w: part(0), x: part(1), y: part(2), z: part(3) };
  const length = Math.hypot(quaternion.w, quaternion.x, quaternion.y, quaternion.z);
  return Math.abs(length - 1) > QUATERNION_SLACK ? null : { kind: 'orientation', quaternion };
}

/** A cube charging may say a little more than 100. */
export function ganBattery(percent: number): SmartCubeEvent {
  return { kind: 'battery', percent: Math.min(percent, 100) };
}

/** What a queue delivered, as events, and what it wants, as commands. */
export function ganReading(
  { delivered, wanted }: Outcome,
  timeOf: (move: Delivered & { kind: 'move' }) => number | null,
  commandFor: (wanted: Wanted) => number[],
  onJump: () => void = () => {},
): GanReading {
  const events = delivered.map((item): SmartCubeEvent => {
    if (item.kind === 'move') return { kind: 'move', move: item.move, cubeMs: timeOf(item) };
    if (item.jumped) onJump();
    return { kind: 'state', facelets: item.facelets };
  });
  return { events, send: wanted === null ? [] : [commandFor(wanted)] };
}
