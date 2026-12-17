import Storage from 'expo-sqlite/kv-store';

/**
 * Synchronous key-value storage for small preferences, read before the first
 * frame. Native uses the SQLite-backed kv-store; web uses localStorage
 * (storage.web.ts), because SQLite on web only opens asynchronously.
 */
export const preferencesStorage = {
  get(key: string): string | null {
    return Storage.getItemSync(key);
  },
  set(key: string, value: string): void {
    Storage.setItemSync(key, value);
  },
};
