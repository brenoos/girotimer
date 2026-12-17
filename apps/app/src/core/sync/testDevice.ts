/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { replaceAccount, replaceWithAccount, synchronize } from './engine';
import { createSyncStore } from './store';
import type { AccountContents, SqlConnection, SyncServer } from './types';

/** Only for tests: a device with the app's real database, synced by the real engine. */

/** The account's clock, moved by hand. */
export type Clock = { time: number };

/** One of the app's real migrations, so the triggers are tested too. */
const migration = (name: string) =>
  readFileSync(new URL(`../../db/migrations/${name}.sql`, import.meta.url), 'utf8');

/** A database as the app had it before drills. */
export function createDatabaseBeforeDrills() {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON');
  for (const name of ['0000_init', '0001_account_sync']) database.exec(migration(name));
  return database;
}

/** What opening an updated app does to it. */
export function addDrills(database: DatabaseSync) {
  database.exec(migration('0002_drills'));
  return database;
}

export function createConnection(database: DatabaseSync): SqlConnection {
  return {
    run: (sql, parameters = []) => {
      database.prepare(sql).run(...(parameters as SQLInputValue[]));
    },
    all: <Row>(sql: string, parameters: SQLInputValue[] = []) =>
      database
        .prepare(sql)
        .all(...parameters)
        .map((row) => ({ ...row })) as Row[],
    transaction: (work) => {
      database.exec('BEGIN');
      try {
        work();
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/** A phone or browser, with its own database and a clock that may be wrong. */
export function createDevice(
  name: string,
  server: SyncServer,
  clock: Clock,
  clockError = 0,
  database = addDrills(createDatabaseBeforeDrills()),
) {
  const connection = createConnection(database);
  const store = createSyncStore(connection);
  const now = () => clock.time + clockError;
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
  let devices = 0;
  const device = {
    database,
    connection,
    store,
    change,
    starter: null as string | null,
    signIn: (accountId = 'account') => {
      device.starter = store.adopt(accountId, `${name}-${devices++}`, ['Main']);
    },
    sync: async (shouldContinue?: () => boolean) => {
      const { starter } = device;
      device.starter = null;
      return synchronize(store, server, {
        now,
        newDeviceId: () => `${name}-${devices++}`,
        starter,
        shouldContinue,
      });
    },
    /** "Use only the account's": as the app does it after the person chose. */
    replace: async (
      accountId = 'account',
      { version = store.contents().version, shouldContinue = (): boolean => true } = {},
    ) =>
      replaceWithAccount(store, server, {
        now,
        accountId,
        deviceId: `${name}-${devices++}`,
        version,
        shouldContinue,
      }),
    /** "Use only this device's": links and notes what to send; `sync` sends it. */
    replaceAccount: async (
      account: AccountContents,
      {
        accountId = 'account',
        version = store.contents().version,
        shouldContinue = (): boolean => true,
      } = {},
    ) =>
      replaceAccount(store, server, {
        now,
        accountId,
        deviceId: `${name}-${devices++}`,
        version,
        account,
        shouldContinue,
      }),
    addSession: (id: string, sessionName = id) =>
      change(
        'INSERT INTO sessions (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
        id,
        sessionName,
        now(),
        now(),
      ),
    addSolve: (id: string, sessionId: string, timeMs = 10_000) =>
      change(
        'INSERT INTO solves (id, session_id, time_ms, scramble, puzzle, created_at, updated_at) ' +
          "VALUES (?, ?, ?, 'R U', '333', ?, ?)",
        id,
        sessionId,
        timeMs,
        now(),
        now(),
      ),
    addDrill: (id: string, timeMs = 1_500) =>
      change(
        'INSERT INTO drills (id, kind, case_name, scramble, time_ms, recognition_ms, turns, ' +
          "shortest, created_at, updated_at) VALUES (?, 'pll', 'PLL Aa', 'R U', ?, 400, 9, NULL, ?, ?)",
        id,
        timeMs,
        now(),
        now(),
      ),
    sessions: () =>
      connection.all<{ id: string; name: string }>('SELECT id, name FROM sessions ORDER BY id'),
    solves: () =>
      connection.all<{ id: string; sessionId: string; penalty: string }>(
        'SELECT id, session_id AS sessionId, penalty FROM solves ORDER BY id',
      ),
    drills: () =>
      connection.all<{ id: string; timeMs: number }>(
        'SELECT id, time_ms AS timeMs FROM drills ORDER BY id',
      ),
    everything: () => [
      connection.all('SELECT * FROM sessions ORDER BY id'),
      connection.all('SELECT * FROM solves ORDER BY id'),
      connection.all('SELECT * FROM drills ORDER BY id'),
    ],
  };
  return device;
}

export type TestDevice = ReturnType<typeof createDevice>;
