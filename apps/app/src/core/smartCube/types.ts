import type { Facelets, Move } from '../cube/state';
import type { CubeBrand } from '../cube/types';

/** How the cube is turned in the hand. x to red, y to blue, z to white, as GAN's do. */
export type Quaternion = { w: number; x: number; y: number; z: number };

/** What a smart cube says, whatever its brand. */
export type SmartCubeEvent =
  /**
   * One quarter turn. `cubeMs` is the cube's own clock (any origin, never going back within a
   * connection); null when the cube didn't say, as for a turn recovered later.
   */
  | { kind: 'move'; move: Move; cubeMs: number | null }
  /** The whole cube, as the cube believes it is. Sent on connecting and when asked. */
  | { kind: 'state'; facelets: Facelets }
  | { kind: 'battery'; percent: number }
  | { kind: 'orientation'; quaternion: Quaternion }
  | { kind: 'hardware'; name: string | null; gyroscope: boolean };

/** A packet to write to the cube's command characteristic. */
export type Packet = number[];

export type Received = {
  /** In the order they happened. */
  events: SmartCubeEvent[];
  /** Packets to answer with (acknowledgements, requests for lost turns), in order. */
  send: Packet[];
  /** False when the bytes made no sense: wrong address, noise. They are dropped. */
  valid: boolean;
};

/**
 * One connection to a cube: pure, no Bluetooth. Whoever owns the link writes
 * `start()`, gives every notification to `receive` and writes what it sends back.
 */
export type CubeSession = {
  /** Packets to write once notifications are on. */
  start: () => Packet[];
  receive: (bytes: readonly number[]) => Received;
  /** Asks for the whole state, or for the battery. */
  request: (what: 'state' | 'battery') => Packet[];
  /** Tells the cube it is solved now; empty when its protocol can't. */
  reset: () => Packet[];
  /**
   * What to ask once the turns stop for a moment, to find out at once whether one was
   * lost on the way (the cube would only tell with its next state, up to a second
   * later); empty when its protocol doesn't need it.
   */
  afterTurns: () => Packet[];
};

export type CubeProtocol = {
  brand: CubeBrand;
  /** Full lowercase UUIDs. A device is this cube when it has `service`. */
  service: string;
  /** Notifies. */
  state: string;
  /** Written to; may be the same as `state`. */
  command: string;
  /**
   * Where a packet can be taken apart for a link whose writes are short
   * (`writesOf`): the cipher's block, when the cube reads block by block.
   */
  piece?: number;
  /** Whether reading the cube needs its Bluetooth address. */
  needsAddress: boolean;
  /** `address` is six bytes, most significant first; [] when it isn't needed. */
  open: (address: readonly number[], name: string) => CubeSession;
};
