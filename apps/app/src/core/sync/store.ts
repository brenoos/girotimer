import {
  readDrill,
  readSession,
  readSolve,
  type BackupDrill,
  type BackupSession,
  type BackupSolve,
} from '../backup';

import {
  SYNC_KINDS,
  type PendingEntry,
  type SqlConnection,
  type SyncKind,
  type SyncRow,
} from './types';

/**
 * Rows written per transaction, so a large download doesn't freeze the
 * screen. They go in one statement each way, as JSON: on web every
 * synchronous call to SQLite sets 1 MB aside, so a call per row would run out
 * of memory on a first download.
 */
const ROWS_PER_STEP = 500;
/** Most characters read at a time: a synchronous read on web is limited to 1 MB. */
const CHARACTERS_PER_READ = 400_000;
/** A row's columns without its long texts, roughly, in characters. */
const ROW_CHARACTERS = 500;

const SESSION_COLUMNS = {
  id: 'id',
  name: 'name',
  puzzle: 'puzzle',
  color: 'color',
  pinned: 'pinned',
  sort: 'sort',
  archived: 'archived',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
} satisfies Record<keyof BackupSession, string>;

const SOLVE_COLUMNS = {
  id: 'id',
  sessionId: 'session_id',
  timeMs: 'time_ms',
  penalty: 'penalty',
  scramble: 'scramble',
  puzzle: 'puzzle',
  comment: 'comment',
  inspectionMs: 'inspection_ms',
  movesJson: 'moves_json',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
} satisfies Record<keyof BackupSolve, string>;

const DRILL_COLUMNS = {
  id: 'id',
  kind: 'kind',
  case: 'case_name',
  scramble: 'scramble',
  timeMs: 'time_ms',
  recognitionMs: 'recognition_ms',
  turns: 'turns',
  shortest: 'shortest',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
} satisfies Record<keyof BackupDrill, string>;

const TABLES = {
  session: { name: 'sessions', columns: SESSION_COLUMNS, flags: ['pinned', 'archived'] },
  solve: { name: 'solves', columns: SOLVE_COLUMNS, flags: [] as string[] },
  drill: { name: 'drills', columns: DRILL_COLUMNS, flags: [] as string[] },
} as const;

const READERS = { session: readSession, solve: readSolve, drill: readDrill };

/** The rows of a step, sent as one JSON parameter: [{ id, stamp, data }]. */
const ROWS = 'json_each(?) AS incoming';
const field = (path: string) => `json_extract(incoming.value, '$.${path}')`;

/** No change waiting to be sent is newer than the row (in the server's clock). */
const wins = (kind: SyncKind) =>
  `NOT EXISTS (SELECT 1 FROM sync_outbox WHERE kind = '${kind}' ` +
  `AND row_id = ${field('id')} AND changed_at + ? > ${field('stamp')})`;

function upsertSql(kind: SyncKind): string {
  const { name, columns } = TABLES[kind];
  const updates = Object.values(columns)
    .filter((column) => column !== 'id')
    .map((column) => `${column} = excluded.${column}`);
  const values = Object.keys(columns).map((key) => field(`data.${key}`));
  // A solve whose session is gone: whoever still has the solve sends both again.
  const hasSession =
    kind === 'solve' ? ` AND ${field('data.sessionId')} IN (SELECT id FROM sessions)` : '';
  return (
    `INSERT INTO ${name} (${Object.values(columns).join(', ')}) ` +
    `SELECT ${values.join(', ')} FROM ${ROWS} WHERE ${wins(kind)}${hasSession} ` +
    `ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}`
  );
}

const UPSERT = {
  session: upsertSql('session'),
  solve: upsertSql('solve'),
  drill: upsertSql('drill'),
};

/** Changes not sent yet that a row just replaced. */
const clearReplaced = (kind: SyncKind) =>
  `DELETE FROM sync_outbox WHERE kind = '${kind}' AND EXISTS (SELECT 1 FROM ${ROWS} ` +
  `WHERE ${field('id')} = sync_outbox.row_id ` +
  `AND sync_outbox.changed_at + ? <= ${field('stamp')})`;

