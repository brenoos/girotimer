import { faceOf, parseMoves, quartersOf, SOLVED, type Move } from '@/core/cube/state';
import { generation2 } from '@/core/smartCube/ganGeneration2';
import {
  createSimulatedGanCube,
  GAN_SIMULATED_ADDRESS,
  type SimulatedGanCube,
} from '@/core/smartCube/ganSimulated';
import { buildGanPacket, GAN_STATES, GAN_STATE_CHARACTERISTIC } from '@/core/smartTimer/gan';

import { uuidKey, type BluetoothAvailability, type FoundDevice, type Transport } from './types';

/**
 * A pretend GAN timer and a pretend GAN cube for development, where there's no
 * Bluetooth (the iOS Simulator) or no device at hand. They send real packets,
 * encrypted in the cube's case, so the whole path from bytes to solves runs.
 * They show up when searching where there is no Bluetooth; elsewhere, enable
 * them first. From the JavaScript console:
 *
 *   giroSimulatedTimer.enable()        // list it when searching
 *   giroSimulatedTimer.solve(9_870)    // hands on, ready, start, stop at 9.870
 *   giroSimulatedTimer.send('handsOn') // one signal at a time
 *   giroSimulatedTimer.disconnect()    // as if the timer turned off
 *
 *   giroSimulatedCube.enable()
 *   giroSimulatedCube.turn("R U R' U2")      // 150 ms a turn
 *   giroSimulatedCube.turn('R U', 80)
 *   giroSimulatedCube.place("R U F2")        // turned while nobody was listening
 *   giroSimulatedCube.battery(8)
 *   giroSimulatedCube.orient({ w: 1, x: 0, y: 0, z: 0 })
 *   giroSimulatedCube.lose(3)                // the next three packets never arrive
 *   giroSimulatedCube.disconnect()
 */
const SIMULATED_TIMER: FoundDevice = { id: 'simulated-gan', name: 'GAN Simulated' };
const SIMULATED_CUBE: FoundDevice = {
  id: 'simulated-gan-cube',
  name: 'GAN Cube Simulated',
  manufacturerData: [0, 0, 0, ...[...GAN_SIMULATED_ADDRESS].reverse()],
};
/** A pretend cube whose address can't be known: it has to be typed (02:00:47:49:52:4F). */
const SIMULATED_SHY_CUBE: FoundDevice = { id: 'simulated-gan-shy', name: 'GAN Cube Shy' };

type TimerControls = {
  enable: () => void;
  send: (state: keyof typeof GAN_STATES, ms?: number) => void;
  solve: (ms: number) => Promise<void>;
  disconnect: () => void;
};

type CubeControls = {
  enable: () => void;
  turn: (moves: string, everyMs?: number) => Promise<void>;
  place: (moves: string) => void;
  battery: (percent: number) => void;
  orient: (quaternion: Parameters<SimulatedGanCube['orient']>[0]) => void;
  lose: (packets: number) => void;
  disconnect: () => void;
};

declare global {
  var giroSimulatedTimer: TimerControls | undefined;
  var giroSimulatedCube: CubeControls | undefined;
}

type Notify = (bytes: number[]) => void;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Without Bluetooth, searching still works, for the pretend devices. What a person can fix
 * on old Androids (Location) still shows, as it would in a release build.
 */
const pretended = (real: BluetoothAvailability): BluetoothAvailability =>
  real === 'locationOff' || real === 'locationDenied' ? real : 'ready';

