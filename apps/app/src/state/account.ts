import { randomUUID } from 'expo-crypto';
import { create } from 'zustand';

import type { BackupData } from '@/core/backup';
import {
  AccountChangedError,
  backUpAccount,
  LocalDataChangedError,
  replaceAccount,
  replaceWithAccount,
  synchronize,
} from '@/core/sync/engine';
import { decideJoining } from '@/core/sync/joining';
import { createSyncStore, type LocalContents, type SyncStore } from '@/core/sync/store';
import type { AccountContents } from '@/core/sync/types';
import type { Database } from '@/db/client';
import english from '@/i18n/en-US.json';
import portuguese from '@/i18n/pt-BR.json';
import { configuration } from '@/sync/configuration';
import { createConnection } from '@/sync/connection';
import { createServer, reasonOf, type AccountServer, type Reason } from '@/sync/server';
import { sessionStorage } from '@/sync/sessionStorage';
import type { RememberedAccount } from '@/sync/sessionStorageTypes';

import { useFocusMode } from './focus';

/** Both sides have data: nothing is mixed until the person chooses. */
export type PendingChoice = {
  local: LocalContents;
  account: AccountContents;
  /** The device's data was last synced with another account. */
  fromAnotherAccount: boolean;
  /** Which side changed while choosing, so the numbers are new ones. */
  changed: 'here' | 'account' | null;
};

type AccountStore = {
  /** False in builds without an account server: nothing about accounts shows. */
  available: boolean;
  account: RememberedAccount | null;
  /** The sign-in ended elsewhere (revoked, account deleted): it has to be done again. */
  expired: boolean;
  choice: PendingChoice | null;
  syncing: boolean;
  /** Why the last sync failed, if it did. */
  problem: Reason | null;
  lastSyncedAt: number | null;
  /** Changes recorded here and not sent yet. */
  pending: number;

  /** Gives the database, once it's open. */
  attach: (database: Database) => void;
  sendCode: (email: string, language: string) => Promise<void>;
  enterCode: (email: string, code: string, stay: boolean) => Promise<void>;
  /** Syncs now, or right after the sync that is running. */
  sync: () => Promise<void>;
  /** Tells the account the app's language, so its emails come in it. */
  tellLanguage: (language: string) => Promise<void>;
  /** Sends what is here to the account, and brings what is there. */
  merge: () => Promise<void>;
  /** Deletes what is here and brings what is in the account. */
  replaceLocal: () => Promise<void>;
  /** Deletes from the account, and so from the other devices, what isn't here. */
  replaceAccount: () => Promise<void>;
  /** What the account has, to save to a file before replacing it. */
  backUpAccount: () => Promise<BackupData>;
  /** Whether the times here are all in the account, so they can be removed from this device. */
  canRemove: () => boolean;
  /**
   * Signs out of this device. With `remove`, also takes the times off it, if
   * the account has them all; returns false, still signed in, if it doesn't.
   */
  signOut: (remove: boolean) => Promise<boolean>;
  /** Deletes the account. The times on this device stay. */
  deleteAccount: () => Promise<void>;
};

const server: AccountServer | null =
  configuration && sessionStorage.available ? createServer(configuration) : null;
let store: SyncStore | null = null;
/** The app's own empty session, until the first download says if it's needed. */
let starter: string | null = null;
let running: Promise<void> | null = null;
let again = false;