function selectList(kind: SyncKind): string {
  return Object.entries(TABLES[kind].columns)
    .map(([key, column]) => `${column} AS "${key}"`)
    .join(', ');
}

function groups<Item>(items: readonly Item[], size: number): Item[][] {
  const result: Item[][] = [];
  for (let start = 0; start < items.length; start += size) {
    result.push(items.slice(start, start + size));
  }
  return result;
}

export type SyncPosition = {
  accountId: string | null;
  deviceId: string | null;
  revision: number;
  /**
   * Up to where drills were read. Behind `revision` after reading the account
   * without them: with an older app, or from a server that doesn't know them.
   */
  drillsRevision: number;
};

export type LocalContents = {
  sessions: number;
  solves: number;
  drills: number;
  /** The account the data was last synced with, if any. */
  linkedTo: string | null;
  /** Changes whenever anything here does. */
  version: number;
};

export type ApplyOptions = {
  /** Server clock minus this device's clock, in ms. */
  clockOffset: number;
  now: () => number;
  /** Called between transactions, so the app can breathe during a large download. */
  pause?: () => Promise<void>;
};

/**
 * This device's side of the sync: what changed here and wasn't sent yet
 * (filled by database triggers), and writing what came from the server
 * without it counting as a change made here.
 */
export function createSyncStore(connection: SqlConnection) {
  /** Writes that the triggers must not record. Rolls back (the flag too) on error. */
  const applying = (work: () => void) =>
    connection.transaction(() => {
      connection.run('UPDATE sync_state SET applying = 1 WHERE id = 1');
      work();
      connection.run('UPDATE sync_state SET applying = 0 WHERE id = 1');
    });

  const clearPending = (kind: SyncKind, id: string) =>
    connection.run('DELETE FROM sync_outbox WHERE kind = ? AND row_id = ?', [kind, id]);

  const note = (kind: SyncKind, id: string, changedAt: number) => {
    clearPending(kind, id);
    connection.run(
      'INSERT INTO sync_outbox (kind, row_id, changed_at, deleted) VALUES (?, ?, ?, 0)',
      [kind, id, changedAt],
    );
  };

  const store = {
    state(): SyncPosition {
      const [row] = connection.all<SyncPosition>(
        'SELECT account_id AS accountId, device_id AS deviceId, revision, ' +
          'drills_revision AS drillsRevision FROM sync_state WHERE id = 1',
      );
      return row ?? { accountId: null, deviceId: null, revision: 0, drillsRevision: 0 };
    },

    /** How far the account was read, and whether its drills were read too. */
    setRevision(revision: number, withDrills: boolean) {
      connection.run(
        'UPDATE sync_state SET revision = ?, ' +
          'drills_revision = CASE WHEN ? THEN ? ELSE drills_revision END WHERE id = 1',
        [revision, withDrills ? 1 : 0, revision],
      );
    },

    /**
     * Links this device's data to an account. Everything here is marked to be
     * sent, and the account is read from the start. Returns the id of the
     * session the app created by itself, if it was never used: it is dropped
     * when the account turns out to have sessions (`dropStarter`), so each
     * new device doesn't leave another empty "Main" behind. It is the only
     * session, or one with the name the app gives (`defaultNames`).
     */
    adopt(accountId: string, deviceId: string, defaultNames: readonly string[]): string | null {
      connection.run('UPDATE sync_state SET account_id = ? WHERE id = 1', [accountId]);
      store.startOver(deviceId);
      const empty = connection.all<{ id: string; name: string; untouched: number }>(
        'SELECT id, name, created_at = updated_at AS untouched FROM sessions ' +
          'WHERE NOT EXISTS (SELECT 1 FROM solves WHERE session_id = sessions.id) ' +
          'ORDER BY created_at',
      );
      const { sessions } = store.contents();
      if (sessions === 1) return empty[0]?.id ?? null;
      const starter = empty.find(({ name, untouched }) => untouched && defaultNames.includes(name));
      return starter?.id ?? null;
    },

    /** Reads the account from the start and marks every row to be sent, dated by its own last change. */
    startOver(deviceId: string) {
      connection.transaction(() => {
        connection.run(
          'UPDATE sync_state SET device_id = ?, revision = 0, drills_revision = 0 WHERE id = 1',
          [deviceId],
        );
        connection.run('DELETE FROM sync_outbox');
        for (const kind of SYNC_KINDS) {
          connection.run(
            `INSERT INTO sync_outbox (kind, row_id, changed_at, deleted)
             SELECT '${kind}', id, updated_at, 0 FROM ${TABLES[kind].name}`,
          );
        }
      });
    },

    /** What this device has, to compare with the account before mixing them. */
    contents(): LocalContents {
      const [row] = connection.all<Omit<LocalContents, 'linkedTo' | 'version'>>(
        'SELECT (SELECT COUNT(*) FROM sessions) AS sessions, ' +
          '(SELECT COUNT(*) FROM solves) AS solves, ' +
          '(SELECT COUNT(*) FROM drills) AS drills',
      );
      // Grows with every change, even after the change was sent.
      const [last] = connection.all<{ version: number }>(
        "SELECT seq AS version FROM sqlite_sequence WHERE name = 'sync_outbox'",
      );
      return {
        sessions: row?.sessions ?? 0,
        solves: row?.solves ?? 0,
        drills: row?.drills ?? 0,
        linkedTo: store.state().accountId,
        version: last?.version ?? 0,
      };
    },

    /**
     * Throws away what is on this device and links it to an account, all or
     * nothing. Only for what the person asked to discard.
     */
    discardAndLink(accountId: string, deviceId: string) {
      applying(() => {
        connection.run('DELETE FROM solves');
        connection.run('DELETE FROM sessions');
        connection.run('DELETE FROM drills');
        connection.run('DELETE FROM sync_outbox');
        connection.run(
          'UPDATE sync_state SET account_id = ?, device_id = ?, revision = 0, ' +
            'drills_revision = 0 WHERE id = 1',
          [accountId, deviceId],
        );
      });
    },

    /**
     * Links this device to an account that is to hold only what is here:
     * every row here is to be sent, and what the account has besides
     * (`remote`) is to be deleted from it. All or nothing, and only for what
     * the person asked to replace. Without `withDrills` the account was read
     * without its drills, and what it may have of them is left alone.
     */
    linkReplacing(
      accountId: string,
      deviceId: string,
      revision: number,
      remote: readonly Pick<SyncRow, 'kind' | 'id'>[],
      withDrills: boolean,
      now: number,
    ) {
      connection.transaction(() => {
        connection.run(
          'UPDATE sync_state SET account_id = ?, device_id = ?, revision = ?, ' +
            'drills_revision = ? WHERE id = 1',
          [accountId, deviceId, revision, withDrills ? revision : 0],
        );
        connection.run('DELETE FROM sync_outbox');
        for (const kind of SYNC_KINDS) {
          const { name } = TABLES[kind];
          connection.run(
            `INSERT INTO sync_outbox (kind, row_id, changed_at, deleted)
             SELECT '${kind}', id, ?, 0 FROM ${name}`,
            [now],
          );
          connection.run(
            `INSERT INTO sync_outbox (kind, row_id, changed_at, deleted)
             SELECT '${kind}', value, ?, 1 FROM json_each(?)
             WHERE value NOT IN (SELECT id FROM ${name})`,
            [now, JSON.stringify(remote.filter((row) => row.kind === kind).map(({ id }) => id))],
          );
        }
      });
    },

    /** Removes the app's own empty session, if it is still empty. */
    dropStarter(id: string) {
      applying(() => {
        if (connection.all('SELECT 1 FROM solves WHERE session_id = ? LIMIT 1', [id]).length) {
          return;
        }
        connection.run('DELETE FROM sessions WHERE id = ?', [id]);
        clearPending('session', id);
      });
    },

    /** Deletes everything on this device without deleting it from the account. */
    wipe() {
      applying(() => {
        connection.run('DELETE FROM solves');
        connection.run('DELETE FROM sessions');
        connection.run('DELETE FROM drills');
        connection.run('DELETE FROM sync_outbox');
        connection.run(
          'UPDATE sync_state SET account_id = NULL, device_id = NULL, revision = 0, ' +
            'drills_revision = 0 WHERE id = 1',
        );
      });
    },

    /** Keeps the data but unlinks it from the account (which no longer exists). */
    unlink() {
      connection.run(
        'UPDATE sync_state SET account_id = NULL, device_id = NULL, revision = 0, ' +
          'drills_revision = 0 WHERE id = 1',
      );
    },

    pendingCount(): number {
      return connection.all<{ total: number }>('SELECT COUNT(*) AS total FROM sync_outbox')[0]!
        .total;
    },

    /**
     * The oldest changes of these kinds to send, with their current columns:
     * up to `limit`, or as many as can be read at once (at least one). With
     * `deletionsOnly`, only rows deleted here.
     */
    pending(
      limit: number,
      kinds: readonly SyncKind[] = SYNC_KINDS,
      deletionsOnly = false,
    ): PendingEntry[] {
      const waiting = connection.all<Omit<PendingEntry, 'data' | 'deleted'> & { size: number }>(
        'SELECT sequence, sync_outbox.kind AS kind, row_id AS id, changed_at AS changedAt, ' +
          'COALESCE(LENGTH(moves_json), 0) + COALESCE(LENGTH(comment), 0) ' +
          '+ COALESCE(LENGTH(solves.scramble), 0) + COALESCE(LENGTH(drills.scramble), 0) ' +
          'AS size FROM sync_outbox ' +
          "LEFT JOIN solves ON sync_outbox.kind = 'solve' AND solves.id = row_id " +
          "LEFT JOIN drills ON sync_outbox.kind = 'drill' AND drills.id = row_id " +
          'WHERE sync_outbox.kind IN (SELECT value FROM json_each(?)) ' +
          'AND (? = 0 OR sync_outbox.deleted = 1) ORDER BY sequence LIMIT ?',
        [JSON.stringify(kinds), deletionsOnly ? 1 : 0, limit],
      );
      let characters = 0;
      const entries = waiting.filter(({ size }, index) => {
        characters += size + ROW_CHARACTERS;
        return index === 0 || characters <= CHARACTERS_PER_READ;
      });
      const rows = {
        session: new Map<string, object>(),
        solve: new Map<string, object>(),
        drill: new Map<string, object>(),
      };
      for (const kind of SYNC_KINDS) {
        const ids = entries.filter((entry) => entry.kind === kind).map((entry) => entry.id);
        if (ids.length === 0) continue;
        const found = connection.all<Record<string, unknown> & { id: string }>(
          `SELECT ${selectList(kind)} FROM ${TABLES[kind].name} ` +
            'WHERE id IN (SELECT value FROM json_each(?))',
          [JSON.stringify(ids)],
        );
        for (const row of found) {
          for (const flag of TABLES[kind].flags) row[flag] = row[flag] === 1;
          rows[kind].set(row.id, row);
        }
      }
      return entries.map(({ sequence, kind, id, changedAt }) => {
        const data = (rows[kind].get(id) ?? null) as Record<string, unknown> | null;
        return { sequence, kind, id, changedAt, deleted: data === null, data };
      });
    },

    /** Forgets changes the server has, unless the row changed again meanwhile. */
    acknowledge(sequences: readonly number[]) {
      connection.run('DELETE FROM sync_outbox WHERE sequence IN (SELECT value FROM json_each(?))', [
        JSON.stringify(sequences),
      ]);
    },

    /**
     * Writes rows from the server. A row with a newer change still to be sent
     * from here is left alone. Sessions go in before their solves, and are
     * deleted after them; a deleted session that still has solves (recorded
     * on a device that didn't know) is kept and sent again, so no time is lost.
     */
    async apply(rows: readonly SyncRow[], options: ApplyOptions): Promise<void> {
      const { clockOffset, now, pause } = options;

      /** Rows as the statements read them; unreadable ones are left out. */
      const readable = (kind: SyncKind, group: readonly SyncRow[]) => {
        const read = READERS[kind];
        return JSON.stringify(
          group.flatMap(({ id, stamp, data }) => {
            const parsed = read(data, now());
            return parsed?.id === id ? [{ id, stamp, data: parsed }] : [];
          }),
        );
      };
      const deletions = (group: readonly SyncRow[]) =>
        JSON.stringify(group.map(({ id, stamp }) => ({ id, stamp })));

      const write = (kind: SyncKind) => (group: readonly SyncRow[]) => {
        const rows = readable(kind, group);
        connection.run(UPSERT[kind], [rows, clockOffset]);
        connection.run(clearReplaced(kind), [rows, clockOffset]);
      };

      const remove = (kind: 'solve' | 'drill') => (group: readonly SyncRow[]) => {
        const rows = deletions(group);
        connection.run(
          `DELETE FROM ${TABLES[kind].name} WHERE id IN (SELECT ${field('id')} FROM ${ROWS} ` +
            `WHERE ${wins(kind)})`,
          [rows, clockOffset],
        );
        connection.run(clearReplaced(kind), [rows, clockOffset]);
      };

      const removeSessions = (group: readonly SyncRow[]) => {
        const rows = deletions(group);
        // Those that still have solves come back, with the solves.
        const revived = connection.all<{ id: string; stamp: number }>(
          `SELECT ${field('id')} AS id, ${field('stamp')} AS stamp FROM ${ROWS} ` +
            `WHERE ${wins('session')} ` +
            `AND ${field('id')} IN (SELECT session_id FROM solves)`,
          [rows, clockOffset],
        );
        connection.run(
          `DELETE FROM sessions WHERE id IN (SELECT ${field('id')} FROM ${ROWS} ` +
            `WHERE ${wins('session')}) AND id NOT IN (SELECT session_id FROM solves)`,
          [rows, clockOffset],
        );
        connection.run(clearReplaced('session'), [rows, clockOffset]);
        for (const { id, stamp } of revived) {
          // Just after the deletion, so the revival wins over it.
          const revivedAt = Math.max(now(), stamp - clockOffset + 1);
          note('session', id, revivedAt);
          connection.run(
            "DELETE FROM sync_outbox WHERE kind = 'solve' " +
              'AND row_id IN (SELECT id FROM solves WHERE session_id = ?)',
            [id],
          );
          connection.run(
            'INSERT INTO sync_outbox (kind, row_id, changed_at, deleted) ' +
              "SELECT 'solve', id, ?, 0 FROM solves WHERE session_id = ?",
            [revivedAt, id],
          );
        }
      };

      const select = (kind: SyncKind, deleted: boolean) =>
        rows.filter((row) => row.kind === kind && row.deleted === deleted);
      const steps: [SyncRow[], (group: readonly SyncRow[]) => void][] = [
        [select('session', false), write('session')],
        [select('solve', false), write('solve')],
        [select('solve', true), remove('solve')],
        [select('session', true), removeSessions],
        [select('drill', false), write('drill')],
        [select('drill', true), remove('drill')],
      ];
      for (const [stepRows, work] of steps) {
        for (const group of groups(stepRows, ROWS_PER_STEP)) {
          applying(() => work(group));
          await pause?.();
        }
      }
    },
  };
  return store;
}

export type SyncStore = ReturnType<typeof createSyncStore>;
