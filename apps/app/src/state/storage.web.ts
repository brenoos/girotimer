/** Web variant of storage.ts. localStorage can be blocked; callers catch errors. */
export const preferencesStorage = {
  get(key: string): string | null {
    return window.localStorage.getItem(key);
  },
  set(key: string, value: string): void {
    window.localStorage.setItem(key, value);
  },
};
