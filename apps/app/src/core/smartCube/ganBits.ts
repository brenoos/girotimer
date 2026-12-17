/** GAN packets are read in groups of bits, most significant first, that don't fall on bytes. */

/** Reads `length` bits (up to 32) from bit `start`. Past the end there are only zeros. */
export function bitsOf(bytes: ArrayLike<number>, start: number, length: number): number {
  let value = 0;
  for (let position = start; position < start + length; position++) {
    const byte = bytes[position >> 3] ?? 0;
    value = value * 2 + ((byte >> (7 - (position & 7))) & 1);
  }
  return value;
}

/** Writes `value` in `length` bits from bit `start`. */
export function writeBits(bytes: number[], start: number, length: number, value: number) {
  for (let offset = 0; offset < length; offset++) {
    const position = start + offset;
    const mask = 1 << (7 - (position & 7));
    const bit = Math.floor(value / 2 ** (length - 1 - offset)) & 1;
    bytes[position >> 3] = ((bytes[position >> 3] ?? 0) & ~mask) | (bit ? mask : 0);
  }
}

/** An unsigned number of `count` bytes, least significant first. */
export function littleEndian(bytes: ArrayLike<number>, start: number, count: number): number {
  let value = 0;
  for (let index = count - 1; index >= 0; index--)
    value = value * 256 + (bytes[start + index] ?? 0);
  return value;
}

/** Text in ASCII, without the zeros and spaces around it; null when it isn't text. */
export function textOf(bytes: ArrayLike<number>): string | null {
  const text = String.fromCharCode(...Array.from(bytes)).replace(/^[\0 ]+|[\0 ]+$/g, '');
  return /^[\x20-\x7e]*$/.test(text) ? text : null;
}
