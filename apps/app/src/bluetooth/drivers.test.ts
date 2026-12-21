import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import gan12ui from '@/core/smartCube/fixtures/gan12ui.json';
import gani4 from '@/core/smartCube/fixtures/gani4.json';
import { createGanCipher } from '@/core/smartCube/ganCipher';
import { generation2 } from '@/core/smartCube/ganGeneration2';
import { generation4 } from '@/core/smartCube/ganGenerations3And4';
import { qiyiAddress, qiyiProtocol } from '@/core/smartCube/qiyi';
import { createSimulatedQiyiCube } from '@/core/smartCube/qiyiSimulated';
import { SOLVED } from '@/core/cube/state';

import { connectDevice } from './drivers';
import type { Transport } from './types';

const bytesOf = (hex: string) =>
  Array.from({ length: hex.length / 2 }, (_, index) =>
    parseInt(hex.slice(index * 2, index * 2 + 2), 16),
  );

/** A real i4, as recorded: it says things as it is turned, and can be spoken to with its address. */
function recordedCube({ speaks = true, every = 60, recording = gani4 } = {}) {
  const written: number[][] = [];
  let drop = () => {};
  let timer: ReturnType<typeof setInterval> | undefined;
  const transport: Transport = {
    availability: async () => 'ready',
    search: async () => () => {},
    known: async () => [],
    choosesDevice: true,
    connect: async (_, onDisconnect) => {
      drop = () => {
        clearInterval(timer);
        onDisconnect();
      };
      return {
        services: [recording.generation === 2 ? generation2.service : generation4.service],
        subscribe: async (_service, _characteristic, onValue) => {
          if (!speaks) return;
          let index = 0;
          timer = setInterval(() => {
            onValue(bytesOf(recording.packets[index++ % recording.packets.length]!));
          }, every);
        },
        write: async (_service, _characteristic, bytes) => void written.push(bytes),
        disconnect: async () => clearInterval(timer),
      };
    },
  };
  return { transport, written, drop: () => drop() };
}

const listeners = () => ({ onTimer: vi.fn(), onCube: vi.fn(), onDisconnect: vi.fn() });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Runs the clock until the promise is settled. */
async function settled<Value>(promise: Promise<Value>, longestMs = 60_000) {
  let result: { value: Value } | { error: Error } | null = null;
  promise.then(
    (value) => (result = { value }),
    (error: Error) => (result = { error }),
  );
  for (let passed = 0; result === null && passed < longestMs; passed += 20) {
    await vi.advanceTimersByTimeAsync(20);
  }
  return result as { value: Value } | { error: Error } | null;
}

