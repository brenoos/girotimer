/**
 * GAN smart cubes, generations 2, 3 and 4. The cube notifies on one
 * characteristic and takes commands on another, both encrypted with its own
 * Bluetooth address (ganCipher.ts). A packet is a type and what it says: a
 * turn with its serial number, the whole state, the orientation, the battery
 * or the name. Each generation writes them in its own way, drawn at the head
 * of ganGeneration2.ts and ganGenerations3And4.ts; lost, repeated and shuffled
 * packets are sorted out in ganMoveQueue.ts.
 *
 * A move's `cubeMs` is null when the cube didn't say when it was: a turn that
 * came from the history (generations 3 and 4), or one more than 65 seconds
 * after the turn before it, or after turns lost for good (generation 2, where
 * times on the two sides of that null can't be compared).
 *
 * Ported from Andy Fedotov's gan-web-bluetooth (MIT).
 */
import { createGanCipher } from './ganCipher';
import type { GanGeneration } from './ganGeneration';
import { generation2 } from './ganGeneration2';
import { generation3, generation4 } from './ganGenerations3And4';
import type { CubeProtocol, CubeSession } from './types';

/** Encrypted packets are one block of AES at least. */
const SHORTEST_PACKET = 16;

function openSession(generation: GanGeneration, address: readonly number[]): CubeSession {
  const { encrypt, decrypt } = createGanCipher(address);
  const { state, battery, hardware, reset } = generation.commands;
  const reader = generation.createReader();
  return {
    // Turns only count after the first state, so it goes first.
    start: () => [state, hardware, battery].map(encrypt),
    receive: (bytes) => {
      const reading = bytes.length < SHORTEST_PACKET ? null : reader.read(decrypt(bytes));
      if (reading === null) return { events: [], send: [], valid: false };
      return { events: reading.events, send: reading.send.map(encrypt), valid: true };
    },
    request: (what) => [encrypt(what === 'state' ? state : battery)],
    reset: () => {
      reader.forget();
      return [reset, state].map(encrypt);
    },
    afterTurns: () => (generation.asksAfterTurns ? [encrypt(state)] : []),
  };
}

/**
 * One protocol per generation; a cube has the service of its own. (MoYu's 2023
 * cube has generation 2's too, but not its key: ask `isGanCubeName` as well.)
 */
export const ganProtocols: readonly CubeProtocol[] = [generation2, generation3, generation4].map(
  (generation) => ({
    brand: 'gan',
    service: generation.service,
    state: generation.state,
    command: generation.command,
    needsAddress: true,
    open: (address) => openSession(generation, address),
  }),
);

/**
 * The company ids GAN cubes advertise under: 0x0001, 0x0101, … 0xFF01. Web
 * Bluetooth only shows the manufacturer data of the ids it was asked for.
 */
export const GAN_COMPANY_IDS: readonly number[] = Array.from(
  { length: 256 },
  (_, index) => index * 256 + 1,
);

/** How much of the manufacturer data is GAN's, the address at the end. */
const ADVERTISED = 9;

/**
 * The cube's address from what it advertises, most significant byte first. Of
 * the 9 bytes after the company id, the last six are the address, backwards
 * (the first three are something else). The company id's own two bytes must
 * be taken off first, where the platform leaves them on (the raw data on iOS
 * and Android; Web Bluetooth already takes them off).
 */
export function ganAddress(manufacturerData: readonly number[]): number[] | null {
  const advertised = manufacturerData.slice(0, ADVERTISED);
  if (advertised.length < 6) return null;
  return advertised.slice(-6).reverse();
}

/**
 * Whether a device's advertised name is one GAN's cubes have: "GAN…" for most
 * ("GANi4_A26E", "GAN12uiFp-753") and "MG…" for the Monster Go 3Ai, of GAN's
 * other brand. GAN's timers are called "GAN…" too: the services tell them
 * apart. "AiCube…" is MoYu's 2023 cube, which speaks generation 2 with a key
 * of its own, and isn't read here.
 */
export function isGanCubeName(name: string | null | undefined): boolean {
  return /^(GAN|MG)/i.test(name?.trim() ?? '');
}
