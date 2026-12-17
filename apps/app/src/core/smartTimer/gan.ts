/**
 * GAN Smart Timer and GAN Halo. The timer notifies its state on one
 * characteristic; each packet is
 *
 *   FE  length  01  state  [minutes seconds milliseconds(2, little endian)]  crc(2, little endian)
 *
 * where `length` counts the bytes after itself and the CRC (CCITT-FALSE)
 * covers everything from byte 2 up to the CRC. Protocol from Andy Fedotov's
 * gan-web-bluetooth (MIT).
 */
import { crc16Ccitt } from '../bluetooth/crc';

import type { SmartTimerEvent, SmartTimerSignal } from './types';

export const GAN_SERVICE = '0000fff0-0000-1000-8000-00805f9b34fb';
export const GAN_STATE_CHARACTERISTIC = '0000fff5-0000-1000-8000-00805f9b34fb';

const MAGIC = 0xfe;

/** Timer state codes. 0 (disconnect) and 7 (finished, right after stopped) are not signals. */
const SIGNALS: Record<number, SmartTimerSignal> = {
  1: 'getSet',
  2: 'handsOff',
  3: 'running',
  4: 'stopped',
  5: 'reset',
  6: 'handsOn',
};

/** Reads one notification, or null when it isn't a valid timer packet. */
export function parseGanPacket(bytes: ArrayLike<number>): SmartTimerEvent | null {
  if (bytes.length < 6 || bytes[0] !== MAGIC) return null;
  const crc = bytes[bytes.length - 2]! | (bytes[bytes.length - 1]! << 8);
  if (crc16Ccitt(Array.prototype.slice.call(bytes, 2, bytes.length - 2)) !== crc) return null;
  const signal = SIGNALS[bytes[3]!];
  if (!signal) return null;
  if (signal !== 'stopped') return { signal };
  if (bytes.length < 10) return null;
  const minutes = bytes[4]!;
  const seconds = bytes[5]!;
  const milliseconds = bytes[6]! | (bytes[7]! << 8);
  return { signal, ms: minutes * 60_000 + seconds * 1000 + milliseconds };
}

/** Builds a packet the way the timer does; used by tests and the simulated timer. */
export function buildGanPacket(state: number, ms?: number): number[] {
  const body = [0x01, state];
  if (ms !== undefined) {
    const milliseconds = ms % 1000;
    body.push(Math.floor(ms / 60_000), Math.floor((ms % 60_000) / 1000));
    body.push(milliseconds & 0xff, milliseconds >> 8);
  }
  const crc = crc16Ccitt(body);
  return [MAGIC, body.length + 2, ...body, crc & 0xff, crc >> 8];
}

/** State codes, for building packets. */
export const GAN_STATES = {
  getSet: 1,
  handsOff: 2,
  running: 3,
  stopped: 4,
  reset: 5,
  handsOn: 6,
  finished: 7,
} as const;
