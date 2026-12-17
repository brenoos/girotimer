import { describe, expect, it } from 'vitest';

import gan12ui from './fixtures/gan12ui.json';
import gan16ui from './fixtures/gan16ui.json';
import gani4 from './fixtures/gani4.json';
import ganic from './fixtures/ganic.json';
import { ganProtocols } from './gan';
import { createGanSearch, ganGuesses } from './ganSearch';

type Fixture = { name: string; generation: number; address: number[]; packets: string[] };
const bytesOf = (hex: string) =>
  Array.from({ length: hex.length / 2 }, (_, index) =>
    parseInt(hex.slice(index * 2, index * 2 + 2), 16),
  );
const protocolOf = ({ generation }: Fixture) => ganProtocols[generation - 2]!;

/** What is found, having heard these packets, and how many it took. */
function found(fixture: Fixture, packets: readonly string[], name = fixture.name) {
  const search = createGanSearch(protocolOf(fixture), name)!;
  let count = 0;
  for (const packet of packets) {
    search.hear(bytesOf(packet));
    count += 1;
    while (!search.step(1000));
    if (search.address() !== null || search.failed()) break;
  }
  return { address: search.address(), failed: search.failed(), count };
}

describe('what the address may be', () => {
  it("has the bytes of the name at the end, and the chip maker's at the start", () => {
    const guesses = ganGuesses('GANi4_A26E')!;
    expect(guesses.count).toBe(20 * 256);
    expect(guesses.at(0)).toEqual([0x0c, 0x3d, 0x5e, 0, 0xa2, 0x6e]);
    expect(guesses.at(0xbd)).toEqual(gani4.address);
    expect(guesses.at(256 + 0x89).slice(0, 4)).toEqual([0x54, 0x6c, 0x50, 0x89]);
    const all = Array.from({ length: guesses.count }, (_, index) => guesses.at(index).join());
    expect(new Set(all).size).toBe(guesses.count);
  });

  it('is not known of cubes that do not say', () => {
    for (const name of ['GAN12uiFp-753', 'GAN12ui--B3C', 'MG3Ai', 'GANi4_A26', '']) {
      expect(ganGuesses(name)).toBeNull();
    }
    expect(createGanSearch(protocolOf(gan12ui), gan12ui.name)).toBeNull();
  });
});

describe('finding it, with what real cubes sent', () => {
  for (const fixture of [gani4, gan16ui] as Fixture[]) {
    it(`takes three packets of a ${fixture.name}`, () => {
      const result = found(fixture, fixture.packets);
      expect(result).toEqual({ address: fixture.address, failed: false, count: 3 });
    });

    it(`takes any of the packets of a ${fixture.name}`, () => {
      for (let start = 5; start < 100; start += 19) {
        expect(found(fixture, fixture.packets.slice(start)).address).toEqual(fixture.address);
      }
    });
  }

  it('finds the older ones too, with more of them', () => {
    const result = found(ganic as Fixture, ganic.packets);
    expect(result.address).toEqual(ganic.address);
    expect(result.count).toBeGreaterThanOrEqual(12);
  }, 60_000);

  it('does not count a packet twice', () => {
    const [first, second] = gani4.packets as [string, string];
    expect(found(gani4 as Fixture, [first, first, second, first, second]).address).toBeNull();
  });

  it('starts over when the first one was noise', () => {
    const noise = '00112233445566778899aabbccddeeff00112233';
    expect(found(gani4 as Fixture, [noise, ...gani4.packets]).address).toEqual(gani4.address);
  });

  it('gives up on a cube that is none of them', () => {
    const result = found(gani4 as Fixture, gani4.packets, 'GANi4_A26F');
    expect(result).toMatchObject({ address: null, failed: true });
  });

  it('works a little at a time', () => {
    const search = createGanSearch(protocolOf(gani4 as Fixture), gani4.name)!;
    gani4.packets.slice(0, 5).forEach((packet) => search.hear(bytesOf(packet)));
    let clock = 0;
    let steps = 0;
    while (!search.step(8, () => (clock += 1))) steps += 1;
    expect(steps).toBeGreaterThan(100);
    expect(search.address()).toEqual(gani4.address);
  });

  it('has nothing to do before the cube says something', () => {
    const search = createGanSearch(protocolOf(gani4 as Fixture), gani4.name)!;
    expect(search.step(8)).toBe(true);
    expect(search.address()).toBeNull();
    expect(search.failed()).toBe(false);
  });
});
