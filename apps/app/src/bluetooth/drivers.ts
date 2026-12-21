import { addressCandidates, identify } from '@/core/devices/identify';
import { createAes128 } from '@/core/bluetooth/aes';
import { writesOf } from '@/core/bluetooth/writes';
import { GAN_SERVICE, GAN_STATE_CHARACTERISTIC, parseGanPacket } from '@/core/smartTimer/gan';
import { createGanSearch, type GanSearch } from '@/core/smartCube/ganSearch';
import { createCubeTracker, type CubeSignal } from '@/core/smartCube/tracker';
import type { CubeBrand } from '@/core/cube/types';
import type { CubeProtocol, CubeSession, Packet } from '@/core/smartCube/types';
import {
  createQiyiReceiver,
  encodeQiyiMessage,
  QIYI_KEY,
  QIYI_READ_CHARACTERISTIC,
  QIYI_SERVICE,
  QIYI_WRITE_CHARACTERISTIC,
  qiyiAcknowledgement,
  qiyiHello,
  qiyiMacFromAdvertisement,
  qiyiMacFromName,
  createQiyiReader,
  type QiyiMessage,
} from '@/core/smartTimer/qiyi';
import type { SmartTimerEvent } from '@/core/smartTimer/types';

import type { FoundDevice, Link, Transport } from './types';

export type TimerConnection = { kind: 'timer'; disconnect: () => Promise<void> };
export type CubeConnection = {
  kind: 'cube';
  brand: CubeBrand;
  /** The address it was read with; null when its protocol doesn't need one. */
  address: number[] | null;
  /** Tells the cube it is solved as it is held now. */
  reset: () => Promise<void>;
  disconnect: () => Promise<void>;
};
export type Connection = TimerConnection | CubeConnection;

export type ConnectionListeners = {
  onTimer: (event: SmartTimerEvent) => void;
  onCube: (signal: CubeSignal) => void;
  /** It dropped: turned off, out of range. Not called after `disconnect`. */
  onDisconnect: () => void;
  /** The connection isn't wanted any more: nothing else is tried. */
  isOver?: () => boolean;
};

/** Connects to a timer or a cube, whichever the device turns out to be. */
export async function connectDevice(
  transport: Transport,
  device: FoundDevice,
  listeners: ConnectionListeners,
): Promise<Connection> {
  const cleanup: { run?: () => void } = {};
  const link = await transport.connect(device, () => {
    cleanup.run?.();
    listeners.onDisconnect();
  });
  try {
    const identity = identify(device.name, link.services);
    if (!identity) throw new Error('unknown device');
    if (identity.kind === 'cube') {
      return await startCube(link, device, identity.protocol, listeners.onCube, cleanup, () =>
        Boolean(listeners.isOver?.()),
      );
    }
    if (identity.model === 'gan') await startGan(link, listeners.onTimer);
    else await startQiyi(link, device, listeners.onTimer);
    return { kind: 'timer', disconnect: link.disconnect };
  } catch (error) {
    console.warn('Connecting the device failed:', error);
    await link.disconnect().catch(() => {});
    throw error;
  }
}

/**
 * How long the turns stop before the cube is asked whether it lost one (a turn made
 * with another, as in an M, sometimes never arrives), and how often it is asked at most.
 */
const QUIET_MS = 50;
const ASKED_EVERY_MS = 150;

/** How long a cube has to say something that makes sense, for each address tried. */
const ANSWER_MS = 2500;
const BATTERY_MS = 120_000;

/** Monotonic, like the timer's clock: see `useTimerEngine`. */
const now = () => performance.now();

