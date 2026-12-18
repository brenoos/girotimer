import { create } from 'zustand';

import { connectDevice, type Connection } from '@/bluetooth/drivers';
import { transport as platformTransport } from '@/bluetooth/transport';
import type { BluetoothAvailability, FoundDevice, Transport } from '@/bluetooth/types';
import type { Facelets } from '@/core/cube/state';
import type { CubeBrand } from '@/core/cube/types';
import { parseAddress, type DeviceKind } from '@/core/devices/identify';
import type { CubeSignal } from '@/core/smartCube/tracker';
import type { SmartTimerEvent } from '@/core/smartTimer/types';

import { useFocusMode } from './focus';
import { usePreferences } from './preferences';

// The pretend devices are for development only. A `require` under `__DEV__`
// (not an import) lets the production bundle leave the whole module out.
let transport: Transport = platformTransport;
if (__DEV__) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- on purpose, see above
  const simulated = require('@/bluetooth/simulated') as typeof import('@/bluetooth/simulated');
  transport = simulated.withSimulatedDevices(platformTransport);
}

export type DeviceStatus = 'idle' | 'connecting' | 'connected';

/** Why the last attempt failed, as a translation key under `bluetooth.errors`. */
export type DeviceError = 'connect' | 'silent' | 'unauthorized' | 'qiyiMac' | 'wrongAddress';

/** How long to look for the remembered device before giving up. */
const RECONNECT_SEARCH_MS = 30_000;

/** Below this the battery is worth a word. */
export const LOW_BATTERY = 10;

type TimerListener = (event: SmartTimerEvent | { signal: 'disconnected' }) => void;
type CubeListener = (signal: CubeSignal | { kind: 'disconnected' }) => void;
const timerListeners = new Set<TimerListener>();
const cubeListeners = new Set<CubeListener>();
const emitTimer: TimerListener = (event) => timerListeners.forEach((listener) => listener(event));
const emitCube: CubeListener = (signal) => cubeListeners.forEach((listener) => listener(signal));

/** The timer engine listens here for signals, and for the connection dropping. */
export function subscribeToSmartTimer(listener: TimerListener): () => void {
  timerListeners.add(listener);
  return () => timerListeners.delete(listener);
}

/** Every turn of the cube connected, and the connection dropping. */
export function subscribeToCube(listener: CubeListener): () => void {
  cubeListeners.add(listener);
  return () => cubeListeners.delete(listener);
}

type DeviceStore = {
  availability: BluetoothAvailability | null;
  status: DeviceStatus;
  /** Looking for devices, also with one connected. */
  searching: boolean;
  /** Devices found by the current search. */
  found: FoundDevice[];
  /** The device connected, or being connected. */
  device: FoundDevice | null;
  /** What it is, while it's connected. */
  kind: DeviceKind | null;
  /** Who made the cube connected. */
  brand: CubeBrand | null;
  /** A cube's battery, once it has said it. */
  battery: number | null;
  gyroscope: boolean;
  /** The connected cube, as it is now. */
  facelets: Facelets | null;
  /** A cube that can only be read once its address is typed. */
  needsAddress: FoundDevice | null;
  error: DeviceError | null;
  /** True when `search` opens the browser's chooser instead of listing devices. */
  choosesDevice: boolean;
  checkAvailability: () => Promise<BluetoothAvailability>;
  /** Keeps `availability` up to date until the returned stop is called. */
  watchAvailability: () => () => void;
  search: () => Promise<void>;
  stopSearch: () => void;
  /** Connects to it, letting go of whatever was connected: one device at a time. */
  connect: (device: FoundDevice, typedAddress?: boolean) => Promise<void>;
  /** Connects to the cube that was waiting for its address. False when it isn't one. */
  connectWithAddress: (text: string) => Promise<boolean>;
  cancelAddress: () => void;
  disconnect: () => Promise<void>;
  /** Forgets a remembered device, disconnecting it if it's the one connected. */
  forget: (kind: DeviceKind) => Promise<void>;
  /** The cube is solved, as it is held now. */
  resetCube: () => Promise<void>;
  /** Connects to the last device used when it is around (app start, after a drop). */
  reconnect: () => Promise<void>;
};

