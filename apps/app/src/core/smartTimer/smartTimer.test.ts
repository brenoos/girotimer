import { describe, expect, it } from 'vitest';

import { createAes128 } from '../bluetooth/aes';
import { crc16Modbus } from '../bluetooth/crc';
import { buildGanPacket, GAN_STATES, parseGanPacket } from './gan';
import {
  createQiyiReader,
  createQiyiReceiver,
  encodeQiyiMessage,
  QIYI_KEY,
  qiyiAcknowledgement,
  qiyiHello,
  qiyiMacFromAdvertisement,
  qiyiMacFromName,
  qiyiRecordMessage,
  qiyiStatusMessage,
  readQiyiMessage,
} from './qiyi';
import { modelForName } from './types';

describe('GAN timer packets', () => {
  it('reads states, and the time when stopped', () => {
    expect(parseGanPacket(buildGanPacket(GAN_STATES.handsOn))).toEqual({ signal: 'handsOn' });
    expect(parseGanPacket(buildGanPacket(GAN_STATES.getSet))).toEqual({ signal: 'getSet' });
    expect(parseGanPacket(buildGanPacket(GAN_STATES.running))).toEqual({ signal: 'running' });
    expect(parseGanPacket(buildGanPacket(GAN_STATES.stopped, 72_345))).toEqual({
      signal: 'stopped',
      ms: 72_345,
    });
    expect(parseGanPacket(buildGanPacket(GAN_STATES.reset))).toEqual({ signal: 'reset' });
  });

  it('has the documented layout', () => {
    // 1:12.345 → minutes 1, seconds 12, milliseconds 345 = 0x0159 little endian.
    const packet = buildGanPacket(GAN_STATES.stopped, 72_345);
    expect(packet.slice(0, 8)).toEqual([0xfe, 8, 0x01, 4, 1, 12, 0x59, 0x01]);
    expect(packet).toHaveLength(10);
  });

  it('ignores finished, unknown and damaged packets', () => {
    expect(parseGanPacket(buildGanPacket(GAN_STATES.finished))).toBeNull();
    const damaged = buildGanPacket(GAN_STATES.stopped, 9_000);
    damaged[5] = 99;
    expect(parseGanPacket(damaged)).toBeNull();
    expect(parseGanPacket([0x00, 1, 2, 3, 4, 5])).toBeNull();
    expect(parseGanPacket([])).toBeNull();
  });
});

