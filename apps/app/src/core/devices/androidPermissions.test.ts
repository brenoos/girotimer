import { describe, expect, it } from 'vitest';

import { ANDROID_PERMISSIONS, androidBluetoothNeeds } from './androidPermissions';

describe('what Android asks for before Bluetooth', () => {
  it('asks for nearby devices from Android 12, and not for location', () => {
    for (const apiLevel of [31, 33, 36]) {
      const needs = androidBluetoothNeeds(apiLevel);
      expect(needs.search).toEqual([ANDROID_PERMISSIONS.scan, ANDROID_PERMISSIONS.connect]);
      expect(needs.connect).toEqual([ANDROID_PERMISSIONS.scan, ANDROID_PERMISSIONS.connect]);
      expect(needs.location).toBe(false);
    }
  });

  it('asks for the fine location from Android 6 to 11, and needs Location on', () => {
    for (const apiLevel of [23, 28, 29, 30]) {
      const needs = androidBluetoothNeeds(apiLevel);
      expect(needs.search).toEqual([ANDROID_PERMISSIONS.fineLocation]);
      // Bluetooth's own permissions are granted at install there.
      expect(needs.connect).toEqual([]);
      expect(needs.location).toBe(true);
    }
  });
});