let stopSearching: (() => void) | null = null;
let connection: Connection | null = null;
let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
/** Grows with each attempt, so an old one that ends late changes nothing. */
let attempt = 0;
/** The same, for what was asked for and waits for a solve to end. */
let requested = 0;
/** What is being connected, or waiting to be. */
type Pending = { id: string; attempt: number; done: Promise<void> };
let pending: Pending | null = null;

function endSearch() {
  stopSearching?.();
  stopSearching = null;
  if (reconnectTimeout) clearTimeout(reconnectTimeout);
  reconnectTimeout = null;
}

/** Resolves when no solve is being timed: devices don't change in the middle of one. */
function whenIdle(): Promise<void> {
  if (!useFocusMode.getState().active) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useFocusMode.subscribe(({ active }) => {
      if (active) return;
      unsubscribe();
      resolve();
    });
  });
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : '');

/** The device to reconnect to: the last one used, of the two kinds. */
export function rememberedDevice(): FoundDevice | null {
  const { smartTimer, smartCube, lastDevice } = usePreferences.getState();
  return lastDevice === 'cube' ? smartCube : lastDevice === 'timer' ? smartTimer : null;
}

export const useDevice = create<DeviceStore>((set, get) => ({
  availability: null,
  status: 'idle',
  searching: false,
  found: [],
  device: null,
  kind: null,
  brand: null,
  battery: null,
  gyroscope: false,
  facelets: null,
  needsAddress: null,
  error: null,
  choosesDevice: transport.choosesDevice,

  checkAvailability: async () => {
    const availability = await transport.availability();
    set({ availability });
    return availability;
  },

  watchAvailability: () =>
    transport.watchAvailability?.((availability) => set({ availability })) ?? (() => {}),

  search: async () => {
    endSearch();
    set({ searching: true, found: [], error: null, needsAddress: null });
    try {
      stopSearching = await transport.search((device) => {
        set((state) => {
          const isNew = !state.found.some((known) => known.id === device.id);
          if (isNew) return { found: [...state.found, device] };
          return { found: state.found.map((known) => (known.id === device.id ? device : known)) };
        });
        // The browser's chooser picks one: connect to it right away.
        if (transport.choosesDevice && !device.id.startsWith('simulated')) {
          void get().connect(device);
        }
      });
      // Closing the chooser isn't an error, and neither is choosing.
      if (transport.choosesDevice) set({ searching: false });
    } catch (error) {
      const reason = reasonOf(error);
      set({
        searching: false,
        error: reason === 'unauthorized' ? 'unauthorized' : null,
        // Android 11 and older: the screen says what's missing in place of the search.
        ...(reason === 'location off'
          ? { availability: 'locationOff' as const }
          : reason === 'location denied'
            ? { availability: 'locationDenied' as const }
            : {}),
      });
    }
  },

  stopSearch: () => {
    endSearch();
    set({ searching: false });
  },

  connect: (device, typedAddress = false) => {
    // Asked for twice: a second link to it would take the first one down.
    if (pending?.id === device.id && !typedAddress && pending.attempt === attempt) {
      return pending.done;
    }
    const before = pending?.id === device.id ? pending.done : null;
    const request = ++requested;
    const run = async () => {
      endSearch();
      set({ searching: false });
      // Until then, the one in use goes on being heard.
      await whenIdle();
      if (request !== requested) return;
      const current = ++attempt;
      own.attempt = current;
      // The one before isn't wanted any more, and stops as soon as it can.
      await before?.catch(() => {});
      if (current === attempt) await open(device, typedAddress, current);
    };
    const own: Pending = { id: device.id, attempt, done: Promise.resolve() };
    pending = own;
    own.done = run().finally(() => {
      if (pending === own) pending = null;
    });
    return own.done;
  },

  connectWithAddress: async (text) => {
    const device = get().needsAddress;
    const address = parseAddress(text);
    if (!device || !address) return false;
    await get().connect({ ...device, address }, true);
    return true;
  },

  cancelAddress: () => set({ needsAddress: null, error: null }),

  disconnect: async () => {
    endSearch();
    attempt++;
    requested++;
    const current = connection;
    connection = null;
    set({ status: 'idle', searching: false, kind: null, facelets: null });
    if (current) emitDisconnected(current);
    await current?.disconnect().catch(() => {});
  },

  forget: async (kind) => {
    const { setSmartTimer, setSmartCube, setLastDevice, lastDevice } = usePreferences.getState();
    const { smartCube, smartTimer } = usePreferences.getState();
    const forgotten = kind === 'cube' ? smartCube : smartTimer;
    const isConnecting = forgotten !== null && pending?.id === forgotten.id;
    if (connection?.kind === kind || isConnecting) await get().disconnect();
    if (kind === 'cube') setSmartCube(null);
    else setSmartTimer(null);
    if (lastDevice === kind) {
      endSearch();
      setLastDevice(null);
      if (get().status !== 'connected') set({ device: null });
    }
    set({ found: [], needsAddress: null, error: null });
  },

  resetCube: async () => {
    if (connection?.kind === 'cube') await connection.reset();
  },

  reconnect: async () => {
    const remembered = rememberedDevice();
    if (!remembered || get().status !== 'idle' || get().searching) return;
    set({ device: remembered });
    const known = await transport.known();
    const allowed = known.find((device) => device.id === remembered.id);
    if (allowed) return get().connect({ ...remembered, ...allowed });
    // Native: scan quietly and connect when it shows up. Web needs a tap.
    if (transport.choosesDevice || (await transport.availability()) !== 'ready') return;
    try {
      stopSearching = await transport.search((device) => {
        if (device.id === remembered.id) void get().connect({ ...remembered, ...device });
      });
      reconnectTimeout = setTimeout(endSearch, RECONNECT_SEARCH_MS);
    } catch {
      endSearch();
    }
  },
}));

