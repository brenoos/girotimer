import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FoundDevice, Link } from '@/bluetooth/types';
import { generation2 } from '@/core/smartCube/ganGeneration2';
import { createSimulatedGanCube, GAN_SIMULATED_ADDRESS } from '@/core/smartCube/ganSimulated';
import { buildGanPacket, GAN_STATES } from '@/core/smartTimer/gan';

type Peer = { closed: boolean; notify: ((bytes: number[]) => void) | null; drop: () => void };

/** What there is around: peripherals, and whether the browser's chooser is closed. */
const around = vi.hoisted(() => ({
  links: [] as Peer[],
  connect: null as unknown as (device: FoundDevice, drop: () => void) => Promise<Link>,
  isChooserClosed: false,
  remembered: {} as Record<string, unknown>,
}));

vi.mock('@/bluetooth/simulated', () => ({
  withSimulatedDevices: (transport: unknown) => transport,
}));
vi.mock('@/bluetooth/transport', () => ({
  transport: {
    choosesDevice: false,
    availability: async () => 'ready',
    known: async () => [],
    search: async () => {
      if (around.isChooserClosed) throw new Error('cancelled');
      return () => {};
    },
    connect: (device: FoundDevice, drop: () => void) => around.connect(device, drop),
  },
}));
vi.mock('@/state/preferences', () => {
  const state = around.remembered;
  state.setSmartTimer = (device: unknown) => (state.smartTimer = device);
  state.setSmartCube = (device: unknown) => (state.smartCube = device);
  state.setLastDevice = (kind: unknown) => (state.lastDevice = kind);
  return { usePreferences: { getState: () => state } };
});

const CUBE: FoundDevice = { id: 'cube', name: 'GAN12ui-1', address: [...GAN_SIMULATED_ADDRESS] };
const TIMER: FoundDevice = { id: 'timer', name: 'GAN-timer' };
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** The module afresh, with a cube and a timer in reach. Disconnecting a peripheral drops all its links. */
async function setup() {
  vi.resetModules();
  Object.assign(around, { links: [], isChooserClosed: false });
  Object.assign(around.remembered, { smartTimer: null, smartCube: null, lastDevice: null });
  const model = createSimulatedGanCube();
  around.connect = async (device, drop) => {
    const peer: Peer = { closed: false, notify: null, drop };
    around.links.push(peer);
    const ofCube = device.id === CUBE.id;
    return {
      services: ofCube ? [generation2.service] : [],
      subscribe: async (_service, _characteristic, onValue) => void (peer.notify = onValue),
      write: async (_service, _characteristic, bytes) => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        const packets = model.answer(bytes);
        setTimeout(() => packets.forEach((packet) => !peer.closed && peer.notify?.(packet)), 10);
      },
      disconnect: async () => {
        peer.closed = true;
        for (const other of around.links) {
          if (other === peer || other.closed || !ofCube) continue;
          other.closed = true;
          other.drop();
        }
      },
    };
  };
  const { useDevice, subscribeToSmartTimer, subscribeToCube } = await import('./device');
  const { useFocusMode } = await import('./focus');
  const open = () => around.links.filter(({ closed }) => !closed);
  const drop = () =>
    open().forEach((peer) => {
      peer.closed = true;
      peer.drop();
    });
  const timing = (active: boolean) => useFocusMode.getState().setActive(active);
  const state = useDevice.getState;
  return { state, subscribeToSmartTimer, subscribeToCube, timing, model, open, drop };
}

/** Connected, for the tests about what comes after. */
async function connected() {
  const all = await setup();
  const done = all.state().connect(CUBE);
  await pass(1000);
  await done;
  expect(all.state()).toMatchObject({ status: 'connected', kind: 'cube' });
  return all;
}

beforeEach(() => void vi.useFakeTimers());

