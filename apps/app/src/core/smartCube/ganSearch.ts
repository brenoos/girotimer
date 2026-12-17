/**
 * Finding out a GAN cube's address. Its packets are encrypted with it and
 * browsers hide it, and nobody knows their cube's by heart. But the name of
 * generation 4's ends with the last two bytes ("GANi4_A26E"), the first three
 * are the maker of its chip's, and that leaves a few thousand: the right one
 * is the only one that makes sense of what the cube says.
 */
import { generation2 } from './ganGeneration2';
import type { CubeProtocol, CubeSession } from './types';

/** What is registered to WCH (Nanjing Qinheng), whose chip the cubes recorded have. */
const CHIP_PREFIXES = [
  0x0c3d5e, 0x546c50, 0x10a71a, 0x18f055, 0x2c37fb, 0x3cab72, 0x50547b, 0x50f8ad, 0x5414a7,
  0x5c5310, 0x701988, 0x9c7f64, 0xc817f5, 0xd00c5e, 0xdc045a, 0xdc3262, 0xe04e7a, 0xe466e5,
  0xf40393, 0xf4de4d,
] as const;

/** Addresses to try, one at a time: there may be too many for a list. */
type Guesses = { count: number; at: (index: number) => number[] };

const bytesOf = (value: number, count: number) =>
  Array.from({ length: count }, (_, index) => (value >> (8 * (count - 1 - index))) & 0xff);

/** What the address of a cube with this name may be; null when nothing is known of it. */
export function ganGuesses(name: string): Guesses | null {
  const trimmed = name.trim();
  const ending = /_([0-9a-f]{4})$/i.exec(trimmed)?.[1];
  if (ending !== undefined) {
    const last = bytesOf(parseInt(ending, 16), 2);
    return {
      count: CHIP_PREFIXES.length * 256,
      at: (index) => [...bytesOf(CHIP_PREFIXES[index >> 8]!, 3), index & 0xff, ...last],
    };
  }
  // The first of them were all numbered from here.
  if (/^GANic/i.test(trimmed)) {
    return { count: 0x10000, at: (index) => [0xab, 0x12, 0x34, 0x00, ...bytesOf(index, 2)] };
  }
  return null;
}

/** How many different packets must make sense. Generation 2's have no check sum. */
const ENOUGH = 3;
const ENOUGH_UNSEALED = 12;
/** More than these are of no use. */
const MOST_PACKETS = 200;
/** Packets to begin from before giving up: one may be noise, or have come twice. */
const MOST_STARTS = 4;

export type GanSearch = {
  /** A packet the cube sent, as it came. */
  hear: (packet: readonly number[]) => void;
  /** Works for a while. True when there is nothing more to do until the cube says more. */
  step: (budgetMs: number, now?: () => number) => boolean;
  /** The address, once it is sure. */
  address: () => number[] | null;
  /** None of those it could be makes sense of the cube. */
  failed: () => boolean;
};

export function createGanSearch(protocol: CubeProtocol, name: string): GanSearch | null {
  const guesses = ganGuesses(name);
  if (!guesses || protocol.brand !== 'gan' || !protocol.needsAddress) return null;
  const enough = protocol.service === generation2.service ? ENOUGH_UNSEALED : ENOUGH;

  let packets: (readonly number[])[] = [];
  const heard = new Set<string>();
  let left: { address: number[]; session: CubeSession }[] = [];
  /** The next address to try, with the first packet. */
  let next = 0;
  /** How many packets those left were tried with. */
  let tried = 0;
  let starts = 0;
  let found: number[] | null = null;
  let failed = false;

  const startOver = () => {
    packets = packets.slice(1);
    left = [];
    next = 0;
    tried = 0;
    starts += 1;
    failed = starts >= MOST_STARTS;
  };

  return {
    hear: (packet) => {
      const key = packet.join();
      if (found !== null || failed || heard.size >= MOST_PACKETS || heard.has(key)) return;
      heard.add(key);
      packets.push([...packet]);
    },
    step: (budgetMs, now = () => performance.now()) => {
      const until = now() + budgetMs;
      while (found === null && !failed && packets.length > tried) {
        const packet = packets[tried]!;
        if (tried === 0) {
          while (next < guesses.count) {
            const address = guesses.at(next++);
            const session = protocol.open(address, name);
            if (session.receive(packet).valid) left.push({ address, session });
            if (now() >= until) return false;
          }
        } else {
          left = left.filter(({ session }) => session.receive(packet).valid);
        }
        tried += 1;
        if (left.length === 0) startOver();
        else if (left.length === 1 && tried >= enough) found = left[0]!.address;
        if (now() >= until) return false;
      }
      return true;
    },
    address: () => found,
    failed: () => failed,
  };
}
