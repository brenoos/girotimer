import type { RememberedAccount, SessionStorage } from './sessionStorageTypes';

const REMEMBERED = 'giro-account-remembered';

/**
 * Where the browser keeps the sign-in. "Stay signed in" chooses between the
 * storage that outlives the browser and the one that ends with the tab. Each
 * access may throw (blocked storage): then nobody is signed in.
 */
let stay = false;

const stores = () => [window.localStorage, window.sessionStorage];

function read(key: string): string | null {
  try {
    for (const store of stores()) {
      const value = store.getItem(key);
      if (value !== null) return value;
    }
  } catch {
    // Blocked storage.
  }
  return null;
}

/** Writes where the choice says, and nowhere else. */
function write(key: string, value: string | null) {
  try {
    for (const store of stores()) store.removeItem(key);
    if (value === null) return;
    (stay ? window.localStorage : window.sessionStorage).setItem(key, value);
  } catch {
    // Blocked storage: signed in only until the page closes.
  }
}

/** After a reload, renewed sessions go back to where they were found. */
function recall() {
  try {
    stay = window.localStorage.getItem(REMEMBERED) !== null;
  } catch {
    stay = false;
  }
}
recall();

export const sessionStorage: SessionStorage = {
  available: true,
  asksToStay: true,
  setStay: (value) => {
    stay = value;
  },
  getItem: async (key) => read(key),
  setItem: async (key, value) => write(key, value),
  removeItem: async (key) => write(key, null),
  remembered: () => {
    try {
      const raw = read(REMEMBERED);
      return raw ? (JSON.parse(raw) as RememberedAccount) : null;
    } catch {
      return null;
    }
  },
  remember: (account) => write(REMEMBERED, account ? JSON.stringify(account) : null),
};
