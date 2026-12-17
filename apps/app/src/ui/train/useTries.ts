import { and, asc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { readMovesJson } from '@/core/cube/moves';
import { prepareCross } from '@/core/cube/solver/cross';
import { triesOf, type Try } from '@/core/drills/records';
import type { DrillKind } from '@/core/drills/types';
import type { Database } from '@/db/client';
import { useActiveSession, useDatabase } from '@/db/DatabaseProvider';
import { useLiveQuery } from '@/db/firstLoad';
import { readRows } from '@/db/readRows';
import { drills, solves, type Session } from '@/db/schema';

/** How long to work before giving the screen its turn. */
const SLICE_MS = 4;
/** Solves read from the database at once: on a phone that can't be interrupted. */
const CHUNK = 24;
/** The first ones shown, while the rest is still being read. */
const FIRST_COUNT = 120;
/** Solves of other sessions kept in memory before starting over. */
const MOST_KEPT = 50_000;

type Row = { id: string; updatedAt: number };
type Kept = { updatedAt: number; tries: readonly Try[] };

/** Each solve's turns are parsed once, until it changes. */
const kept = new Map<string, Kept>();

const isKept = ({ id, updatedAt }: Row) => kept.get(id)?.updatedAt === updatedAt;
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Of the session, the solves made with a cube that count. A DNF says nothing. */
export const followedSolves = ({ id, puzzle }: Session) =>
  puzzle === '333'
    ? and(eq(solves.sessionId, id), isNotNull(solves.movesJson), ne(solves.penalty, 'dnf'))
    : sql`0`;

/** Reads the solves that aren't in memory, newest first, in small slices. */
async function readMissing(
  database: Database,
  rows: readonly Row[],
  onFirst: () => void,
  isActive: () => boolean,
) {
  if (kept.size > MOST_KEPT + rows.length) kept.clear();
  const missing = rows.filter((row) => !isKept(row)).reverse();
  if (missing.length === 0) return;
  while (!prepareCross(SLICE_MS)) await breathe();
  let startedAt = performance.now();
  const pause = async () => {
    if (performance.now() - startedAt < SLICE_MS) return;
    await breathe();
    startedAt = performance.now();
  };
  for (let start = 0; start < missing.length; start += CHUNK) {
    const ids = missing.slice(start, start + CHUNK).map(({ id }) => id);
    const read = await readRows(
      database
        .select({
          id: solves.id,
          updatedAt: solves.updatedAt,
          createdAt: solves.createdAt,
          scramble: solves.scramble,
          movesJson: solves.movesJson,
        })
        .from(solves)
        .where(inArray(solves.id, ids)),
    );
    if (!isActive()) return;
    for (const { id, updatedAt, createdAt, scramble, movesJson } of read) {
      const moves = readMovesJson(movesJson, scramble);
      kept.set(id, { updatedAt, tries: moves ? triesOf(moves, scramble, createdAt) : [] });
      await pause();
    }
    if (start < FIRST_COUNT && start + CHUNK >= FIRST_COUNT) onFirst();
    await pause();
  }
}

const collect = (rows: readonly Row[]): Try[] =>
  rows.flatMap(({ id }) => kept.get(id)?.tries ?? []);

export type Tries = {
  /** Newer and older, from solves and from training. Not all while not `complete`. */
  tries: readonly Try[];
  /** Whether there is something to show. */
  known: boolean;
  complete: boolean;
  /** The session's solves that met a case, the newest first. */
  solvesWith: (name: string) => string[];
};

/**
 * Every time known of some kinds of training: the active session's solves with a
 * smart cube, and what was trained, with any cube.
 */
export function useTries(kinds: readonly DrillKind[]): Tries {
  const database = useDatabase();
  const session = useActiveSession();
  const key = kinds.join();
  const trained = useLiveQuery(
    database
      .select({
        kind: drills.kind,
        case: drills.case,
        timeMs: drills.timeMs,
        recognitionMs: drills.recognitionMs,
        turns: drills.turns,
        shortest: drills.shortest,
        createdAt: drills.createdAt,
      })
      // Every kind: one query, already known whichever tab comes next.
      .from(drills),
  );
  const {
    data: rows,
    updatedAt,
    error,
  } = useLiveQuery(
    database
      .select({ id: solves.id, updatedAt: solves.updatedAt })
      .from(solves)
      .where(followedSolves(session))
      .orderBy(asc(solves.createdAt)),
    [session.id, session.puzzle],
  );

  // Right after a switch the rows are still the ones of before.
  const [sessionOf, setSessionOf] = useState<{ updatedAt?: Date; id?: string }>({});
  if (updatedAt !== sessionOf.updatedAt) setSessionOf({ updatedAt, id: session.id });
  const current = updatedAt !== undefined && sessionOf.id === session.id;
  const [read, setRead] = useState<{ rows: readonly Row[]; tries: Try[]; complete: boolean }>();
  // Every solve already read once (another tab, a screen before): at once, not a turn later.
  const ready = useMemo(
    () => (current && rows.every(isKept) ? { rows, tries: collect(rows), complete: true } : null),
    [current, rows],
  );
  const reading = read?.rows === rows ? read : (ready ?? read);

  useEffect(() => {
    if (!current) return;
    let active = true;
    const show = (complete: boolean) => active && setRead({ rows, tries: collect(rows), complete });
    readMissing(
      database,
      rows,
      () => show(false),
      () => active,
    )
      .catch((error: unknown) => console.warn('Reading the turns failed:', error))
      .finally(() => show(true));
    return () => {
      active = false;
    };
  }, [database, rows, current]);

  const drilled = useMemo(
    () => trained.data.filter(({ kind }) => key.split(',').includes(kind)),
    [trained.data, key],
  );
  const tries = useMemo(
    () => [
      ...(reading?.tries.filter(({ kind }) => key.split(',').includes(kind)) ?? []),
      ...drilled,
    ],
    [reading, drilled, key],
  );
  // Under another screen it stays as it is: each try of a training would do all this again.
  const front = useIsFocused();
  const [shown, setShown] = useState(tries);
  if (front && shown !== tries) setShown(tries);
  const drillsKnown = trained.updatedAt !== undefined || trained.error !== undefined;
  // What couldn't be read isn't waited for: the rest goes on without it.
  const failed = error !== undefined && updatedAt === undefined;
  const known = drillsKnown && (reading !== undefined || failed);
  return {
    tries: front ? tries : shown,
    known,
    complete: known && (failed || (reading?.complete === true && reading.rows === rows)),
    solvesWith: (name) =>
      [...rows]
        .reverse()
        .filter(({ id }) => kept.get(id)?.tries.some((one) => one.case === name))
        .map(({ id }) => id),
  };
}
