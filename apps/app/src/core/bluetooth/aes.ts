/**
 * AES-128 on single 16-byte blocks (ECB), as Bluetooth timers and cubes use
 * it: each block of a message is encrypted on its own with a fixed key.
 * Follows FIPS-197; tested against its appendix vectors.
 */

const SUBSTITUTION = new Uint8Array(256);
const INVERSE_SUBSTITUTION = new Uint8Array(256);

// Builds the S-box from the multiplicative inverse in GF(2^8) and the affine
// transform, instead of pasting the 256-entry table.
(() => {
  let product = 1;
  let inverse = 1;
  do {
    // product × 3, and inverse ÷ 3, walk every non-zero field element.
    product = product ^ ((product << 1) & 0xff) ^ (product & 0x80 ? 0x1b : 0);
    inverse ^= inverse << 1;
    inverse ^= inverse << 2;
    inverse ^= inverse << 4;
    inverse &= 0xff;
    if (inverse & 0x80) inverse ^= 0x09;
    const rotate = (value: number, shift: number) =>
      ((value << shift) | (value >> (8 - shift))) & 0xff;
    const substituted =
      inverse ^
      rotate(inverse, 1) ^
      rotate(inverse, 2) ^
      rotate(inverse, 3) ^
      rotate(inverse, 4) ^
      0x63;
    SUBSTITUTION[product] = substituted;
    INVERSE_SUBSTITUTION[substituted] = product;
  } while (product !== 1);
  SUBSTITUTION[0] = 0x63;
  INVERSE_SUBSTITUTION[0x63] = 0;
})();

/** Multiplication by 2 in GF(2^8). */
function double(value: number): number {
  return ((value << 1) ^ (value & 0x80 ? 0x1b : 0)) & 0xff;
}

function multiply(value: number, factor: number): number {
  let result = 0;
  let power = value;
  for (let remaining = factor; remaining > 0; remaining >>= 1) {
    if (remaining & 1) result ^= power;
    power = double(power);
  }
  return result;
}

/** The 11 round keys (176 bytes) for a 16-byte key. */
function expandKey(key: ArrayLike<number>): Uint8Array {
  if (key.length !== 16) throw new Error('AES-128 needs a 16-byte key');
  const expanded = new Uint8Array(176);
  for (let index = 0; index < 16; index++) expanded[index] = key[index]!;
  let roundConstant = 1;
  for (let offset = 16; offset < 176; offset += 4) {
    let word = [
      expanded[offset - 4]!,
      expanded[offset - 3]!,
      expanded[offset - 2]!,
      expanded[offset - 1]!,
    ];
    if (offset % 16 === 0) {
      word = [
        SUBSTITUTION[word[1]!]! ^ roundConstant,
        SUBSTITUTION[word[2]!]!,
        SUBSTITUTION[word[3]!]!,
        SUBSTITUTION[word[0]!]!,
      ];
      roundConstant = double(roundConstant);
    }
    for (let byte = 0; byte < 4; byte++) {
      expanded[offset + byte] = expanded[offset - 16 + byte]! ^ word[byte]!;
    }
  }
  return expanded;
}

function addRoundKey(state: Uint8Array, roundKeys: Uint8Array, round: number) {
  for (let index = 0; index < 16; index++) state[index]! ^= roundKeys[round * 16 + index]!;
}

/** State is column-major: byte `row + 4 × column`. */
function shiftRows(state: Uint8Array, inverse: boolean) {
  const copy = state.slice();
  for (let row = 1; row < 4; row++) {
    for (let column = 0; column < 4; column++) {
      const from = inverse ? (column - row + 4) % 4 : (column + row) % 4;
      state[row + 4 * column] = copy[row + 4 * from]!;
    }
  }
}

function mixColumns(state: Uint8Array, inverse: boolean) {
  const factors = inverse ? [14, 11, 13, 9] : [2, 3, 1, 1];
  for (let column = 0; column < 4; column++) {
    const cells = [0, 1, 2, 3].map((row) => state[row + 4 * column]!);
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let offset = 0; offset < 4; offset++) {
        value ^= multiply(cells[(row + offset) % 4]!, factors[offset]!);
      }
      state[row + 4 * column] = value;
    }
  }
}

export type Aes128 = {
  encryptBlock: (block: ArrayLike<number>) => Uint8Array;
  decryptBlock: (block: ArrayLike<number>) => Uint8Array;
};

export function createAes128(key: ArrayLike<number>): Aes128 {
  const roundKeys = expandKey(key);
  const toState = (block: ArrayLike<number>) => {
    if (block.length !== 16) throw new Error('AES works on 16-byte blocks');
    return Uint8Array.from(block);
  };
  return {
    encryptBlock: (block) => {
      const state = toState(block);
      addRoundKey(state, roundKeys, 0);
      for (let round = 1; round <= 10; round++) {
        for (let index = 0; index < 16; index++) state[index] = SUBSTITUTION[state[index]!]!;
        shiftRows(state, false);
        if (round < 10) mixColumns(state, false);
        addRoundKey(state, roundKeys, round);
      }
      return state;
    },
    decryptBlock: (block) => {
      const state = toState(block);
      addRoundKey(state, roundKeys, 10);
      for (let round = 9; round >= 0; round--) {
        shiftRows(state, true);
        for (let index = 0; index < 16; index++) {
          state[index] = INVERSE_SUBSTITUTION[state[index]!]!;
        }
        addRoundKey(state, roundKeys, round);
        if (round > 0) mixColumns(state, true);
      }
      return state;
    },
  };
}