/** The name the app gives to the session it creates, in every language. */
const defaultNames = [english.sessions.defaultName, portuguese.sessions.defaultName];

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export const useAccount = create<AccountStore>((set, get) => {
  const readPending = () => {
    try {
      set({ pending: store?.pendingCount() ?? 0 });
    } catch (error) {
      // Only a number on the account screen: never a reason to stop.
      console.warn('Counting what is left to sync failed:', error);
    }
  };

  /** Still signed in to the account that started this, and nobody is solving. */
  const stillGood = (account: RememberedAccount) => () =>
    get().account?.id === account.id && !useFocusMode.getState().active;

  /** Asks again when the sign-in is over; keeps the account, to fill in the email. */
  const failed = (error: unknown) => {
    const reason = reasonOf(error);
    if (reason === 'failed') console.warn('Sync failed:', error);
    set(reason === 'signedOut' ? { expired: true, problem: null } : { problem: reason });
  };

  /** Links the device to the account, or leaves a choice pending. True if it's linked. */
  const join = async (
    account: RememberedAccount,
    accountServer: AccountServer,
    syncStore: SyncStore,
  ): Promise<boolean> => {
    if (syncStore.state().accountId === account.id) return true;
    if (get().choice) return false;
    const contents = await accountServer.summary();
    if (!stillGood(account)()) return false;
    // Read after the answer came: something may have been recorded meanwhile.
    const local = syncStore.contents();
    if (decideJoining(account.id, local, contents) === 'ask') {
      const fromAnotherAccount = local.linkedTo !== null;
      set({ choice: { local, account: contents, fromAnotherAccount, changed: null } });
      return false;
    }
    starter = syncStore.adopt(account.id, randomUUID(), defaultNames);
    return true;
  };

  const runOnce = async () => {
    const { account, expired } = get();
    if (!server || !store || !account || expired) return;
    if (useFocusMode.getState().active) return;
    set({ syncing: true });
    try {
      if (!(await join(account, server, store))) return;
      const finished = await synchronize(store, server, {
        now: Date.now,
        newDeviceId: randomUUID,
        starter,
        pause,
        shouldContinue: stillGood(account),
      });
      if (!finished) return;
      starter = null;
      set({ problem: null, lastSyncedAt: Date.now() });
    } catch (error) {
      if (get().account?.id === account.id) failed(error);
    } finally {
      set({ syncing: false });
      readPending();
    }
  };

  const sync = async (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await runOnce();
      } while (again);
    })().finally(() => {
      running = null;
    });
    return running;
  };

  /** Waits for the sync that is running, so nothing changes under what comes next. */
  const settle = async () => {
    again = false;
    await running;
  };

  const forget = () => {
    sessionStorage.remember(null);
    starter = null;
    set({
      account: null,
      expired: false,
      choice: null,
      problem: null,
      lastSyncedAt: null,
      pending: 0,
    });
  };

  return {
    available: server !== null,
    account: server ? sessionStorage.remembered() : null,
    expired: false,
    choice: null,
    syncing: false,
    problem: null,
    lastSyncedAt: null,
    pending: 0,

    attach: (database) => {
      store ??= createSyncStore(createConnection(database));
      readPending();
    },

    sendCode: async (email, language) => {
      await server?.sendCode(email, language);
    },

    enterCode: async (email, code, stay) => {
      if (!server) return;
      // Before: the session is written as soon as the code is right.
      sessionStorage.setStay(stay);
      const account = await server.enterCode(email, code);
      await settle();
      sessionStorage.remember(account);
      starter = null;
      set({ account, expired: false, choice: null, problem: null, lastSyncedAt: null });
      await sync();
    },

    sync,

    tellLanguage: async (language) => {
      const { account, expired } = get();
      if (!server || !account || expired || account.language === language) return;
      try {
        await server.setLanguage(language);
      } catch {
        // Only the language of an email: tried again when the app opens.
        return;
      }
      if (get().account?.id !== account.id) return;
      const told = { ...account, language };
      sessionStorage.remember(told);
      set({ account: told });
    },

    merge: async () => {
      const { account, choice } = get();
      if (!store || !account || !choice) return;
      await settle();
      starter = store.adopt(account.id, randomUUID(), defaultNames);
      set({ choice: null });
      await sync();
    },

    replaceLocal: async () => {
      const { account, choice } = get();
      if (!server || !store || !account || !choice) return;
      await settle();
      set({ syncing: true, problem: null });
      try {
        const finished = await replaceWithAccount(store, server, {
          accountId: account.id,
          deviceId: randomUUID(),
          version: choice.local.version,
          now: Date.now,
          pause,
          shouldContinue: stillGood(account),
        });
        if (finished) set({ choice: null, lastSyncedAt: Date.now() });
      } catch (error) {
        if (error instanceof LocalDataChangedError) {
          set({ choice: { ...choice, local: store.contents(), changed: 'here' } });
        } else {
          // Past the point of discarding, the device is already linked: just sync.
          if (store.state().accountId === account.id) set({ choice: null });
          failed(error);
        }
      } finally {
        set({ syncing: false });
        readPending();
      }
    },

    replaceAccount: async () => {
      const { account, choice } = get();
      if (!server || !store || !account || !choice) return;
      await settle();
      set({ syncing: true, problem: null });
      try {
        const linked = await replaceAccount(store, server, {
          accountId: account.id,
          deviceId: randomUUID(),
          version: choice.local.version,
          account: choice.account,
          now: Date.now,
          pause,
          shouldContinue: stillGood(account),
        });
        if (!linked) return;
        // Linked, and what to send and delete is noted: from here on it's a sync.
        starter = null;
        set({ choice: null });
        await sync();
      } catch (error) {
        if (error instanceof LocalDataChangedError) {
          set({ choice: { ...choice, local: store.contents(), changed: 'here' } });
        } else if (error instanceof AccountChangedError) {
          const contents = await server.summary().catch(() => null);
          if (contents) set({ choice: { ...choice, account: contents, changed: 'account' } });
          else set({ problem: 'offline' });
        } else {
          if (store.state().accountId === account.id) set({ choice: null });
          failed(error);
        }
      } finally {
        set({ syncing: false });
        readPending();
      }
    },

    backUpAccount: async () => {
      const { account } = get();
      if (!server || !account) throw new Error('Not signed in');
      const data = await backUpAccount(server, { now: Date.now, deviceId: randomUUID() });
      if (!data) throw new Error('Stopped');
      return data;
    },

    canRemove: () => store !== null && store.state().accountId === get().account?.id,

    signOut: async (remove) => {
      const { account } = get();
      if (!server || !account) return true;
      if (remove) {
        if (!store || !get().canRemove()) return false;
        await sync();
        if (get().expired || get().problem !== null || store.pendingCount() > 0) return false;
        // Right after checking, with nothing awaited in between: a solve
        // recorded later is never removed unsent.
        store.wipe();
      }
      forget();
      await settle();
      await server.signOut();
      return true;
    },

    deleteAccount: async () => {
      const { account } = get();
      if (!server || !account) return;
      await settle();
      await server.deleteAccount(account.email);
      forget();
      store?.unlink();
      await server.signOut();
    },
  };
});
