import { Platform } from 'react-native';
import { create } from 'zustand';

/**
 * On web only one tab at a time can hold the database's files. The tab that
 * has them holds a Web Lock for as long as it lives; another one waits for
 * it, says so, and can ask for it ("Use here"): the first tab then reloads
 * into the same wait. Whoever waits gets the database as soon as it is free,
 * also when the other tab is just closed. On a phone the app is alone.
 */
export const useTab = create<{ elsewhere: boolean }>(() => ({ elsewhere: false }));

const LOCK = 'giro-database';
const CHANNEL = 'giro-database';
/** Set before a tab reloads to give the database away, so it doesn't take it back. */
const YIELDED = 'giro-database-yielded';
const TAKE = 'take';

const forever = new Promise<never>(() => undefined);

function supported() {
  return (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    'locks' in navigator &&
    typeof BroadcastChannel !== 'undefined'
  );
}

function readYielded(): boolean {
  try {
    return sessionStorage.getItem(YIELDED) !== null;
  } catch {
    return false;
  }
}

function writeYielded(yielded: boolean) {
  try {
    if (yielded) sessionStorage.setItem(YIELDED, '1');
    else sessionStorage.removeItem(YIELDED);
  } catch {
    // Without storage the reloaded tab asks again, and waits behind this one.
  }
}

/** Once the database is this tab's: another tab asking for it makes this one let go. */
function listen() {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (message: MessageEvent) => {
    if (message.data !== TAKE) return;
    writeYielded(true);
    window.location.reload();
  };
}

/** Resolves once this tab may open the database. */
export function claimTab(): Promise<void> {
  if (!supported()) return Promise.resolve();
  return new Promise((resolve) => {
    const acquired = () => {
      writeYielded(false);
      useTab.setState({ elsewhere: false });
      listen();
      resolve();
      // Held until the page goes away.
      return forever;
    };
    const wait = () => {
      useTab.setState({ elsewhere: true });
      void navigator.locks.request(LOCK, acquired);
    };
    if (readYielded()) {
      wait();
      return;
    }
    void navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => {
      if (lock) return acquired();
      wait();
      return undefined;
    });
  });
}

/** Asks the tab that has the database to give it to this one. */
export function takeTab() {
  if (!supported()) return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(TAKE);
  channel.close();
}
