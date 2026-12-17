/**
 * QiYi Smart Timer (and the QiYi adapter for Stackmat timers). Protocol as
 * implemented in csTimer (GPL-3.0, like this app).
 *
 * A message is
 *
 *   sendSN(4)  ackSN(4)  command(2)  length(2)  payload(length)  crc(2)
 *
 * all big endian, with a MODBUS CRC over everything before it. It travels
 * AES-128 encrypted (fixed key) in 16-byte blocks padded with 0x01. The first
 * packet starts with [0x00, total length + 2, 0x40, 0x00]; the following ones
 * with their index.
 *
 * After connecting, the app sends a hello carrying the timer's MAC address.
 * The timer then reports its state (data point 4) and each finished solve
 * (data point 1), which the app acknowledges.
 */
import type { Aes128 } from '../bluetooth/aes';
import { crc16Modbus } from '../bluetooth/crc';

import type { SmartTimerEvent, SmartTimerSignal } from './types';

export const QIYI_SERVICE = '0000fd50-0000-1000-8000-00805f9b34fb';
export const QIYI_WRITE_CHARACTERISTIC = '00000001-0000-1001-8001-00805f9b07d0';
export const QIYI_READ_CHARACTERISTIC = '00000002-0000-1001-8001-00805f9b07d0';
/** Company id of QiYi's advertised manufacturer data, which holds the MAC. */
export const QIYI_COMPANY_ID = 0x0504;
export const QIYI_KEY: readonly number[] = new Array(16).fill(0x77);

const HELLO = 0x0001;
const DATA_POINT = 0x1003;

export type QiyiMessage = {
  sequence: number;
  acknowledged: number;
  command: number;
  payload: number[];
};

const word = (value: number) => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
];
const readWord = (bytes: ArrayLike<number>, offset: number) =>
  ((bytes[offset]! << 24) |
    (bytes[offset + 1]! << 16) |
    (bytes[offset + 2]! << 8) |
    bytes[offset + 3]!) >>>
  0;

/** The packets to write for a message, already encrypted. */
export function encodeQiyiMessage(message: QiyiMessage, aes: Aes128): number[][] {
  const plain = [
    ...word(message.sequence),
    ...word(message.acknowledged),
    (message.command >> 8) & 0xff,
    message.command & 0xff,
    (message.payload.length >> 8) & 0xff,
    message.payload.length & 0xff,
    ...message.payload,
  ];
  const crc = crc16Modbus(plain);
  plain.push(crc >> 8, crc & 0xff);

  const packets: number[][] = [];
  for (let offset = 0; offset < plain.length; offset += 16) {
    const block = plain.slice(offset, offset + 16);
    while (block.length < 16) block.push(0x01);
    const header = offset === 0 ? [0x00, plain.length + 2, 0x40, 0x00] : [offset >> 4];
    packets.push([...header, ...aes.encryptBlock(block)]);
  }
  return packets;
}

/**
 * Reassembles notifications into messages. Returns a message once all its
 * packets arrived and its CRC checks out; null otherwise.
 */
export function createQiyiReceiver(aes: Aes128) {
  let expected = 0;
  let length = 0;
  let collected: number[] = [];
  const reset = () => {
    expected = 0;
    collected = [];
  };

  return (packet: ArrayLike<number>): QiyiMessage | null => {
    let bytes = Array.from(packet);
    if (bytes[0] !== expected) {
      reset();
      if (bytes[0] !== 0) return null;
    }
    if (bytes[0] === 0) {
      length = bytes[1]! - 2;
      bytes = bytes.slice(4);
    } else {
      bytes = bytes.slice(1);
    }
    for (let offset = 0; offset < bytes.length; offset += 16) {
      const block = bytes.slice(offset, offset + 16);
      if (block.length < 16) {
        reset();
        return null;
      }
      collected.push(...aes.decryptBlock(block));
    }
    if (collected.length < length) {
      expected++;
      return null;
    }
    const data = collected.slice(0, length);
    reset();

    if (data.length < 14) return null;
    const payloadLength = (data[10]! << 8) | data[11]!;
    if (data.length < payloadLength + 14) return null;
    const crc = (data[payloadLength + 12]! << 8) | data[payloadLength + 13]!;
    if (crc16Modbus(data.slice(0, payloadLength + 12)) !== crc) return null;
    return {
      sequence: readWord(data, 0),
      acknowledged: readWord(data, 4),
      command: (data[8]! << 8) | data[9]!,
      payload: data.slice(12, 12 + payloadLength),
    };
  };
}

/** "CC:A1:00:00:12:34" → its six bytes in order. */
function macBytes(mac: string): number[] {
  return mac.split(':').map((pair) => parseInt(pair, 16));
}

/**
 * The first message after connecting. Newer "QY-Timer-V2" firmware answers
 * only its own header; the MAC follows, last byte first.
 */
export function qiyiHello(mac: string, name: string): QiyiMessage {
  const header = /^QY-Timer-V2-/i.test(name)
    ? [0, 0, 0, 0, 0, 36, 5, 0, 4, 77, 20]
    : [0, 0, 0, 0, 0, 33, 8, 0, 1, 5, 90];
  return {
    sequence: 1,
    acknowledged: 0,
    command: HELLO,
    payload: [...header, ...macBytes(mac).reverse()],
  };
}