describe('looking for another device', () => {
  it('leaves the one connected as it is', async () => {
    const { state } = await connected();
    await state().search();
    expect(state()).toMatchObject({ status: 'connected', kind: 'cube', searching: true });
    state().stopSearch();
    expect(state()).toMatchObject({ status: 'connected', kind: 'cube', searching: false });
  });

  it('given up, too', async () => {
    const { state } = await connected();
    around.isChooserClosed = true;
    await state().search();
    expect(state()).toMatchObject({ status: 'connected', searching: false, error: null });
  });
});

describe('connecting', () => {
  it('asked for twice, it is done once', async () => {
    for (const gap of [0, 5, 40, 80]) {
      const { state, open, model, subscribeToCube } = await setup();
      const first = state().connect(CUBE);
      await pass(gap);
      const second = state().connect(CUBE);
      await pass(1500);
      await Promise.all([first, second]);
      expect(state(), `${gap} ms apart`).toMatchObject({ status: 'connected', error: null });
      expect(open()).toHaveLength(1);
      expect(around.links).toHaveLength(1);
      const heard = vi.fn();
      subscribeToCube(heard);
      model.turn('R', 100).forEach((packet) => open()[0]!.notify!(packet));
      expect(heard).toHaveBeenCalled();
    }
  });

  it('given up and asked for again, the second one stays', async () => {
    const { state, open } = await setup();
    void state().connect(CUBE);
    await pass(40);
    await state().disconnect();
    const second = state().connect(CUBE);
    await pass(8000);
    await second;
    expect(state().status).toBe('connected');
    expect(open()).toHaveLength(1);
  });

  it('is not connected when it drops before it is', async () => {
    for (const after of [20, 45, 80]) {
      const { state, drop, open } = await setup();
      const done = state().connect(CUBE);
      await pass(after);
      drop();
      await pass(8000);
      await done;
      expect(state(), `${after} ms`).toMatchObject({ status: 'idle', error: 'connect' });
      expect(open()).toHaveLength(0);
    }
  });

  it('waits for a solve begun meanwhile by hand', async () => {
    const { state, timing } = await setup();
    const done = state().connect(CUBE);
    await pass(5);
    timing(true);
    await pass(3000);
    expect(state().status).toBe('connecting');
    timing(false);
    await pass(10);
    await done;
    expect(state().status).toBe('connected');
  });

  it('is not connected when it drops while a solve is waited for', async () => {
    const { state, timing, drop } = await setup();
    const done = state().connect(CUBE);
    await pass(5);
    timing(true);
    await pass(3000);
    drop();
    timing(false);
    await pass(10);
    await done;
    expect(state()).toMatchObject({ status: 'idle', error: 'connect' });
    expect(around.remembered.smartCube).toBeNull();
  });

  it('asked for in the middle of a solve, the one in use is heard until it ends', async () => {
    const { state, timing, subscribeToSmartTimer, open } = await setup();
    const timer = state().connect(TIMER);
    await pass(500);
    await timer;
    const heard: string[] = [];
    subscribeToSmartTimer(({ signal }) => void heard.push(signal));
    open()[0]!.notify!(buildGanPacket(GAN_STATES.running));
    timing(true);
    const cube = state().connect(CUBE);
    await pass(500);
    open()[0]!.notify!(buildGanPacket(GAN_STATES.stopped, 9870));
    expect(heard).toEqual(['running', 'stopped']);
    expect(state()).toMatchObject({ status: 'connected', kind: 'timer' });
    timing(false);
    await pass(2000);
    await cube;
    expect(state()).toMatchObject({ status: 'connected', kind: 'cube' });
  });
});

describe('forgetting', () => {
  it('a device being connected, for good', async () => {
    const { state, open } = await setup();
    Object.assign(around.remembered, { smartCube: CUBE, lastDevice: 'cube' });
    const done = state().connect(CUBE);
    await pass(20);
    await state().forget('cube');
    await pass(8000);
    await done;
    expect(state().status).toBe('idle');
    expect(around.remembered).toMatchObject({ smartCube: null, lastDevice: null });
    expect(open()).toHaveLength(0);
  });
});
