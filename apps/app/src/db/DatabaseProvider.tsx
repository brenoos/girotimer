import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { usePreferences } from '@/state/preferences';

import { openDatabase, type Database } from './client';
import { protect, restoreDatabase, restoreSolves } from './guard';
import { useLiveQuery } from './liveQuery';
import migrations from './migrations/migrations';
import { createSqliteRepository, type SolveRepository } from './repository';
import { sessions, type Session } from './schema';
import { claimTab, useTab } from './tab';

type Ready = { database: Database; repository: SolveRepository };

const DatabaseContext = createContext<Ready | null>(null);
const ActiveSessionContext = createContext<Session | null>(null);

function useReady(): Ready {
  const ready = useContext(DatabaseContext);
  if (!ready) throw new Error('Database is not ready yet');
  return ready;
}

/** Drizzle instance, for live queries in screens. */
export function useDatabase(): Database {
  return useReady().database;
}

export function useRepository(): SolveRepository {
  return useReady().repository;
}

/** The session new solves go to. Only available once the database is ready. */
export function useActiveSession(): Session {
  const session = useContext(ActiveSessionContext);
  if (!session) throw new Error('useActiveSession needs a ready DatabaseProvider');
  return session;
}

export type DatabaseState =
  | { status: 'loading' }
  /** Web: another tab has the database; this one waits for it. */
  | { status: 'elsewhere' }
  | { status: 'error'; error: Error }
  | { status: 'ready'; session: Session };

/** Opens the database and runs migrations once per app launch. */
let preparing: Promise<Ready> | null = null;
function prepare(): Promise<Ready> {
  preparing ??= (async () => {
    await claimTab();
    const database = await openDatabase();
    await restoreDatabase(database);
    await migrate(database, migrations);
    const repository = createSqliteRepository(database);
    await restoreSolves(repository);
    return { database, repository: protect(database, repository) };
  })();
  return preparing;
}

type Children = (state: DatabaseState) => ReactNode;

/**
 * Opens the database, runs migrations and keeps the active session live
 * (renaming it or changing its color shows up right away). `children`
 * receives the state so the root can wait for it and the theme can take the
 * session's sticker color.
 */
export function DatabaseProvider({
  defaultSessionName,
  children,
}: {
  defaultSessionName: string;
  children: Children;
}) {
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const elsewhere = useTab((store) => store.elsewhere);

  useEffect(() => {
    let cancelled = false;
    prepare().then(
      (prepared) => !cancelled && setReady(prepared),
      (failure: unknown) =>
        !cancelled && setError(failure instanceof Error ? failure : new Error(String(failure))),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <>{children({ status: 'error', error })}</>;
  if (!ready) return <>{children({ status: elsewhere ? 'elsewhere' : 'loading' })}</>;

  return (
    <DatabaseContext.Provider value={ready}>
      <ActiveSession ready={ready} defaultSessionName={defaultSessionName}>
        {children}
      </ActiveSession>
    </DatabaseContext.Provider>
  );
}

function ActiveSession({
  ready,
  defaultSessionName,
  children,
}: {
  ready: Ready;
  defaultSessionName: string;
  children: Children;
}) {
  const activeSessionId = usePreferences((store) => store.activeSessionId);
  const setActiveSessionId = usePreferences((store) => store.setActiveSessionId);
  const { data, updatedAt } = useLiveQuery(
    ready.database
      .select()
      .from(sessions)
      .where(eq(sessions.id, activeSessionId ?? ''))
      .limit(1),
    [activeSessionId],
  );
  const [error, setError] = useState<Error | null>(null);

  const found = data[0]?.id === activeSessionId && !data[0]?.archived ? data[0] : undefined;

  // While switching, keep showing the previous session instead of blanking
  // the app. (State adjusted during render: React's pattern for values
  // derived from earlier renders.)
  const [last, setLast] = useState<Session | null>(null);
  if (found && found !== last) setLast(found);
  const session = found ?? last;

  // Right after a switch the query still holds the previous result; only a
  // result that arrived for the current id can say the session is missing.
  const [resultFor, setResultFor] = useState<{ updatedAt?: Date; id: string | null }>({
    id: null,
  });
  if (updatedAt !== resultFor.updatedAt) setResultFor({ updatedAt, id: activeSessionId });
  const missing = updatedAt !== undefined && resultFor.id === activeSessionId && !found;

  // No usable active session (first launch, deleted or archived): pick one.
  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    ready.repository.ensureSession(defaultSessionName).then(
      (session) => !cancelled && setActiveSessionId(session.id),
      (failure: unknown) =>
        !cancelled && setError(failure instanceof Error ? failure : new Error(String(failure))),
    );
    return () => {
      cancelled = true;
    };
  }, [missing, ready, defaultSessionName, setActiveSessionId]);

  const state: DatabaseState = error
    ? { status: 'error', error }
    : session
      ? { status: 'ready', session }
      : { status: 'loading' };

  return (
    <ActiveSessionContext.Provider value={session}>{children(state)}</ActiveSessionContext.Provider>
  );
}