export function withSimulatedDevices(transport: Transport): Transport {
  const timer = { notify: null as Notify | null, drop: null as (() => void) | null };
  const cube = { notify: null as Notify | null, drop: null as (() => void) | null };
  const model = createSimulatedGanCube();
  let enabled = false;
  let losing = 0;
  let lastTurnAt = 0;

  const enable = () => {
    enabled = true;
  };
  const dropping = (device: typeof timer) => () => {
    device.notify = null;
    const drop = device.drop;
    device.drop = null;
    drop?.();
  };
  const say = (packets: readonly number[][]) => {
    for (const packet of packets) {
      if (losing > 0) losing -= 1;
      else cube.notify?.(packet);
    }
  };

  globalThis.giroSimulatedTimer = {
    enable,
    send: (state, ms) => timer.notify?.(buildGanPacket(GAN_STATES[state], ms)),
    solve: async (ms) => {
      const send = globalThis.giroSimulatedTimer!.send;
      send('handsOn');
      await wait(600);
      send('getSet');
      await wait(300);
      send('running');
      await wait(ms);
      send('stopped', ms);
      send('finished');
    },
    disconnect: dropping(timer),
  };

  const turn = (move: Move) => {
    const at = performance.now();
    // Half turns go as two quarters, as a cube says them.
    const quarter = quartersOf(move) === 2 ? faceOf(move) : move;
    for (let count = quartersOf(move) === 2 ? 2 : 1; count > 0; count--) {
      say(model.turn(quarter, lastTurnAt === 0 ? 0 : Math.max(1, Math.round(at - lastTurnAt))));
      lastTurnAt = at;
    }
  };
  globalThis.giroSimulatedCube = {
    enable,
    turn: async (moves, everyMs = 150) => {
      for (const move of parseMoves(moves) ?? []) {
        turn(move);
        await wait(everyMs);
      }
    },
    place: (moves) => {
      model.place(SOLVED);
      for (const move of parseMoves(moves) ?? []) model.turn(move, 100);
    },
    battery: (percent) => say([model.setBattery(percent)]),
    orient: (quaternion) => say([model.orient(quaternion)]),
    lose: (packets) => {
      losing = packets;
    },
    disconnect: dropping(cube),
  };

  const watchReal = transport.watchAvailability;

  return {
    ...transport,
    search: async (onFound) => {
      if (enabled || (await transport.availability()) !== 'ready') {
        enabled = true;
        for (const device of [SIMULATED_TIMER, SIMULATED_CUBE, SIMULATED_SHY_CUBE]) onFound(device);
        if (transport.choosesDevice) return () => {};
      }
      try {
        return await transport.search(onFound);
      } catch {
        // No Bluetooth, or the browser's chooser was closed: the pretend ones are still there.
        return () => {};
      }
    },
    availability: async () => pretended(await transport.availability()),
    watchAvailability: watchReal
      ? (onChange) => watchReal((availability) => onChange(pretended(availability)))
      : undefined,
    // So the app reconnects to them, as it does to real ones.
    known: async () => [
      ...(enabled || (await transport.availability()) !== 'ready'
        ? [SIMULATED_TIMER, SIMULATED_CUBE, SIMULATED_SHY_CUBE]
        : []),
      ...(await transport.known()),
    ],
    connect: async (device, onDisconnect) => {
      if (device.id === SIMULATED_TIMER.id) {
        timer.drop = onDisconnect;
        return {
          services: [],
          subscribe: async (_, characteristic, onValue) => {
            if (uuidKey(characteristic) === uuidKey(GAN_STATE_CHARACTERISTIC)) {
              timer.notify = onValue;
            }
          },
          write: async () => {},
          disconnect: async () => {
            timer.notify = null;
            timer.drop = null;
          },
        };
      }
      if (device.id === SIMULATED_CUBE.id || device.id === SIMULATED_SHY_CUBE.id) {
        cube.drop = onDisconnect;
        return {
          services: [generation2.service],
          subscribe: async (_, __, onValue) => {
            cube.notify = onValue;
          },
          write: async (_, __, bytes) => {
            const answers = model.answer(bytes);
            setTimeout(() => say(answers), 20);
          },
          disconnect: async () => {
            cube.notify = null;
            cube.drop = null;
          },
        };
      }
      return transport.connect(device, onDisconnect);
    },
  };
}