/** Acknowledges a recorded solve, so the timer doesn't send it again. */
export function qiyiAcknowledgement(received: QiyiMessage): QiyiMessage {
  return {
    sequence: received.acknowledged + 1,
    acknowledged: received.sequence,
    command: received.command,
    payload: [0],
  };
}

/**
 * Timer states (data point 4), by index. csTimer names 1 "inspection", but the
 * timer sends it for the half second between placing the hands and green:
 * hands on. Finished is not a signal (the record follows).
 */
const STATUS: (SmartTimerSignal | null)[] = [
  'idle',
  'handsOn',
  'getSet',
  'running',
  null,
  'stopped',
  null,
];

/** What a message means for the app, and whether the timer expects an acknowledgement. */
export function readQiyiMessage(message: QiyiMessage): {
  event: SmartTimerEvent | null;
  acknowledge: boolean;
} {
  if (message.command !== DATA_POINT || message.payload.length < 4)
    return { event: null, acknowledge: false };
  const [dataPoint, type] = message.payload;
  const data = message.payload;
  if (dataPoint === 1 && type === 1 && data.length >= 12) {
    // A recorded solve: time at 8, inspection at 12 (milliseconds).
    return { event: { signal: 'stopped', ms: readWord(data, 8) }, acknowledge: true };
  }
  if (dataPoint === 4 && type === 4 && data.length >= 9) {
    const signal = STATUS[data[4]!] ?? null;
    if (!signal) return { event: null, acknowledge: false };
    const ms = readWord(data, 5);
    return {
      event: signal === 'running' || signal === 'stopped' ? { signal, ms } : { signal },
      acknowledge: false,
    };
  }
  return { event: null, acknowledge: false };
}

/** Statuses (data point 4) that mean a solve is under way or just ended. */
const RUNNING = 3;
const FINISHED = 4;
const STOPPED = 5;
const IDLE = 0;

/**
 * Like `readQiyiMessage`, remembering the last status: QiYi has no reset
 * signal, its reset button takes it back to idle. Idle right after a solve is
 * that reset (which can start inspection, like GAN's button); idle at any
 * other time, such as on connecting, stays a plain idle.
 */
export function createQiyiReader() {
  let previous: number | null = null;
  return (message: QiyiMessage): ReturnType<typeof readQiyiMessage> => {
    const result = readQiyiMessage(message);
    if (message.command !== DATA_POINT) return result;
    const [dataPoint, type] = message.payload;
    // A recorded solve counts as stopped, in case its status got lost.
    if (dataPoint === 1 && type === 1) previous = STOPPED;
    if (dataPoint === 4 && type === 4 && message.payload.length >= 5) {
      const status = message.payload[4]!;
      const afterSolve = previous === RUNNING || previous === FINISHED || previous === STOPPED;
      previous = status;
      if (status === IDLE && afterSolve) return { ...result, event: { signal: 'reset' } };
    }
    return result;
  };
}

/** Builds a timer message the way the timer does; used by tests and the simulated timer. */
export function qiyiStatusMessage(sequence: number, status: number, ms: number): QiyiMessage {
  return {
    sequence,
    acknowledged: 1,
    command: DATA_POINT,
    payload: [4, 4, 0, 5, status, ...word(ms)],
  };
}

export function qiyiRecordMessage(sequence: number, ms: number, inspectionMs = 0): QiyiMessage {
  return {
    sequence,
    acknowledged: 1,
    command: DATA_POINT,
    payload: [1, 1, 0, 12, 0, 0, 0, 0, ...word(ms), ...word(inspectionMs)],
  };
}

/** The MAC from advertised manufacturer data (the bytes after the company id). */
export function qiyiMacFromAdvertisement(bytes: ArrayLike<number>): string | null {
  if (bytes.length < 6) return null;
  const pairs: string[] = [];
  for (let index = 5; index >= 0; index--) pairs.push(bytes[index]!.toString(16).padStart(2, '0'));
  return pairs.join(':').toUpperCase();
}

/**
 * The MAC most QiYi timers have, from the end of their name. Used where the
 * advertisement can't be read (web browsers):
 *
 *   QY-Timer-1234     → CC:A1:00:00:12:34 (csTimer's default)
 *   QY-Timer-V2-08A8  → CC:A1:00:01:08:A8 (seen on a real V2 timer)
 *   QY-Adapter-1234   → CC:A8:00:00:12:34
 */
export function qiyiMacFromName(name: string): string | null {
  const match = /^QY-(Timer|Adapter)(-V2)?.*-([0-9A-F]{4})$/i.exec(name.trim());
  if (!match) return null;
  const vendor = match[1]!.toLowerCase() === 'adapter' ? 'CC:A8' : 'CC:A1';
  const series = match[2] ? '00:01' : '00:00';
  const suffix = match[3]!.toUpperCase();
  return `${vendor}:${series}:${suffix.slice(0, 2)}:${suffix.slice(2, 4)}`;
}
