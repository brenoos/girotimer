import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import type BleManagerType from 'react-native-ble-manager';
import type { Peripheral } from 'react-native-ble-manager';

import { ANDROID_PERMISSIONS, androidBluetoothNeeds } from '@/core/devices/androidPermissions';
import { isKnownName } from '@/core/devices/identify';

import { fullUuid, uuidKey, type BluetoothAvailability, type Transport } from './types';

/**
 * Native Bluetooth through react-native-ble-manager. The native module is loaded on
 * first use, so a build without it reports "unsupported" instead of crashing.
 */
let manager: typeof BleManagerType | null | undefined;
let started: Promise<void> | null = null;

function loadManager(): typeof BleManagerType | null {
  if (manager !== undefined) return manager;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    manager = (require('react-native-ble-manager') as { default: typeof BleManagerType }).default;
  } catch {
    manager = null;
  }
  return manager;
}

async function ready(): Promise<typeof BleManagerType | null> {
  const bluetooth = loadManager();
  if (!bluetooth) return null;
  started ??= bluetooth.start({ showAlert: false }).catch((error: unknown) => {
    started = null;
    throw error;
  });
  await started;
  return bluetooth;
}

/** What this Android asks for before searching and connecting; null elsewhere. */
const needs = Platform.OS === 'android' ? androidBluetoothNeeds(Number(Platform.Version)) : null;

/**
 * Whether the system's Location is on, from `modules/giro-location` (Android only). A build
 * without it answers null, and the search is tried anyway.
 */
const locationState = needs?.location
  ? requireOptionalNativeModule<{ isLocationEnabled: () => boolean }>('GiroLocation')
  : null;

/** The Location permission was refused when asked (Android 11 and older). */
let locationRefused = false;

async function androidPermissions(purpose: 'search' | 'connect'): Promise<boolean> {
  const asked = needs?.[purpose] ?? [];
  if (asked.length === 0) return true;
  const results = await PermissionsAndroid.requestMultiple(asked as Permission[]);
  const granted = Object.values(results).every(
    (result) => result === PermissionsAndroid.RESULTS.GRANTED,
  );
  if (needs?.location && purpose === 'search') locationRefused = !granted;
  return granted;
}

function locationOff(): boolean {
  if (!needs?.location || !locationState) return false;
  try {
    return !locationState.isLocationEnabled();
  } catch {
    return false;
  }
}

/** Addresses are in the maker's data: company id (2 bytes, little endian), then the data. */
function manufacturerData(peripheral: Peripheral): number[] | undefined {
  const raw = peripheral.advertising?.manufacturerRawData?.bytes;
  if (raw && raw.length > 2) return raw.slice(2);
  const [first] = Object.values(peripheral.advertising?.manufacturerData ?? {});
  return first?.bytes;
}

function nameOf(peripheral: Peripheral): string {
  return (peripheral.advertising?.localName ?? peripheral.name ?? '').trim();
}

export const transport: Transport = {
  choosesDevice: false,

  availability: async (): Promise<BluetoothAvailability> => {
    try {
      const bluetooth = await ready();
      if (!bluetooth) return 'unsupported';
      const state = await bluetooth.checkState();
      if (state === 'on') {
        if (
          locationRefused &&
          !(await PermissionsAndroid.check(ANDROID_PERMISSIONS.fineLocation as Permission))
        ) {
          return 'locationDenied';
        }
        locationRefused = false;
        return locationOff() ? 'locationOff' : 'ready';
      }
      if (state === 'unauthorized') return 'unauthorized';
      if (state === 'unsupported') return 'unsupported';
      return 'off';
    } catch {
      return 'unsupported';
    }
  },

  search: async (onFound) => {
    const bluetooth = await ready();
    if (!bluetooth) throw new Error('unsupported');
    if (!(await androidPermissions('search'))) {
      throw new Error(needs?.location ? 'location denied' : 'unauthorized');
    }
    if (locationOff()) throw new Error('location off');
    /** Whether what was reported of each one had its maker's data, which may come later. */
    const reported = new Map<string, boolean>();
    const subscription = bluetooth.onDiscoverPeripheral((peripheral) => {
      const name = nameOf(peripheral);
      const data = manufacturerData(peripheral);
      const before = reported.get(peripheral.id);
      if (!isKnownName(name) || (before !== undefined && (before || !data))) return;
      reported.set(peripheral.id, data !== undefined);
      onFound({ id: peripheral.id, name, manufacturerData: data });
    });
    // These devices don't advertise their services, so scan everything and keep the names we know.
    await bluetooth.scan({ serviceUUIDs: [], seconds: 0, allowDuplicates: false });
    return () => {
      subscription.remove();
      void bluetooth.stopScan().catch(() => {});
    };
  },

  known: async () => [],

  connect: async (device, onDisconnect) => {
    const bluetooth = await ready();
    if (!bluetooth) throw new Error('unsupported');
    if (!(await androidPermissions('connect'))) throw new Error('unauthorized');
    await bluetooth.connect(device.id);
    const information = await bluetooth.retrieveServices(device.id);
    // A QiYi cube's messages are longer than Android's first packets.
    if (Platform.OS === 'android') await bluetooth.requestMTU(device.id, 247).catch(() => {});
    /** Characteristics that only take writes nobody confirms. */
    const unconfirmed = new Set(
      (information.characteristics ?? [])
        .filter(({ properties }) => !properties.Write && properties.WriteWithoutResponse)
        .map(({ service, characteristic }) => `${uuidKey(service)}/${uuidKey(characteristic)}`),
    );

    const listeners = new Map<string, (bytes: number[]) => void>();
    const values = bluetooth.onDidUpdateValueForCharacteristic((update) => {
      if (update.peripheral !== device.id) return;
      listeners.get(uuidKey(update.characteristic))?.(update.value);
    });
    let closed = false;
    const disconnection = bluetooth.onDisconnectPeripheral((event) => {
      if (event.peripheral !== device.id || closed) return;
      closed = true;
      values.remove();
      disconnection.remove();
      onDisconnect();
    });

    return {
      services: (information.services ?? []).map(({ uuid }) => fullUuid(uuid)),
      subscribe: async (service, characteristic, onValue) => {
        listeners.set(uuidKey(characteristic), onValue);
        await bluetooth.startNotification(device.id, service, characteristic);
      },
      write: (service, characteristic, bytes) =>
        unconfirmed.has(`${uuidKey(service)}/${uuidKey(characteristic)}`)
          ? bluetooth.writeWithoutResponse(device.id, service, characteristic, bytes, bytes.length)
          : bluetooth.write(device.id, service, characteristic, bytes, bytes.length),
      disconnect: async () => {
        closed = true;
        values.remove();
        disconnection.remove();
        await bluetooth.disconnect(device.id).catch(() => {});
      },
    };
  },
};
