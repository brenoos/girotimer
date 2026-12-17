import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { useEffect, useState } from 'react';

import { readStagedSolve, solvesNeeded, type StagedSolve } from '@/core/stats/stages';
import type { Database } from '@/db/client';
import { useDatabase } from '@/db/DatabaseProvider';
import { useHoldFirstPaint, useLiveQuery } from '@/db/firstLoad';
import { readRows } from '@/db/readRows';
import { solves, type Session } from '@/db/schema';

/** How long to work before giving the screen its turn. */
const SLICE_MS = 4;
/** Solves read from the database at once: on a phone that can't be interrupted. */
const CHUNK = 24;
/** Enough for what is shown first: the last 50, and the mean at their start. */
const FIRST_COUNT = solvesNeeded(50);
/** Solves of other sessions kept in memory before starting over. */
const MOST_KEPT = 50_000;

type Row = { id: string; updatedAt: number };
type Kept = { updatedAt: number; solve: StagedSolve | null };

/** Each solve's turns are parsed once, until it changes. */
const kept = new Map<string, Kept>();

export type StagedSolves = {
  /** Whether the session has any is known. Until then there are none here. */
  known: boolean;
  /** Oldest first. While not `complete`, only the last ones. */
  solves: readonly StagedSolve[];
  complete: boolean;
};

const NOTHING_YET: StagedSolves = { known: false, solves: [], complete: false };
const NONE: StagedSolves = { known: true, solves: [], complete: true };

/** What each session had when last seen, to show it at once when it's back. */
const latest = new Map<string, StagedSolves>();

const isKept = ({ id, updatedAt }: Row) => kept.get(id)?.updatedAt === updatedAt;

/** The screen's turn, after working for a while. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The solves of these rows that have stages, as far as they were read. */
function collect(rows: readonly Row[]): StagedSolve[] {
  const found: StagedSolve[] = [];
  for (const { id } of rows) {
    const solve = kept.get(id)?.solve;
    if (solve) found.push(solve);
  }
  return found;
}

/**
 * Reads the turns that aren't in memory yet, newest first, in small slices.
 * `onProgress` gets how many of the rows, from the newest, are now there; it
 * returns false to stop.
 */
async function readMissing(
  database: Database,
  rows: readonly Row[],
  onProgress: (count: number, found: number) => boolean,
) {
  let startedAt = performance.now();
  const pause = async () => {
    if (performance.now() - startedAt < SLICE_MS) return;
    await breathe();
    startedAt = performance.now();
  };

  let found = 0;
  let end = rows.length;
  while (end > 0) {
    // From the newest back: the ones in memory, and up to a chunk of the others.
    const missing: string[] = [];
    let start = end;
    while (start > 0 && missing.length < CHUNK) {
      start--;
      if (!isKept(rows[start]!)) missing.push(rows[start]!.id);
    }
    if (missing.length > 0) {
      const read = await readRows(
        database
          .select({
            id: solves.id,
            updatedAt: solves.updatedAt,
            penalty: solves.penalty,
            scramble: solves.scramble,
            movesJson: solves.movesJson,
          })
          .from(solves)
          .where(inArray(solves.id, missing)),
      );
      for (const { id, updatedAt, ...solve } of read) {
        kept.set(id, { updatedAt, solve: readStagedSolve(solve) });
        await pause();
      }
    }
    for (let index = start; index < end; index++) {
      if (kept.get(rows[index]!.id)?.solve) found++;
    }
    end = start;
    if (!onProgress(rows.length - end, found)) return;
    await pause();
  }
}

/**
 * The session's solves that have stages. The list of solves made with a cube
 * is live and has no turns in it; the turns are read apart, only those not in
 * memory, a few at a time. What is shown changes when the last ones are there
 * and when all are: a solve added, changed or deleted updates it all at once.
 */
export function useStagedSolves({ id, puzzle }: Session): StagedSolves {
  const database = useDatabase();
  // Only a 3x3 has these stages.
  const possible = puzzle === '333';
  const { data, updatedAt, error } = useLiveQuery(
    database
      .select({ id: solves.id, updatedAt: solves.updatedAt })
      .from(solves)
      .where(possible ? and(eq(solves.sessionId, id), isNotNull(solves.movesJson)) : sql`0`)
      .orderBy(asc(solves.createdAt)),
    [id, possible],
  );
  // Right after a switch the rows are still the other session's, until a new
  // result comes.
  const [result, setResult] = useState<{ updatedAt?: Date; sessionId?: string }>({});
  if (updatedAt !== result.updatedAt) setResult({ updatedAt, sessionId: id });
  const current = result.sessionId === id && updatedAt !== undefined;
  const [state, setState] = useState<{ sessionId: string; value: StagedSolves }>(() => ({
    sessionId: id,
    value: latest.get(id) ?? NOTHING_YET,
  }));

  useEffect(() => {
    if (!current) return;
    let active = true;
    const show = (value: StagedSolves) => {
      latest.set(id, value);
      setState({ sessionId: id, value });
    };
    const before = latest.get(id);
    const read = async () => {
      if (kept.size > MOST_KEPT + data.length) kept.clear();
      let shown = 0;
      try {
        await readMissing(database, data, (count, found) => {
          if (!active) return false;
          // With all of them on screen, the next ones come when they are all there.
          const worth = shown === 0 ? found > 0 : shown < FIRST_COUNT && found >= FIRST_COUNT;
          if (!before?.complete && count < data.length && worth) {
            shown = found;
            show({
              known: true,
              solves: collect(data.slice(data.length - count)),
              complete: false,
            });
          }
          return true;
        });
      } catch (failure) {
        console.warn('Reading the turns failed:', failure);
        // What was read stays; with nothing, the screen is the one without stages.
        if (active && !latest.get(id)?.known) show(NONE);
        return;
      }
      if (active) show({ known: true, solves: collect(data), complete: true });
    };
    void read();
    return () => {
      active = false;
    };
  }, [database, data, current, id]);

  const value = state.sessionId === id ? state.value : (latest.get(id) ?? NOTHING_YET);
  const failed = error !== undefined && !value.known;
  useHoldFirstPaint(possible && !value.known && !failed);
  return possible && !failed ? value : NONE;
}