async function startCube(
  link: Link,
  device: FoundDevice,
  protocol: CubeProtocol,
  onCube: (signal: CubeSignal) => void,
  /** Where to leave what must be undone when the link drops. */
  cleanup: { run?: () => void },
  isOver: () => boolean,
): Promise<CubeConnection> {
  const candidates = protocol.needsAddress ? addressCandidates(device) : [[]];
  let finding = protocol.needsAddress ? createGanSearch(protocol, device.name) : null;
  if (candidates.length === 0 && finding === null) throw new Error('address needed');

  /** Whether the cube was heard at all. */
  let heard = false;
  let dropped = false;
  cleanup.run = () => {
    dropped = true;
  };
  const tracker = createCubeTracker();
  let session: CubeSession | null = null;
  /**
   * Called when the cube says its whole state, while the address is being tried:
   * with a wrong one, a little of what it says still seems to make sense, but not that.
   */
  let understand: (() => void) | null = null;
  /** What it says before that is only believed then. */
  let unheard: CubeSignal[] | null = null;

  // Writes go one packet after another, in order.
  let queue = Promise.resolve();
  const send = (packets: readonly Packet[]) => {
    for (const packet of packets) {
      // QiYi's hello is longer than a write of Chrome on Android carries.
      for (const write of writesOf(packet, link.writeLimit, protocol.piece)) {
        queue = queue
          .then(() => link.write(protocol.service, protocol.command, write))
          .catch((error: unknown) => console.warn('Writing to the cube failed:', error));
      }
    }
    return queue;
  };

  let quiet: ReturnType<typeof setTimeout> | null = null;
  let askedAt = -Infinity;
  /** Once the turns stop, whether one was lost: the cube would only say so a second later. */
  const askAfterTurns = (heardAt: number) => {
    if (quiet !== null) clearTimeout(quiet);
    const at = Math.max(heardAt + QUIET_MS, askedAt + ASKED_EVERY_MS);
    quiet = setTimeout(() => {
      quiet = null;
      if (!session || unheard) return;
      askedAt = now();
      void send(session.afterTurns());
    }, at - now());
  };

  await link.subscribe(protocol.service, protocol.state, (bytes) => {
    const heardAt = now();
    finding?.hear(bytes);
    heard = true;
    if (!session) return;
    const { events, send: answers, valid } = session.receive(bytes);
    if (valid && events.some(({ kind }) => kind === 'state')) understand?.();
    void send(answers);
    for (const event of events) {
      const signal = tracker.follow(event, heardAt);
      if (signal && unheard) unheard.push(signal);
      else if (signal) onCube(signal);
    }
    // Turns found again (without a time) don't need asking after.
    if (events.some((event) => event.kind === 'move' && event.cubeMs !== null)) {
      askAfterTurns(heardAt);
    }
  });

  /** Talks to the cube with this address; null when they don't understand each other. */
  const talk = async (address: number[]): Promise<CubeConnection | null> => {
    tracker.forget();
    session = protocol.open(address, device.name);
    unheard = [];
    const current = session;
    const understood = new Promise<boolean>((resolve) => {
      // The answer may have got lost: some only say it when asked.
      const again = setTimeout(() => void send(current.request('state')), ANSWER_MS / 2);
      const timeout = setTimeout(() => resolve(false), ANSWER_MS);
      understand = () => {
        clearTimeout(again);
        clearTimeout(timeout);
        resolve(true);
      };
    });
    await send(session.start());
    const isRight = await understood;
    understand = null;
    if (isRight && !dropped) {
      finding = null;
      const told = unheard;
      unheard = null;
      for (const signal of told) onCube(signal);
      const battery = setInterval(() => void send(current.request('battery')), BATTERY_MS);
      const close = () => {
        clearInterval(battery);
        if (quiet !== null) clearTimeout(quiet);
        session = null;
      };
      cleanup.run = close;
      return {
        kind: 'cube',
        brand: protocol.brand,
        address: protocol.needsAddress ? address : null,
        reset: async () => {
          tracker.forget();
          await send(current.reset());
          await send(current.request('state'));
        },
        disconnect: async () => {
          close();
          await link.disconnect();
        },
      };
    }
    session = null;
    return null;
  };

  for (const address of candidates) {
    const made = await talk(address);
    if (made) return made;
    if (dropped || isOver()) break;
  }
  if (dropped) throw new Error('dropped');
  if (finding) {
    const address = await findAddress(finding, () => dropped || isOver());
    const made = address && (await talk(address));
    if (made) return made;
  }
  throw new Error(heard ? 'address needed' : 'no answer');
}

/** How long to listen to a cube whose address is being found out, and the work between frames. */
const FINDING_MS = 20_000;
const FINDING_STEP_MS = 10;

/** The cube's address, from what it says by itself when it is turned; null when it can't be told. */
async function findAddress(search: GanSearch, isOver: () => boolean): Promise<number[] | null> {
  const until = now() + FINDING_MS;
  while (search.address() === null && !search.failed() && !isOver() && now() < until) {
    const waiting = search.step(FINDING_STEP_MS);
    await new Promise((resolve) => setTimeout(resolve, waiting ? 50 : 0));
  }
  return search.address();
}

async function startGan(link: Link, onEvent: (event: SmartTimerEvent) => void) {
  await link.subscribe(GAN_SERVICE, GAN_STATE_CHARACTERISTIC, (bytes) => {
    const event = parseGanPacket(bytes);
    if (event) onEvent(event);
  });
}

async function startQiyi(
  link: Link,
  device: FoundDevice,
  onEvent: (event: SmartTimerEvent) => void,
) {
  const mac =
    (device.manufacturerData && qiyiMacFromAdvertisement(device.manufacturerData)) ??
    qiyiMacFromName(device.name);
  if (!mac) throw new Error('qiyi mac');
  const aes = createAes128(QIYI_KEY);
  const receive = createQiyiReceiver(aes);
  const read = createQiyiReader();

  // Writes go one packet after another, in order.
  let queue = Promise.resolve();
  const send = (message: QiyiMessage) => {
    for (const packet of encodeQiyiMessage(message, aes)) {
      queue = queue
        .then(() => link.write(QIYI_SERVICE, QIYI_WRITE_CHARACTERISTIC, packet))
        .catch(() => {});
    }
    return queue;
  };

  await link.subscribe(QIYI_SERVICE, QIYI_READ_CHARACTERISTIC, (bytes) => {
    const message = receive(bytes);
    if (!message) return;
    const { event, acknowledge } = read(message);
    if (acknowledge) void send(qiyiAcknowledgement(message));
    if (event) onEvent(event);
  });
  await send(qiyiHello(mac, device.name));
}
