import { useState, useSyncExternalStore } from 'react';

import { useDatabase } from './DatabaseProvider';
import { useHoldFirstPaint } from './firstLoad';
import { sessionSolvesOf, type SessionSolvesResult } from './sessionSolves';

/**
 * Every solve of a session (without the cube's turns), oldest first, live,
 * shared by everyone who shows them and kept in step by the rows that change
 * (see sessionSolves.ts). Like a live query from `firstLoad` it holds the
 * first paint until read, and while another session is read it keeps the
 * rows of the one before.
 */
export function useSessionSolves(sessionId: string): SessionSolvesResult {
  const store = sessionSolvesOf(useDatabase(), sessionId);
  const current = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const loaded = current.updatedAt !== undefined || current.error !== undefined;
  const [last, setLast] = useState(current);
  if (loaded && current !== last) setLast(current);
  const shown = loaded ? current : last;
  useHoldFirstPaint(shown.updatedAt === undefined && shown.error === undefined);
  return shown;
}
