/**
 * CRC-16 checksums used by Bluetooth timers and cubes. Both start at 0xFFFF:
 * GAN uses the CCITT polynomial (0x1021, most significant bit first), QiYi
 * uses MODBUS (0xA001, least significant bit first).
 */

export function crc16Ccitt(bytes: ArrayLike<number>): number {
  let crc = 0xffff;
  for (let index = 0; index < bytes.length; index++) {
    crc ^= bytes[index]! << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    }
  }
  return crc & 0xffff;
}

export function crc16Modbus(bytes: ArrayLike<number>): number {
  let crc = 0xffff;
  for (let index = 0; index < bytes.length; index++) {
    crc ^= bytes[index]!;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
    }
  }
  return crc & 0xffff;
}
