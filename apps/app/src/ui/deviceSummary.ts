import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';

import type { DeviceKind } from '@/core/devices/identify';
import { LOW_BATTERY, useDevice } from '@/state/device';
import { usePreferences } from '@/state/preferences';

export type DeviceSummary = {
  /**
   * What is connected; null when nothing is, and the icon is then Bluetooth's alone,
   * in gray, however many were used before.
   */
  kind: DeviceKind | null;
  /**
   * Connected, or the last one used, which the phone connects to again by itself. A
   * browser doesn't: there it is named only while it is connected or connecting.
   */
  name: string | null;
  connected: boolean;
  low: boolean;
  /** One line about it: its state, or what can be connected. */
  detail: string;
};

/** The Bluetooth device, in what every place that shows it needs. */
export function useDeviceSummary(): DeviceSummary {
  const { t: translate } = useTranslation();
  const status = useDevice((store) => store.status);
  const connectedKind = useDevice((store) => store.kind);
  const battery = useDevice((store) => store.battery);
  const current = useDevice((store) => store.device);
  const smartTimer = usePreferences((store) => store.smartTimer);
  const smartCube = usePreferences((store) => store.smartCube);
  const lastDevice = usePreferences((store) => store.lastDevice);

  const connected = status === 'connected';
  const remembered = lastDevice === 'cube' ? smartCube : lastDevice === 'timer' ? smartTimer : null;
  const name =
    (connected || (status === 'connecting' && Platform.OS === 'web')
      ? current?.name
      : Platform.OS === 'web'
        ? null
        : remembered?.name) ?? null;
  return {
    kind: connected ? connectedKind : null,
    name,
    connected,
    low: connected && battery !== null && battery < LOW_BATTERY,
    detail: connected
      ? battery === null
        ? translate('bluetooth.connected')
        : translate('bluetooth.connectedBattery', { percent: battery })
      : name === null
        ? translate('bluetooth.detail')
        : status === 'connecting'
          ? translate('bluetooth.connecting')
          : translate('bluetooth.notConnected'),
  };
}