describe('QiYi timer messages', () => {
  const aes = createAes128(QIYI_KEY);

  it('splits messages into encrypted packets with the expected headers', () => {
    const packets = encodeQiyiMessage(qiyiRecordMessage(7, 9_876, 12_000), aes);
    // 12 header bytes + 16 payload + 2 CRC = 30 bytes → two blocks.
    expect(packets).toHaveLength(2);
    expect(packets[0]!.slice(0, 4)).toEqual([0x00, 32, 0x40, 0x00]);
    expect(packets[0]).toHaveLength(20);
    expect(packets[1]![0]).toBe(1);
    expect(packets[1]).toHaveLength(17);
  });

  it('reassembles a record across packets and asks for an acknowledgement', () => {
    const receive = createQiyiReceiver(aes);
    const [first, second] = encodeQiyiMessage(qiyiRecordMessage(7, 9_876, 12_000), aes);
    expect(receive(first!)).toBeNull();
    const message = receive(second!)!;
    expect(message).toMatchObject({ sequence: 7, command: 0x1003 });
    expect(readQiyiMessage(message)).toEqual({
      event: { signal: 'stopped', ms: 9_876 },
      acknowledge: true,
    });
    expect(qiyiAcknowledgement(message)).toEqual({
      sequence: 2,
      acknowledged: 7,
      command: 0x1003,
      payload: [0],
    });
  });

  it('reads timer states with the running time', () => {
    const receive = createQiyiReceiver(aes);
    const read = (status: number, ms: number) => {
      // 12 header bytes + 9 payload + 2 CRC: two packets.
      const results = encodeQiyiMessage(qiyiStatusMessage(3, status, ms), aes).map(receive);
      return readQiyiMessage(results[results.length - 1]!).event;
    };
    expect(read(0, 0)).toEqual({ signal: 'idle' });
    expect(read(1, 0)).toEqual({ signal: 'handsOn' }); // half a second before green
    expect(read(2, 0)).toEqual({ signal: 'getSet' });
    expect(read(3, 120)).toEqual({ signal: 'running', ms: 120 });
    expect(read(4, 9_000)).toBeNull(); // finished, before stopped
    expect(read(5, 9_000)).toEqual({ signal: 'stopped', ms: 9_000 });
  });

  it('reads idle after a solve as the reset button, and other idles as idle', () => {
    const read = createQiyiReader();
    expect(read(qiyiStatusMessage(1, 0, 0)).event).toEqual({ signal: 'idle' }); // on connecting
    expect(read(qiyiStatusMessage(2, 2, 0)).event).toEqual({ signal: 'getSet' });
    expect(read(qiyiStatusMessage(3, 3, 0)).event).toEqual({ signal: 'running', ms: 0 });
    expect(read(qiyiStatusMessage(4, 5, 9_000)).event).toEqual({ signal: 'stopped', ms: 9_000 });
    expect(read(qiyiStatusMessage(5, 0, 0)).event).toEqual({ signal: 'reset' });
    expect(read(qiyiStatusMessage(6, 0, 0)).event).toEqual({ signal: 'idle' });
    // A recorded solve also counts as the end of one.
    read(qiyiRecordMessage(7, 8_000));
    expect(read(qiyiStatusMessage(8, 0, 0)).event).toEqual({ signal: 'reset' });
  });

  it('drops packets out of order and messages with a bad CRC', () => {
    const receive = createQiyiReceiver(aes);
    const [, second] = encodeQiyiMessage(qiyiRecordMessage(7, 1, 0), aes);
    expect(receive(second!)).toBeNull();

    // A message whose CRC doesn't match its content.
    const message = qiyiStatusMessage(3, 0, 0);
    const plain = [0, 0, 0, 3, 0, 0, 0, 1, 0x10, 0x03, 0, 9, ...message.payload];
    const wrong = crc16Modbus(plain) ^ 0xffff;
    plain.push(wrong >> 8, wrong & 0xff);
    const block = [...plain, ...new Array(32 - plain.length).fill(1)];
    const packet = [
      0x00,
      plain.length + 2,
      0x40,
      0x00,
      ...aes.encryptBlock(block.slice(0, 16)),
      ...aes.encryptBlock(block.slice(16, 32)),
    ];
    expect(createQiyiReceiver(aes)(packet)).toBeNull();
  });

  it('says hello with the MAC address, last byte first', () => {
    const hello = qiyiHello('CC:A1:00:00:12:34', 'QY-Timer-1234');
    expect(hello).toMatchObject({ sequence: 1, acknowledged: 0, command: 1 });
    expect(hello.payload).toEqual([
      0, 0, 0, 0, 0, 33, 8, 0, 1, 5, 90, 0x34, 0x12, 0, 0, 0xa1, 0xcc,
    ]);
    expect(qiyiHello('CC:A1:00:00:12:34', 'QY-Timer-V2-1234').payload.slice(0, 11)).toEqual([
      0, 0, 0, 0, 0, 36, 5, 0, 4, 77, 20,
    ]);
  });

  it('finds the MAC in the advertisement or the name', () => {
    expect(qiyiMacFromAdvertisement([0x34, 0x12, 0, 0, 0xa1, 0xcc, 9])).toBe('CC:A1:00:00:12:34');
    expect(qiyiMacFromName('QY-Timer-1234')).toBe('CC:A1:00:00:12:34');
    expect(qiyiMacFromName('QY-Adapter-ab9f')).toBe('CC:A8:00:00:AB:9F');
    // A real V2 timer named QY-Timer-V2-08A8 advertised CC:A1:00:01:08:A8.
    expect(qiyiMacFromName('QY-Timer-V2-08A8')).toBe('CC:A1:00:01:08:A8');
    expect(qiyiMacFromName('GAN-Halo')).toBeNull();
  });
});

describe('modelForName', () => {
  it('recognizes GAN and QiYi timers', () => {
    expect(modelForName('GAN-a1b2')).toBe('gan');
    expect(modelForName('gan halo')).toBe('gan');
    expect(modelForName('QY-Timer-1234')).toBe('qiyi');
    expect(modelForName('QY-Adapter-5678')).toBe('qiyi');
    expect(modelForName('AirPods')).toBeNull();
    expect(modelForName(null)).toBeNull();
  });
});