describe('a cube whose address the browser hides', () => {
  it('is connected without asking for it', async () => {
    const cube = recordedCube();
    const on = listeners();
    const device = { id: 'opaque', name: gani4.name };
    const result = await settled(connectDevice(cube.transport, device, on));
    expect(result).toMatchObject({ value: { kind: 'cube', brand: 'gan', address: gani4.address } });
    // Also what it said while that was being found out.
    expect(on.onCube.mock.calls.map(([signal]) => signal.kind)).toContain('jump');
    // Spoken to only with the right one: anything else would be noise to it.
    const { decrypt } = createGanCipher(gani4.address);
    expect(decrypt(cube.written[0]!).slice(0, 4)).toEqual([0xdd, 0x04, 0, 0xed]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(on.onCube).toHaveBeenCalled();
  });

  it('is asked for its address when the name says nothing of it', async () => {
    const cube = recordedCube();
    const result = connectDevice(
      cube.transport,
      { id: 'opaque', name: 'GAN12ui--B3C' },
      listeners(),
    );
    expect(await settled(result)).toMatchObject({ error: { message: 'address needed' } });
  });

  it('is asked for it when it is none of those it could be', async () => {
    const cube = recordedCube();
    const result = connectDevice(cube.transport, { id: 'opaque', name: 'GANi4_A26F' }, listeners());
    expect(await settled(result)).toMatchObject({ error: { message: 'address needed' } });
    expect(cube.written).toEqual([]);
  });

  it('finds it when the one saved is wrong', async () => {
    const cube = recordedCube();
    const device = { id: 'opaque', name: gani4.name, address: [1, 2, 3, 4, 5, 6] };
    expect(await settled(connectDevice(cube.transport, device, listeners()))).toMatchObject({
      value: { address: gani4.address },
    });
  });

  it('is only believed once it says its whole state', async () => {
    // A byte off, some of what it says still seems to make sense: a quarter of the times, with this one.
    const on = listeners();
    for (let wrong = 1; wrong <= 24; wrong++) {
      const cube = recordedCube({ recording: gan12ui });
      const address = gan12ui.address.map((byte, index) =>
        index === 4 ? (byte + wrong) & 255 : byte,
      );
      const result = connectDevice(
        cube.transport,
        { id: 'opaque', name: gan12ui.name, address },
        on,
      );
      expect(await settled(result)).toMatchObject({ error: { message: 'address needed' } });
    }
    expect(on.onCube).not.toHaveBeenCalled();
    const right = recordedCube({ recording: gan12ui });
    const device = { id: 'opaque', name: gan12ui.name, address: gan12ui.address };
    expect(await settled(connectDevice(right.transport, device, on))).toMatchObject({
      value: { address: gan12ui.address },
    });
  }, 60_000);

  it('is not searched for once it is not wanted', async () => {
    const cube = recordedCube({ speaks: false });
    const on = { ...listeners(), isOver: () => true };
    const result = connectDevice(cube.transport, { id: 'opaque', name: gani4.name }, on);
    expect(await settled(result, 1000)).toMatchObject({ error: {} });
  });

  it('is waited for a while when it is silent', async () => {
    const cube = recordedCube({ speaks: false });
    const result = connectDevice(cube.transport, { id: 'opaque', name: gani4.name }, listeners());
    expect(await settled(result)).toMatchObject({ error: { message: 'no answer' } });
  });

  it('is not waited for once it is gone', async () => {
    const cube = recordedCube({ speaks: false });
    const result = connectDevice(cube.transport, { id: 'opaque', name: gani4.name }, listeners());
    await vi.advanceTimersByTimeAsync(500);
    cube.drop();
    expect(await settled(result, 1000)).toMatchObject({ error: { message: 'no answer' } });
  });
});

describe('a QiYi cube', () => {
  it('is believed once it says its whole state', async () => {
    const name = 'QY-QYSC-S-01A4';
    const cube = createSimulatedQiyiCube({ address: qiyiAddress(name)! });
    let notify: (bytes: number[]) => void = () => {};
    const transport: Transport = {
      availability: async () => 'ready',
      search: async () => () => {},
      known: async () => [],
      choosesDevice: true,
      connect: async () => ({
        services: [qiyiProtocol.service],
        subscribe: async (_service, _characteristic, onValue) => void (notify = onValue),
        write: async (_service, _characteristic, bytes) => {
          const answers = cube.write(bytes);
          setTimeout(() => answers.forEach((packet) => notify(packet)), 40);
        },
        disconnect: async () => {},
      }),
    };
    const on = listeners();
    expect(await settled(connectDevice(transport, { id: 'opaque', name }, on))).toMatchObject({
      value: { kind: 'cube', brand: 'qiyi' },
    });
    expect(on.onCube).toHaveBeenCalledWith({ kind: 'jump', facelets: SOLVED });
    notify(cube.turn('R'));
    expect(on.onCube).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'move', move: 'R' }),
    );
  });

  it('is said hello in short writes where a write carries 20 bytes', async () => {
    const name = 'QY-QYSC-A-7435';
    const cube = createSimulatedQiyiCube({ address: qiyiAddress(name)! });
    let notify: (bytes: number[]) => void = () => {};
    const sizes: number[] = [];
    /** The hello, of two blocks, as the cube puts it together again. */
    let hello: number[] | null = [];
    const transport: Transport = {
      availability: async () => 'ready',
      search: async () => () => {},
      known: async () => [],
      choosesDevice: true,
      connect: async () => ({
        services: [qiyiProtocol.service],
        writeLimit: 20,
        subscribe: async (_service, _characteristic, onValue) => void (notify = onValue),
        write: async (_service, _characteristic, bytes) => {
          sizes.push(bytes.length);
          let whole = bytes;
          if (hello) {
            hello.push(...bytes);
            if (hello.length < 32) return;
            whole = hello;
            hello = null;
          }
          const answers = cube.write(whole);
          setTimeout(() => answers.forEach((packet) => notify(packet)), 40);
        },
        disconnect: async () => {},
      }),
    };
    const on = listeners();
    expect(await settled(connectDevice(transport, { id: 'opaque', name }, on))).toMatchObject({
      value: { kind: 'cube', brand: 'qiyi' },
    });
    expect(sizes.slice(0, 2)).toEqual([16, 16]);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(20);
  });
});