/** Lets go of what was connected and connects to this one. */
async function open(device: FoundDevice, typedAddress: boolean, current: number) {
  const { setState: set, getState: get } = useDevice;
  const before = connection;
  connection = null;
  if (before) emitDisconnected(before);
  await before?.disconnect().catch(() => {});
  if (current !== attempt) return;
  set({
    status: 'connecting',
    device,
    kind: null,
    battery: null,
    gyroscope: false,
    facelets: null,
    error: null,
    needsAddress: null,
  });
  let dropped = false;
  try {
    // What the cube says while it is being connected counts too.
    const made = await connectDevice(transport, device, {
      onTimer: (event) => {
        if (current === attempt) emitTimer(event);
      },
      onCube: (signal) => {
        if (current !== attempt) return;
        if (signal.kind === 'battery') set({ battery: signal.percent });
        else if (signal.kind === 'hardware') set({ gyroscope: signal.gyroscope });
        else if (signal.kind !== 'orientation') set({ facelets: signal.facelets });
        emitCube(signal);
      },
      isOver: () => current !== attempt || dropped,
      onDisconnect: () => {
        // It dropped (turned off, out of range): say so, then look for it again.
        dropped = true;
        if (current !== attempt || !connection) return;
        const lost = connection;
        connection = null;
        set({ status: 'idle', kind: null, facelets: null });
        emitDisconnected(lost);
        void get().reconnect();
      },
    });
    // A solve begun meanwhile by hand ends by hand.
    await whenIdle();
    if (current !== attempt) {
      await made.disconnect().catch(() => {});
      return;
    }
    if (dropped) throw new Error('dropped');
    connection = made;
    const { setSmartTimer, setSmartCube, setLastDevice } = usePreferences.getState();
    if (made.kind === 'cube') {
      setSmartCube(made.address ? { ...device, address: made.address } : device);
    } else {
      setSmartTimer(device);
    }
    setLastDevice(made.kind);
    set({
      status: 'connected',
      kind: made.kind,
      brand: made.kind === 'cube' ? made.brand : null,
    });
  } catch (error) {
    if (current !== attempt) return;
    connection = null;
    const reason = reasonOf(error);
    // Spoken to with another cube's address, some cubes say nothing at all.
    if (reason === 'address needed' || (typedAddress && reason === 'no answer')) {
      set({
        status: 'idle',
        needsAddress: { ...device, address: undefined },
        error: typedAddress ? 'wrongAddress' : null,
      });
      return;
    }
    set({
      status: 'idle',
      error:
        reason === 'qiyi mac'
          ? 'qiyiMac'
          : reason === 'unauthorized'
            ? 'unauthorized'
            : reason === 'no answer'
              ? 'silent'
              : 'connect',
    });
  }
}

function emitDisconnected(dropped: Connection) {
  if (dropped.kind === 'timer') emitTimer({ signal: 'disconnected' });
  else emitCube({ kind: 'disconnected' });
}
