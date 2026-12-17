import type { SQLInputValue } from 'node:sqlite';

import {
  addDrills,
  createConnection,
  createDatabaseBeforeDrills,
  createDevice,
  type Clock,
} from '../../../apps/app/src/core/sync/testDevice';
import type * as current from '../../../apps/app/src/core/sync/types';

import { replaceAccount, replaceWithAccount, synchronize } from './engine';
import { createSyncStore } from './store';
import type { AccountContents, SyncServer } from './types';

/** A phone with an app from before drills, and its database. */
export function createDeviceBeforeDrills(name: string, server: SyncServer, clock: Clock) {
  const database = createDatabaseBeforeDrills();
  const connection = createConnection(database);
  const store = createSyncStore(connection);
  const now = () => clock.time;
  let devices = 0;
  const newDeviceId = () => `${name}-${devices++}`;
  let starter: string | null = null;
  /** Runs a change made by the person, dated by the test's clock instead of the real one. */
  const change = (sql: string, ...parameters: SQLInputValue[]) => {
    clock.time += 10;
    const before = connection.all<{ last: number | null }>(
      'SELECT MAX(sequence) AS last FROM sync_outbox',
    )[0]!.last;
    database.prepare(sql).run(...parameters);
    connection.run('UPDATE sync_outbox SET changed_at = ? WHERE sequence > ?', [
      now(),
      before ?? 0,
    ]);
  };
  return {
    store,
    change,
    signIn: () => {
      starter = store.adopt('account', newDeviceId(), ['Main']);
    },
    sync: async () => {
      const dropping = starter;
      starter = null;
      return synchronize(store, server, { now, newDeviceId, starter: dropping });
    },
    /** "Use only the account's". */
    replace: () =>
      replaceWithAccount(store, server, {
        now,
        accountId: 'account',
        deviceId: newDeviceId(),
        version: store.contents().version,
      }),
    /** "Use only this device's": `sync` sends it. */
    replaceAccount: (account: AccountContents) =>
      replaceAccount(store, server, {
        now,
        accountId: 'account',
        deviceId: newDeviceId(),
        version: store.contents().version,
        account,
      }),
    addSession: (id: string) =>
      change(
        'INSERT INTO sessions (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
        id,
        id,
        now(),
        now(),
      ),
    addSolve: (id: string, sessionId: string) =>
      change(
        'INSERT INTO solves (id, session_id, time_ms, scramble, puzzle, created_at, updated_at) ' +
          "VALUES (?, ?, 10000, 'R U', '333', ?, ?)",
        id,
        sessionId,
        now(),
        now(),
      ),
    sessions: () => connection.all<{ id: string }>('SELECT id FROM sessions ORDER BY id'),
    solves: () => connection.all<{ id: string }>('SELECT id FROM solves ORDER BY id'),
    everything: () => [
      connection.all('SELECT * FROM sessions ORDER BY id'),
      connection.all('SELECT * FROM solves ORDER BY id'),
    ],
    /** The app is updated: from here on, the device this returns is the one to use. */
    update: (updatedServer: current.SyncServer) =>
      createDevice(`${name}-updated`, updatedServer, clock, 0, addDrills(database)),
  };
}

export type DeviceBeforeDrills = ReturnType<typeof createDeviceBeforeDrills>;
