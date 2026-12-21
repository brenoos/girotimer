import { isKnownName } from '@/core/devices/identify';
import { GAN_COMPANY_IDS, ganProtocols } from '@/core/smartCube/gan';
import { qiyiProtocol } from '@/core/smartCube/qiyi';
import { GAN_SERVICE } from '@/core/smartTimer/gan';
import { QIYI_COMPANY_ID, QIYI_SERVICE } from '@/core/smartTimer/qiyi';

import {
  fullUuid,
  type BluetoothAvailability,
  type FoundDevice,
  type Link,
  type Transport,
} from './types';

/**
 * Web Bluetooth (Chrome and Edge on computers and Android; not Safari or
 * Firefox). The browser shows its own chooser, so searching needs a tap.
 * Only the parts of the API this app uses are typed here.
 */
type Characteristic = EventTarget & {
  value?: DataView;
  startNotifications: () => Promise<Characteristic>;
  writeValue: (data: BufferSource) => Promise<void>;
};
type Service = {
  uuid: string;
  getCharacteristic: (uuid: string) => Promise<Characteristic>;
};
type Server = {
  connected: boolean;
  connect: () => Promise<Server>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<Service>;
  getPrimaryServices: () => Promise<Service[]>;
};
type Device = EventTarget & {
  id: string;
  name?: string;
  gatt?: Server;
  watchAdvertisements?: (options?: { signal?: AbortSignal }) => Promise<void>;
};
type AdvertisementEvent = Event & { manufacturerData?: Map<number, DataView> };
type WebBluetooth = Partial<EventTarget> & {
  getAvailability?: () => Promise<boolean>;
  requestDevice: (options: object) => Promise<Device>;
  getDevices?: () => Promise<Device[]>;
};

const bluetoothApi = (): WebBluetooth | undefined =>
  typeof navigator === 'undefined'
    ? undefined
    : (navigator as Navigator & { bluetooth?: WebBluetooth }).bluetooth;

/** Picked or allowed devices by id, since connecting needs the object itself. */
const devices = new Map<string, Device>();

const bytesOf = (view: DataView) =>
  Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));

const NAME_PREFIXES = ['GAN', 'gan', 'Gan', 'MG', 'QY-', 'XMD'];
const COMPANIES = [QIYI_COMPANY_ID, ...GAN_COMPANY_IDS];
/** The browser only lets a page see the services it asked for when searching. */
const SERVICES = [
  ...new Set([
    GAN_SERVICE,
    QIYI_SERVICE,
    qiyiProtocol.service,
    ...ganProtocols.map(({ service }) => service),
  ]),
];
const ADVERTISEMENT_MS = 1500;

/**
 * Chrome on Android keeps Bluetooth's first packets, of 20 bytes, and a page
 * can't ask for longer ones: a longer write never reaches the device. On
 * computers the system settles on longer packets by itself.
 */
const WRITE_LIMIT =
  typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent) ? 20 : undefined;

/**
 * A device's address is only in its advertisements, which browsers show
 * behind a flag. Listen briefly when possible; otherwise it comes from the
 * name, or is typed in.
 */
async function advertisedData(device: Device): Promise<number[] | undefined> {
  if (!device.watchAdvertisements) return undefined;
  const abort = new AbortController();
  let listener: ((event: Event) => void) | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<number[] | undefined>((resolve) => {
      timeout = setTimeout(() => resolve(undefined), ADVERTISEMENT_MS);
      listener = (event) => {
        const data = (event as AdvertisementEvent).manufacturerData;
        const company = COMPANIES.find((id) => data?.has(id));
        if (data && company !== undefined) resolve(bytesOf(data.get(company)!));
      };
      device.addEventListener('advertisementreceived', listener);
      device.watchAdvertisements!({ signal: abort.signal }).catch(() => resolve(undefined));
    });
  } finally {
    clearTimeout(timeout);
    if (listener) device.removeEventListener('advertisementreceived', listener);
    abort.abort();
  }
}

/** Devices whose advertisements were heard, so it isn't waited for again. */
const advertised = new Map<string, number[]>();

async function found(device: Device, listen: boolean): Promise<FoundDevice> {
  devices.set(device.id, device);
  const name = (device.name ?? '').trim();
  const data = advertised.get(device.id) ?? (listen ? await advertisedData(device) : undefined);
  if (data) advertised.set(device.id, data);
  return data ? { id: device.id, name, manufacturerData: data } : { id: device.id, name };
}

export const transport: Transport = {
  choosesDevice: true,

  availability: async (): Promise<BluetoothAvailability> => {
    const api = bluetoothApi();
    if (!api) return 'unsupported';
    try {
      if (api.getAvailability && !(await api.getAvailability())) return 'off';
    } catch {
      // Some browsers throw instead of answering; try anyway.
    }
    return 'ready';
  },

  watchAvailability: (onChange) => {
    const api = bluetoothApi();
    if (!api?.addEventListener) return () => {};
    // The event says whether there is an adapter to use: none is the same as it off.
    const changed = (event: Event) =>
      onChange((event as Event & { value?: boolean }).value === false ? 'off' : 'ready');
    api.addEventListener('availabilitychanged', changed);
    return () => api.removeEventListener?.('availabilitychanged', changed);
  },

  search: async (onFound) => {
    const api = bluetoothApi();
    if (!api) throw new Error('unsupported');
    const device = await api.requestDevice({
      filters: NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
      optionalServices: SERVICES,
      optionalManufacturerData: COMPANIES,
    });
    onFound(await found(device, true));
    return () => {};
  },

  known: async () => {
    const api = bluetoothApi();
    if (!api?.getDevices) return [];
    try {
      const allowed = await api.getDevices();
      const ours = allowed.filter((device) => isKnownName(device.name));
      return Promise.all(ours.map((device) => found(device, false)));
    } catch {
      return [];
    }
  },

  connect: async (device, onDisconnect) => {
    const browserDevice = devices.get(device.id);
    if (!browserDevice?.gatt) throw new Error('unknown device');
    let closed = false;
    const handleDisconnect = () => {
      browserDevice.removeEventListener('gattserverdisconnected', handleDisconnect);
      if (closed) return;
      closed = true;
      onDisconnect();
    };
    browserDevice.addEventListener('gattserverdisconnected', handleDisconnect);
    const server = await browserDevice.gatt.connect();
    const characteristics = new Map<string, Characteristic>();
    const characteristicFor = async (service: string, characteristic: string) => {
      const key = `${service}/${characteristic}`;
      let found = characteristics.get(key);
      if (!found) {
        found = await (await server.getPrimaryService(service)).getCharacteristic(characteristic);
        characteristics.set(key, found);
      }
      return found;
    };

    const services = await server.getPrimaryServices().catch((): Service[] => []);
    const link: Link = {
      services: services.map(({ uuid }) => fullUuid(uuid)),
      subscribe: async (service, characteristic, onValue) => {
        const target = await characteristicFor(service, characteristic);
        target.addEventListener('characteristicvaluechanged', () => {
          if (target.value) onValue(bytesOf(target.value));
        });
        await target.startNotifications();
      },
      write: async (service, characteristic, bytes) => {
        await (await characteristicFor(service, characteristic)).writeValue(new Uint8Array(bytes));
      },
      ...(WRITE_LIMIT ? { writeLimit: WRITE_LIMIT } : {}),
      disconnect: async () => {
        closed = true;
        browserDevice.removeEventListener('gattserverdisconnected', handleDisconnect);
        if (server.connected) server.disconnect();
      },
    };
    return link;
  },
};
