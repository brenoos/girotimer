/**
 * What Android asks of an app before it can find Bluetooth devices, by API level.
 *
 * - Android 12 (31) and later: "nearby devices" (scan and connect), nothing about location.
 * - Android 6 to 11 (23 to 30): the Location permission, and Location turned on in the
 *   system; without either the search finds nothing and says nothing.
 *
 * Connecting needs a run-time permission only from Android 12 (before, Bluetooth's are
 * granted at install).
 */
export type AndroidBluetoothNeeds = {
  /** Run-time permissions to ask for before searching. */
  search: readonly string[];
  /** Run-time permissions to ask for before connecting. */
  connect: readonly string[];
  /** Whether the system's Location must be on to search. */
  location: boolean;
};

export const ANDROID_PERMISSIONS = {
  scan: 'android.permission.BLUETOOTH_SCAN',
  connect: 'android.permission.BLUETOOTH_CONNECT',
  fineLocation: 'android.permission.ACCESS_FINE_LOCATION',
} as const;

export function androidBluetoothNeeds(apiLevel: number): AndroidBluetoothNeeds {
  if (apiLevel >= 31) {
    const nearby = [ANDROID_PERMISSIONS.scan, ANDROID_PERMISSIONS.connect];
    return { search: nearby, connect: nearby, location: false };
  }
  // From Android 10 a coarse location isn't enough to search; the fine one covers 6 to 9 too.
  return { search: [ANDROID_PERMISSIONS.fineLocation], connect: [], location: true };
}
