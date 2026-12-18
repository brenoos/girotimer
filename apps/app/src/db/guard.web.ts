import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { randomUUID } from 'expo-crypto';
import {
  addDatabaseChangeListener,
  backupDatabaseAsync,
  deserializeDatabaseAsync,
} from 'expo-sqlite';

import type { BackupData } from '@/core/backup';
import { createGuard, isDatabase, type Guard, type Rescue } from '@/core/rescue/guard';
import { useFocusMode } from '@/state/focus';
import { usePreferences } from '@/state/preferences';

import type { Database } from './client';
import migrations from './migrations/migrations';
import { createSqliteRepository, type SolveRepository } from './repository';
import * as schema from './schema';
import type { Solve } from './schema';

/** How long after the last change the copy in memory is made again. */
const SETTLE_MS = 800;
/** A big database is copied less often: this many times what the copy took. */
const REST = 20;
/** After the timer stops, the solve takes a moment to be saved. */
const CALM_MS = 1_000;
/** How often to look, with the page in front. */
const LOOK_MS = 10_000;
/** A copy that can't be restored stays aside, but stops keeping the app from opening. */
const MAX_ATTEMPTS = 3;
/** Where expo-sqlite keeps its files. A file this small holds nothing. */
const DIRECTORY = 'expo-sqlite';
const EMPTY_FILE_BYTES = 4096;

/** The database is quiet once nothing changed in it for this long. */
const QUIET_MS = 2_000;

const STORE = 'rescue';
const KEY = 'latest';

/** The place for what is put aside, made again one version up if it lost its store. */
async function openAside(version?: number): Promise<IDBDatabase> {
  const opened = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('giro-rescue', version);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Blocked'));
  });
  if (opened.objectStoreNames.contains(STORE) || version !== undefined) return opened;
  // Cleared by the browser halfway, it was left without its store.
  const next = opened.version + 1;
  opened.close();
  return openAside(next);
}

