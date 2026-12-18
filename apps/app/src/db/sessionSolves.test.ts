import { drizzle } from 'drizzle-orm/expo-sqlite/driver';
import type { SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addDrills, createDatabaseBeforeDrills } from '../core/sync/testDevice';

import type { Database } from './client';
import { sessionSolvesOf, type SessionSolvesStore } from './sessionSolves';

/** What expo-sqlite would tell: the table and the rowid of each row changed. */
const changeListeners = vi.hoisted(
  () => new Set<(event: { tableName: string; rowId: number }) => void>(),
);
vi.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: (listener: (event: { tableName: string; rowId: number }) => void) => {
    changeListeners.add(listener);
    return { remove: () => changeListeners.delete(listener) };
  },
}));
vi.mock('@/state/focus', () => ({ useFocusMode: { getState: () => ({ active: false }) } }));

/** The app's database, as expo-sqlite would be for Drizzle, and what changed in it. */
function open() {
  const sqlite = addDrills(createDatabaseBeforeDrills());
  // SQLite's update hook, which node:sqlite doesn't offer: the rows changed, in order.
  sqlite.exec(`
    CREATE TEMP TABLE changed (row_id INTEGER NOT NULL);
    CREATE TEMP TRIGGER changed_insert AFTER INSERT ON main.solves BEGIN INSERT INTO changed VALUES (NEW.rowid); END;
    CREATE TEMP TRIGGER changed_update AFTER UPDATE ON main.solves BEGIN INSERT INTO changed VALUES (NEW.rowid); END;
    CREATE TEMP TRIGGER changed_delete AFTER DELETE ON main.solves BEGIN INSERT INTO changed VALUES (OLD.rowid); END;
  `);
  const client = {
    prepareSync: (sql: string) => {
      const statement = sqlite.prepare(sql);
      return {
        executeSync: (parameters: SQLInputValue[]) => {
          const { changes, lastInsertRowid } = statement.run(...parameters);
          return { changes, lastInsertRowId: Number(lastInsertRowid) };
        },
        executeForRawResultSync: (parameters: SQLInputValue[]) => {
          const rows = statement.all(...parameters).map((row) => Object.values(row));
          return { getAllSync: () => rows, getFirstSync: () => rows[0] ?? null };
        },
      };
    },
  };
  return { sqlite, database: drizzle(client as never) as unknown as Database };
}

let sqlite: ReturnType<typeof open>['sqlite'];
let database: Database;
let unsubscribe: (() => void)[] = [];

beforeEach(() => {
  ({ sqlite, database } = open());
  for (const id of ['main', 'other']) {
    sqlite
      .prepare('INSERT INTO sessions (id, name, created_at, updated_at) VALUES (?, ?, 0, 0)')
      .run(id, id);
  }
});
afterEach(() => {
  for (const each of unsubscribe) each();
  unsubscribe = [];
  changeListeners.clear();
});

const add = (id: string, createdAt: number, sessionId = 'main') =>
  sqlite
    .prepare(
      `INSERT INTO solves (id, session_id, time_ms, scramble, puzzle, created_at, updated_at)
       VALUES (?, ?, 10000, 'R U', '333', ?, ?)`,
    )
    .run(id, sessionId, createdAt, createdAt);
const run = (sql: string, ...parameters: SQLInputValue[]) => sqlite.prepare(sql).run(...parameters);

/** Tells the listeners what changed since the last time, as expo-sqlite does after a write. */
function tell() {
  const rows = sqlite.prepare('SELECT row_id FROM changed').all();
  sqlite.exec('DELETE FROM changed');
  for (const { row_id } of rows) {
    for (const listener of [...changeListeners]) {
      listener({ tableName: 'solves', rowId: Number(row_id) });
    }
  }
}

