import { requireOptionalNativeModule } from 'expo';
import type * as SecureStoreType from 'expo-secure-store';

import { preferencesStorage } from '@/state/storage';

import type { RememberedAccount, SessionStorage } from './sessionStorageTypes';

const REMEMBERED = 'account';
/** Set while there is a session: lives and dies with the app, unlike the Keychain. */
const HAS_SESSION = 'accountSession';

/**
 * Loaded only if this build has it: importing it in an older one throws, and
 * an account, which is optional, would keep the whole app from opening.
 */
const SecureStore: typeof SecureStoreType | null =
  requireOptionalNativeModule('ExpoSecureStore') === null
    ? null
    : // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-secure-store') as typeof SecureStoreType);

const OPTIONS: SecureStoreType.SecureStoreOptions = SecureStore
  ? { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
  : {};

/**
 * Where the app keeps the sign-in: the Keychain (iOS) or the Keystore
 * (Android), until the person signs out. Who is signed in (not the session)
 * is in the preferences, so the first frame already knows.
 */
export const sessionStorage: SessionStorage = {
  available: SecureStore !== null,
  asksToStay: false,
  setStay: () => {},
  getItem: async (key) => {
    if (!SecureStore) return null;
    // The Keychain outlives the app: after reinstalling, a session this
    // installation didn't save is dropped instead of signing in by itself.
    if (!preferencesStorage.get(HAS_SESSION)) {
      await SecureStore.deleteItemAsync(key, OPTIONS);
      return null;
    }
    return SecureStore.getItemAsync(key, OPTIONS);
  },
  setItem: async (key, value) => {
    if (!SecureStore) return;
    preferencesStorage.set(HAS_SESSION, '1');
    await SecureStore.setItemAsync(key, value, OPTIONS);
  },
  removeItem: async (key) => {
    await SecureStore?.deleteItemAsync(key, OPTIONS);
  },
  remembered: () => {
    try {
      const raw = preferencesStorage.get(REMEMBERED);
      return raw ? (JSON.parse(raw) as RememberedAccount) : null;
    } catch {
      return null;
    }
  },
  remember: (account) => preferencesStorage.set(REMEMBERED, account ? JSON.stringify(account) : ''),
};