/** One operation on the place for what was put aside: outside SQLite, on purpose. */
async function aside<Result>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<Result>,
): Promise<Result> {
  const opened = await openAside();
  try {
    return await new Promise<Result>((resolve, reject) => {
      const transaction = opened.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    opened.close();
  }
}

const readRescue = () => aside<Rescue<Solve> | undefined>('readonly', (store) => store.get(KEY));
const putAside = async (rescue: Rescue<Solve>) => {
  await aside('readwrite', (store) => store.put(rescue, KEY));
};
const forget = async () => {
  await aside('readwrite', (store) => store.delete(KEY));
};

/** What is being put back since the page opened. */
let restoring: { solves: Solve[]; merge: BackupData | null } | null = null;

/** Puts back the database put aside, if the browser deleted it. Before the migrations. */
export async function restoreDatabase(database: Database): Promise<void> {
  const rescue = await readRescue().catch((error: unknown) => {
    console.warn('Looking for times put aside failed:', error);
    return undefined;
  });
  if (!rescue || rescue.attempts >= MAX_ATTEMPTS) return;
  await putAside({ ...rescue, attempts: rescue.attempts + 1 });

  let merge: BackupData | null = null;
  if (isDatabase(rescue.copy)) {
    const { $client } = database;
    const source = await deserializeDatabaseAsync(rescue.copy);
    try {
      const tables = await $client.getFirstAsync<{ total: number }>(
        "SELECT count(*) AS total FROM sqlite_master WHERE type = 'table'",
      );
      if (tables?.total === 0) {
        await backupDatabaseAsync({
          sourceDatabase: source,
          sourceDatabaseName: 'main',
          destDatabase: $client,
          destDatabaseName: 'main',
        });
      } else {
        // Something is here already (opened in another tab meanwhile): never
        // over it. What is missing is added.
        const copy = drizzle(source, { schema });
        await migrate(copy, migrations);
        merge = await createSqliteRepository(copy).exportAll();
      }
    } finally {
      await source.closeAsync();
    }
  }
  restoring = { solves: rescue.solves, merge };
}

/** Puts back what was recorded after the copy. After the migrations. */
export async function restoreSolves(repository: SolveRepository): Promise<void> {
  if (!restoring) return;
  const { solves, merge } = restoring;
  if (merge) await repository.importData(merge);
  for (const solve of solves) {
    // Without a copy its session is gone: it goes to whichever there is.
    const session =
      (await repository.getSession(solve.sessionId)) ?? (await repository.ensureSession('Main'));
    await repository.restoreSolve({ ...solve, sessionId: session.id });
  }
  restoring = null;
  await forget();
  console.warn('The browser had deleted the database: it was restored.');
}

async function hasFiles(): Promise<boolean> {
  try {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle(DIRECTORY);
    for await (const handle of directory.values()) {
      if (handle.kind !== 'file') continue;
      if ((await (handle as FileSystemFileHandle).getFile()).size > EMPTY_FILE_BYTES) return true;
    }
    return false;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return false;
    throw error;
  }
}

let guard: Guard<Solve> | null = null;

let isSettled = () => false;

/**
 * Nothing would be lost by reloading the page now: the database is open, no
 * solve is under way or being saved, no call to the repository is unfinished
 * and nothing changed in a moment. Before the database is open, never.
 */
export function settled(): boolean {
  return isSettled();
}

/** Counts the calls to the repository that haven't finished. */
function counted(repository: SolveRepository, count: (change: 1 | -1) => void): SolveRepository {
  const entries = Object.entries(repository).map(([name, value]) => {
    if (typeof value !== 'function') return [name, value];
    const method = value as (...parameters: unknown[]) => unknown;
    return [
      name,
      (...parameters: unknown[]) => {
        count(1);
        let result: unknown;
        try {
          result = method(...parameters);
        } catch (error) {
          count(-1);
          throw error;
        }
        if (result instanceof Promise) return result.finally(() => count(-1));
        count(-1);
        return result;
      },
    ];
  });
  return Object.fromEntries(entries) as SolveRepository;
}

/** Something couldn't be read: is the database still there? */
export function suspectLoss(): void {
  void guard?.check();
}

/** The repository, watched for the database disappearing. */
export function protect(database: Database, repository: SolveRepository): SolveRepository {
  const { $client } = database;
  const inFront = () => document.visibilityState === 'visible';
  let calmAt = 0;
  const busy = () => useFocusMode.getState().active || performance.now() < calmAt;

  const current = createGuard<Solve>({
    read: () => $client.getFirstAsync('SELECT id FROM sessions LIMIT 1'),
    hasFiles,
    copy: () => $client.serializeAsync(),
    putAside,
    startOver: () => {
      // The browser may have deleted the preferences too: this writes them again.
      const { theme, setTheme } = usePreferences.getState();
      setTheme(theme);
      window.location.reload();
    },
    busy,
    warn: (message, error) => console.warn(message, error),
  });
  guard = current;

  let timer: ReturnType<typeof setTimeout> | null = null;
  let rest = 0;
  const rememberSoon = () => {
    if (timer) return;
    timer = setTimeout(
      async () => {
        const startedAt = performance.now();
        await current.remember();
        timer = null;
        rest = (performance.now() - startedAt) * REST;
      },
      Math.max(SETTLE_MS, rest),
    );
  };
  let changedAt = performance.now();
  rememberSoon();
  addDatabaseChangeListener(() => {
    changedAt = performance.now();
    rememberSoon();
  });

  let unfinished = 0;
  // Gone, the copy in memory is all there is until the rescue starts over.
  isSettled = () =>
    !current.lost() &&
    !busy() &&
    unfinished === 0 &&
    timer === null &&
    performance.now() - changedAt > QUIET_MS;

  const look = () => {
    if (inFront()) void current.check();
  };
  setInterval(look, LOOK_MS);
  document.addEventListener('visibilitychange', look);
  useFocusMode.subscribe(({ active }, previous) => {
    // A change made during the solve wasn't copied, and a rescue may be waiting.
    if (!previous.active || active) return;
    calmAt = performance.now() + CALM_MS;
    setTimeout(() => {
      rememberSoon();
      look();
    }, CALM_MS);
  });

  const watched: SolveRepository = {
    ...repository,

    addSolve: async (input) => {
      try {
        const solve = await repository.addSolve(input);
        current.saved(solve);
        return solve;
      } catch (error) {
        const now = Date.now();
        const solve: Solve = {
          id: randomUUID(),
          penalty: 'none',
          comment: null,
          createdAt: now,
          updatedAt: now,
          ...input,
          inspectionMs: input.inspectionMs ?? null,
          movesJson: input.movesJson ?? null,
        };
        // Before looking: the rescue may start over right away.
        current.unsaved(solve);
        if (await current.check()) return solve;
        current.removed(solve.id);
        throw error;
      }
    },

    deleteSolve: (id) => {
      current.removed(id);
      return repository.deleteSolve(id);
    },

    addDrill: async (input) => {
      try {
        return await repository.addDrill(input);
      } catch (error) {
        // Only solves are put aside one by one; a drill not saved is lost, and
        // whoever recorded it is told. But the database may be gone.
        await current.check();
        throw error;
      }
    },

    deleteSolves: (ids) => {
      for (const id of ids) current.removed(id);
      return repository.deleteSolves(ids);
    },
  };

  return counted(watched, (change) => {
    unfinished += change;
  });
}
