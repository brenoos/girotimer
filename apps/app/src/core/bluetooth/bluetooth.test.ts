import { describe, expect, it } from 'vitest';

import { createAes128 } from './aes';
import { crc16Ccitt, crc16Modbus } from './crc';

const bytes = (hex: string) => Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
const hex = (values: ArrayLike<number>) =>
  Array.from(values, (value) => value.toString(16).padStart(2, '0')).join('');

describe('CRC-16', () => {
  // Check values for the ASCII string "123456789".
  const digits = Array.from('123456789', (character) => character.charCodeAt(0));

  it('computes CCITT-FALSE', () => {
    expect(crc16Ccitt(digits)).toBe(0x29b1);
  });

  it('computes MODBUS', () => {
    expect(crc16Modbus(digits)).toBe(0x4b37);
  });
});

describe('AES-128', () => {
  it('matches FIPS-197 appendix C.1', () => {
    const aes = createAes128(bytes('000102030405060708090a0b0c0d0e0f'));
    const cipher = aes.encryptBlock(bytes('00112233445566778899aabbccddeeff'));
    expect(hex(cipher)).toBe('69c4e0d86a7b0430d8cdb78070b4c55a');
    expect(hex(aes.decryptBlock(cipher))).toBe('00112233445566778899aabbccddeeff');
  });

  it('matches FIPS-197 appendix B', () => {
    const aes = createAes128(bytes('2b7e151628aed2a6abf7158809cf4f3c'));
    expect(hex(aes.encryptBlock(bytes('3243f6a8885a308d313198a2e0370734')))).toBe(
      '3925841d02dc09fbdc118597196a0b32',
    );
  });

  it('round-trips with the QiYi key', () => {
    const aes = createAes128(new Array(16).fill(0x77));
    const block = Array.from({ length: 16 }, (_, index) => index * 7);
    expect(Array.from(aes.decryptBlock(aes.encryptBlock(block)))).toEqual(block);
  });
});
