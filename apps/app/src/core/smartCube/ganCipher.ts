/**
 * How GAN cubes encrypt: AES-128-CBC with a fixed key and initial vector, the
 * first six bytes of both changed by the cube's address. A packet is at least
 * one block long and rarely a whole number of them, so its first 16 bytes are
 * encrypted and then its last 16, over what the first pass left there; each
 * pass starts again from the initial vector. Reading goes the other way round.
 */
import { createAes128 } from '../bluetooth/aes';
import type { Packet } from './types';

const BLOCK = 16;

const KEY = [
  0x01, 0x02, 0x42, 0x28, 0x31, 0x91, 0x16, 0x07, 0x20, 0x05, 0x18, 0x54, 0x42, 0x11, 0x12, 0x53,
];
const INITIAL_VECTOR = [
  0x11, 0x03, 0x32, 0x28, 0x21, 0x01, 0x76, 0x27, 0x20, 0x95, 0x78, 0x14, 0x32, 0x12, 0x02, 0x43,
];

export type GanCipher = {
  encrypt: (plain: readonly number[]) => Packet;
  decrypt: (packet: readonly number[]) => number[];
};

/** `address` is six bytes, most significant first; the cube's keys use it the other way round. */
export function createGanCipher(address: readonly number[]): GanCipher {
  if (address.length !== 6) throw new Error('A GAN cube is read with its six-byte address');
  const salted = (bytes: readonly number[]) =>
    bytes.map((byte, index) => (index < 6 ? (byte + address[5 - index]!) % 0xff : byte));
  const aes = createAes128(salted(KEY));
  const vector = salted(INITIAL_VECTOR);

  const encryptBlock = (bytes: number[], start: number) => {
    const block = bytes.slice(start, start + BLOCK).map((byte, index) => byte ^ vector[index]!);
    bytes.splice(start, BLOCK, ...aes.encryptBlock(block));
  };
  const decryptBlock = (bytes: number[], start: number) => {
    const block = aes.decryptBlock(bytes.slice(start, start + BLOCK));
    bytes.splice(start, BLOCK, ...Array.from(block, (byte, index) => byte ^ vector[index]!));
  };

  return {
    encrypt: (plain) => {
      const bytes = [...plain];
      encryptBlock(bytes, 0);
      if (bytes.length > BLOCK) encryptBlock(bytes, bytes.length - BLOCK);
      return bytes;
    },
    decrypt: (packet) => {
      const bytes = [...packet];
      if (bytes.length > BLOCK) decryptBlock(bytes, bytes.length - BLOCK);
      decryptBlock(bytes, 0);
      return bytes;
    },
  };
}