/** Past the moment changes are gathered in, and the read after it. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 40));

function watch(sessionId: string): SessionSolvesStore {
  const store = sessionSolvesOf(database, sessionId);
  unsubscribe.push(store.subscribe(() => {}));
  return store;
}
const shown = (store: SessionSolvesStore) => store.snapshot().data.map((solve) => solve.id);

describe('the solves of a session', () => {
  it('are read oldest first, without the other sessions', async () => {
    add('b', 200);
    add('a', 100);
    add('x', 150, 'other');
    const store = watch('main');
    expect(store.snapshot().updatedAt).toBeUndefined();
    await settled();
    expect(shown(store)).toEqual(['a', 'b']);
    expect(store.snapshot().data[0]).toEqual({
      id: 'a',
      sessionId: 'main',
      timeMs: 10_000,
      penalty: 'none',
      scramble: 'R U',
      puzzle: '333',
      comment: null,
      inspectionMs: null,
      createdAt: 100,
      updatedAt: 100,
    });
  });

  it('follow what changes, row by row', async () => {
    add('a', 100);
    add('b', 200);
    const store = watch('main');
    await settled();

    add('c', 300);
    tell();
    await settled();
    expect(shown(store)).toEqual(['a', 'b', 'c']);

    run("UPDATE solves SET penalty = 'plus2' WHERE id = 'c'");
    tell();
    await settled();
    expect(store.snapshot().data[2]).toMatchObject({ id: 'c', penalty: 'plus2' });

    run("DELETE FROM solves WHERE id = 'b'");
    tell();
    await settled();
    expect(shown(store)).toEqual(['a', 'c']);

    // Moved out, then back in.
    run("UPDATE solves SET session_id = 'other' WHERE id = 'a'");
    tell();
    await settled();
    expect(shown(store)).toEqual(['c']);
    run("UPDATE solves SET session_id = 'main' WHERE id = 'a'");
    tell();
    await settled();
    expect(shown(store)).toEqual(['a', 'c']);
  });

  it('come back after being deleted and put back', async () => {
    add('a', 100);
    add('b', 200);
    const store = watch('main');
    await settled();
    run("DELETE FROM solves WHERE id = 'b'");
    add('b', 200);
    tell();
    await settled();
    expect(shown(store)).toEqual(['a', 'b']);
  });

  it('are read again whole after many changes at once', async () => {
    const store = watch('main');
    await settled();
    sqlite.exec('BEGIN');
    for (let index = 0; index < 600; index++) add(`solve-${index}`, 1_000 + index);
    sqlite.exec('COMMIT');
    tell();
    await settled();
    expect(store.snapshot().data).toHaveLength(600);
    expect(shown(store)[599]).toBe('solve-599');
  });

  it('are read once for everyone who shows them', async () => {
    add('a', 100);
    const timer = watch('main');
    const list = watch('main');
    await settled();
    expect(list).toBe(timer);
    add('b', 200);
    tell();
    await settled();
    expect(list.snapshot().data).toBe(timer.snapshot().data);
  });

  it('are kept off screen while nothing changes, and read again after a change', async () => {
    add('a', 100);
    const store = sessionSolvesOf(database, 'main');
    const leave = store.subscribe(() => {});
    await settled();
    leave();
    const kept = store.snapshot();
    expect(sessionSolvesOf(database, 'main').snapshot()).toBe(kept);

    add('b', 200);
    tell();
    const again = watch('main');
    expect(again.snapshot().updatedAt).toBeUndefined();
    await settled();
    expect(shown(again)).toEqual(['a', 'b']);
  });

  it('tell whoever shows them when they change', async () => {
    add('a', 100);
    // Said before anyone listened.
    tell();
    const store = sessionSolvesOf(database, 'main');
    let told = 0;
    unsubscribe.push(store.subscribe(() => (told += 1)));
    await settled();
    expect(told).toBe(1);
    // A solve of another session changes nothing here.
    add('x', 150, 'other');
    tell();
    await settled();
    expect(told).toBe(1);
    add('b', 200);
    tell();
    await settled();
    expect(told).toBe(2);
  });
});
