/**
 * The Bluetooth layer every platform implements: find a timer or a cube,
 * connect, then subscribe to and write raw bytes. The protocols
 * (src/core/smartTimer, src/core/smartCube) sit on top, so they are the same
 * on iOS, Android and web.
 */

export type BluetoothAvailability =
  /** Ready to search. */
  | 'ready'
  /** Bluetooth is off. */
  | 'off'
  /** The app isn't allowed to use Bluetooth. */
  | 'unauthorized'
  /** Android 11 and older: searching needs the Location permission, which was refused. */
  | 'locationDenied'
  /** Android 11 and older: searching needs the system's Location on. */
  | 'locationOff'
  /** No Bluetooth here: a browser without Web Bluetooth, or a build without the module. */
  | 'unsupported';

export type FoundDevice = {
  id: string;
  name: string;
  /** What it advertises as its maker's data, after the company id. */
  manufacturerData?: number[];
  /** A cube's address, once it was read with it: never leaves this device. */
  address?: number[];
};

export type Link = {
  /** Full lowercase UUIDs. On web, only the ones asked for when searching. */
  services: readonly string[];
  subscribe: (
    service: string,
    characteristic: string,
    onValue: (bytes: number[]) => void,
  ) => Promise<void>;
  write: (service: string, characteristic: string, bytes: number[]) => Promise<void>;
  /**
   * The most bytes one write carries, where that is few (Chrome on Android: 20).
   * Left out where a write carries a whole packet.
   */
  writeLimit?: number;
  disconnect: () => Promise<void>;
};

export type Transport = {
  availability: () => Promise<BluetoothAvailability>;
  /**
   * Tells each change of the availability (Bluetooth turned on or off, the permission
   * answered) until the returned stop is called, so a screen never waits for the app to
   * leave and come back to see it. Where the platform doesn't tell, it is left out.
   */
  watchAvailability?: (onChange: (availability: BluetoothAvailability) => void) => () => void;
  /**
   * Native: scans and reports each device found until the returned stop is
   * called, again if it advertises more than it had. Web: opens the browser's chooser (must follow a tap) and reports
   * the one picked.
   */
  search: (onFound: (device: FoundDevice) => void) => Promise<() => void>;
  /** Devices that can be connected without searching (web: already allowed). */
  known: () => Promise<FoundDevice[]>;
  connect: (device: FoundDevice, onDisconnect: () => void) => Promise<Link>;
  /** True when `search` opens a chooser instead of scanning. */
  choosesDevice: boolean;
};

/** "0000fff5-0000-1000-8000-00805f9b34fb", "FFF5" and "fff5" → "fff5". */
export function uuidKey(uuid: string): string {
  const lower = uuid.toLowerCase();
  const short = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(lower);
  return short ? short[1]! : lower;
}

/** The other way round: "fff5" → "0000fff5-0000-1000-8000-00805f9b34fb". */
export function fullUuid(uuid: string): string {
  const key = uuidKey(uuid);
  return key.length === 4 ? `0000${key}-0000-1000-8000-00805f9b34fb` : key;
}
