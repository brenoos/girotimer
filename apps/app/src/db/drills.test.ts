import { drizzle } from 'drizzle-orm/expo-sqlite/driver';
import type { SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseImport, toBackupJson } from '../core/backup';
import { addDrills, createDatabaseBeforeDrills } from '../core/sync/testDevice';

import type { Database } from './client';
import { protect } from './guard.web';
import { createSqliteRepository, type SolveRepository } from './repository';

// The repository and its guard are the app's own: only what needs a device,
// or the alias Vitest doesn't know, is replaced.
const guard = vi.hoisted(() => ({
  check: vi.fn(async () => true),
  remember: vi.fn(async () => {}),
  saved: vi.fn(),
  unsaved: vi.fn(),
  removed: vi.fn(),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock('expo-sqlite', () => ({ addDatabaseChangeListener: () => ({ remove: () => {} }) }));
vi.mock('drizzle-orm/expo-sqlite', () => ({ drizzle: () => null }));
vi.mock('drizzle-orm/expo-sqlite/migrator', () => ({ migrate: () => null }));
vi.mock('./migrations/migrations', () => ({ default: {} }));
vi.mock('@/core/backup', () => import('../core/backup'));
vi.mock('@/core/rescue/guard', () => ({ createGuard: () => guard, isDatabase: () => false }));
vi.mock('@/ui/tokens', () => ({ stickerColors: ['blue'] }));
vi.mock('@/state/focus', () => ({
  useFocusMode: { getState: () => ({ active: false }), subscribe: () => {} },
}));
vi.mock('@/state/preferences', () => ({ usePreferences: {} }));

/** As expo-sqlite, as far as Drizzle uses it. */
function open() {
  const sqlite = addDrills(createDatabaseBeforeDrills());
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
let repository: SolveRepository;
beforeEach(() => {
  ({ sqlite, database } = open());
  repository = createSqliteRepository(database);
});

const pll = { kind: 'pll', case: 'PLL Aa', scramble: "R U R'", timeMs: 1_830 } as const;
const cross = { kind: 'cross', case: null, scramble: 'F2', timeMs: 2_500 } as const;
const noted = () =>
  sqlite
    .prepare('SELECT kind, row_id AS id, deleted FROM sync_outbox')
    .all()
    .map((row) => ({ ...row }));

describe('a drill', () => {
  it('is saved with everything a smart cube says', async () => {
    const before = Date.now();
    const drill = await repository.addDrill({ ...pll, recognitionMs: 420, turns: 9 });
    expect(drill).toEqual({
      ...pll,
      recognitionMs: 420,
      turns: 9,
      shortest: null,
      id: drill.id,
      createdAt: drill.createdAt,
      updatedAt: drill.createdAt,
    });
    expect(drill.id).toHaveLength(36);
    expect(drill.createdAt).toBeGreaterThanOrEqual(before);
    expect((await repository.exportAll()).drills).toEqual([drill]);
    expect(noted()).toEqual([{ kind: 'drill', id: drill.id, deleted: 0 }]);
  });

  it('is saved with the time only, made by hand', async () => {
    expect(await repository.addDrill(cross)).toMatchObject({
      ...cross,
      recognitionMs: null,
      turns: null,
      shortest: null,
    });
    expect(await repository.addDrill({ ...cross, shortest: 6 })).toMatchObject({ shortest: 6 });
  });

  it.each([
    { ...pll, case: null },
    { ...pll, timeMs: -1 },
    { ...pll, timeMs: NaN },
    { ...pll, scramble: 'x'.repeat(5_000) },
  ])('is refused when other devices would refuse it', async (input) => {
    await expect(repository.addDrill(input)).rejects.toThrow('Not a drill');
    expect((await repository.exportAll()).drills).toEqual([]);
  });

  it('is kept out of sessions and their solves', async () => {
    const session = await repository.createSession({ name: 'Main' });
    await repository.addDrill(pll);
    expect(await repository.countSolves(session.id)).toBe(0);
    await repository.deleteSession(session.id);
    expect((await repository.exportAll()).drills).toHaveLength(1);
  });

  it('can be deleted and put back, once', async () => {
    const drill = await repository.addDrill(pll);
    const other = await repository.addDrill(cross);
    expect(await repository.deleteDrill(drill.id)).toEqual(drill);
    expect((await repository.exportAll()).drills).toEqual([other]);
    expect(noted()).toContainEqual({ kind: 'drill', id: drill.id, deleted: 1 });
    expect(await repository.deleteDrill(drill.id)).toBeUndefined();
    await repository.restoreDrill(drill);
    await repository.restoreDrill({ ...drill, timeMs: 1 });
    expect((await repository.exportAll()).drills).toContainEqual(drill);
    expect((await repository.exportAll()).drills).toHaveLength(2);
    expect(noted()).toContainEqual({ kind: 'drill', id: drill.id, deleted: 0 });
  });
});

describe('a backup', () => {
  const many = Array.from({ length: 450 }, (_, index) => ({
    ...pll,
    id: `drill-${index}`,
    recognitionMs: null,
    turns: null,
    shortest: null,
    createdAt: index,
    updatedAt: index,
  }));

  it('brings every drill back, once', async () => {
    const backup = { sessions: [], solves: [], drills: many };
    const added = { sessions: 0, solves: 0, drills: 450 };
    expect(await repository.importData(backup)).toEqual(added);
    expect(await repository.exportAll()).toEqual(backup);
    expect(await repository.importData(backup)).toEqual({ ...added, drills: 0 });
  });

  it('goes through a file', async () => {
    const session = await repository.createSession({ name: 'Main' });
    await repository.addSolve({ sessionId: session.id, timeMs: 1, scramble: 'R', puzzle: '333' });
    await repository.addDrill({ ...pll, recognitionMs: 400, turns: 9 });
    const data = await repository.exportAll();
    const other = createSqliteRepository(open().database);
    const parsed = parseImport(toBackupJson(data, 0), 0);
    expect(await other.importData(parsed)).toEqual({ sessions: 1, solves: 1, drills: 1 });
    expect(await other.exportAll()).toEqual(data);
  });

  it('leaves what is here as it is', async () => {
    const drill = await repository.addDrill(pll);
    const drills = [{ ...drill, timeMs: 1 }, many[0]!];
    expect(await repository.importData({ sessions: [], solves: [], drills })).toMatchObject({
      drills: 1,
    });
    expect((await repository.exportAll()).drills).toContainEqual(drill);
  });

  it('adds nothing when a drill in it fails', async () => {
    const session = await repository.createSession({ name: 'Main' });
    await repository.addSolve({ sessionId: session.id, timeMs: 1, scramble: 'R', puzzle: '333' });
    const data = await repository.exportAll();
    const other = createSqliteRepository(open().database);
    const broken = [...many, { ...many[0]!, id: 'broken', scramble: null as unknown as string }];
    await expect(other.importData({ ...data, drills: broken })).rejects.toThrow();
    expect(await other.exportAll()).toEqual({ sessions: [], solves: [], drills: [] });
  });

  it('from before drills imports too', async () => {
    const file = JSON.stringify({ format: 'giro-backup', version: 1, sessions: [], solves: [] });
    expect(await repository.importData(parseImport(file, 0))).toMatchObject({ drills: 0 });
  });
});

describe('the repository that is guarded, on web', () => {
  let guarded: SolveRepository;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {} });
    vi.clearAllMocks();
    guarded = protect(database, repository);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('has everything the repository has', () => {
    expect(Object.keys(guarded).sort()).toEqual(Object.keys(repository).sort());
  });

  it('saves, deletes and puts back drills', async () => {
    const drill = await guarded.addDrill(pll);
    expect((await guarded.exportAll()).drills).toEqual([drill]);
    expect(await guarded.deleteDrill(drill.id)).toEqual(drill);
    await guarded.restoreDrill(drill);
    expect((await repository.exportAll()).drills).toEqual([drill]);
    expect(guard.check).not.toHaveBeenCalled();
    expect(guard.saved).not.toHaveBeenCalled();
  });

  it('looks at whether the database is gone when a drill is not saved, and says so', async () => {
    sqlite.exec('DROP TABLE drills');
    await expect(guarded.addDrill(pll)).rejects.toThrow();
    expect(guard.check).toHaveBeenCalledTimes(1);
    // Never among the solves that are put aside.
    expect(guard.saved).not.toHaveBeenCalled();
    expect(guard.unsaved).not.toHaveBeenCalled();
  });
});
