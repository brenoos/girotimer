import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import { randomUUID } from 'expo-crypto';

import { readDrill, type BackupData } from '@/core/backup';
import type { Drill } from '@/core/drills/types';
import type { Penalty } from '@/core/format/time';
import { stickerColors, type StickerColor } from '@/ui/tokens';

import type { Database } from './client';
import { readRows } from './readRows';
import { drills, sessions, solves, type Session, type Solve } from './schema';

export type NewSessionInput = { name: string; puzzle?: string; color?: StickerColor };
export type SessionPatch = Partial<
  Pick<Session, 'name' | 'puzzle' | 'color' | 'pinned' | 'archived'>
>;
/** Solve id → the session it was in. */
export type SolvePlaces = Record<string, string>;

export type NewSolveInput = {
  sessionId: string;
  timeMs: number;
  scramble: string;
  puzzle: string;
  penalty?: Penalty;
  inspectionMs?: number;
  /** The turns, when it was made with a smart cube (`toMovesJson`). */
  movesJson?: string | null;
};

/** What only a smart cube or the cross gives can be left out. */
export type NewDrillInput = Pick<Drill, 'kind' | 'case' | 'scramble' | 'timeMs'> &
  Partial<Pick<Drill, 'recognitionMs' | 'turns' | 'shortest'>>;

/**
 * Storage boundary for sessions, solves and drills. Screens read through live
 * queries and write through this interface, so the SQLite implementation
 * can be swapped (e.g. IndexedDB on web) without touching UI code.
 */
export interface SolveRepository {
  listSessions(): Promise<Session[]>;
  getSession(id: string): Promise<Session | undefined>;
  createSession(input: NewSessionInput): Promise<Session>;
  updateSession(id: string, patch: SessionPatch): Promise<void>;
  /** Saves the order of the given sessions (pinned or not) as shown in the list. */
  reorderSessions(orderedIds: string[]): Promise<void>;
  archiveSession(id: string): Promise<void>;
  /** Deletes the session and all its solves. */
  deleteSession(id: string): Promise<void>;
  /** Returns the first session, creating one when there is none. */
  ensureSession(defaultName: string): Promise<Session>;
  /** Another active session than `id`, if any (to switch to after deleting). */
  otherSession(id: string): Promise<Session | undefined>;

  listSolves(sessionId: string): Promise<Solve[]>;
  countSolves(sessionId: string): Promise<number>;
  addSolve(input: NewSolveInput): Promise<Solve>;
  setPenalty(solveId: string, penalty: Penalty): Promise<void>;
  setComment(solveId: string, comment: string | null): Promise<void>;
  /** Deletes a solve and returns it, so the deletion can be undone. */
  deleteSolve(solveId: string): Promise<Solve | undefined>;
  /** Puts back a solve returned by `deleteSolve`. */
  restoreSolve(solve: Solve): Promise<void>;
  /** Deletes several solves and returns them, so the deletion can be undone. */
  deleteSolves(solveIds: readonly string[]): Promise<Solve[]>;
  /** Puts back solves returned by `deleteSolves`. */
  restoreSolves(rows: readonly Solve[]): Promise<void>;
  /**
   * Moves solves to another session. Returns where each one was, so the move
   * can be undone with `returnSolves`.
   */
  moveSolves(solveIds: readonly string[], sessionId: string): Promise<SolvePlaces>;
  /** Puts moved solves back in the sessions `moveSolves` returned. */
  returnSolves(places: SolvePlaces): Promise<void>;

  /** Records a timed try of something being trained. It belongs to no session. */
  addDrill(input: NewDrillInput): Promise<Drill>;
  /** Deletes a drill and returns it, so the deletion can be undone. */
  deleteDrill(id: string): Promise<Drill | undefined>;
  /** Puts back a drill returned by `deleteDrill`. */
  restoreDrill(drill: Drill): Promise<void>;

  /** Every session (archived too), every solve and every drill, for a backup. */
  exportAll(): Promise<BackupData>;
  /**
   * Adds sessions, solves and drills that aren't here yet (matched by id);
   * existing rows are left as they are. Returns how many of each were added.
   */
  importData(data: BackupData): Promise<{ sessions: number; solves: number; drills: number }>;
}

/** Rows per INSERT, well under SQLite's bound-parameter limit. */
const CHUNK = 200;

function chunks<Row>(rows: readonly Row[]): Row[][] {
  const groups: Row[][] = [];
  for (let index = 0; index < rows.length; index += CHUNK) {
    groups.push(rows.slice(index, index + CHUNK));
  }
  return groups;
}

export function createSqliteRepository(database: Database): SolveRepository {
  const repository: SolveRepository = {
    listSessions: () =>
      database
        .select()
        .from(sessions)
        .where(eq(sessions.archived, false))
        .orderBy(desc(sessions.pinned), asc(sessions.sort), asc(sessions.createdAt)),

    getSession: async (id) => {
      const [row] = await database.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      return row;
    },

    createSession: async ({ name, puzzle = '333', color = 'blue' }) => {
      const [last] = await database
        .select({ sort: sessions.sort })
        .from(sessions)
        .orderBy(desc(sessions.sort))
        .limit(1);
      const [row] = await database
        .insert(sessions)
        .values({ id: randomUUID(), name, puzzle, color, sort: (last?.sort ?? -1) + 1 })
        .returning();
      return row!;
    },

    updateSession: async (id, patch) => {
      await database.update(sessions).set(patch).where(eq(sessions.id, id));
    },

    reorderSessions: async (orderedIds) => {
      // The expo-sqlite driver is synchronous, so the transaction body is too.
      database.transaction((transaction) => {
        for (const [sort, id] of orderedIds.entries()) {
          transaction.update(sessions).set({ sort }).where(eq(sessions.id, id)).run();
        }
      });
    },

    archiveSession: async (id) => {
      await database
        .update(sessions)
        .set({ archived: true, pinned: false })
        .where(eq(sessions.id, id));
    },

    deleteSession: async (id) => {
      // Solves go with it (ON DELETE CASCADE).
      await database.delete(sessions).where(eq(sessions.id, id));
    },

    ensureSession: async (defaultName) => {
      const [first] = await repository.listSessions();
      return first ?? repository.createSession({ name: defaultName });
    },

    otherSession: async (id) => {
      const [row] = await database
        .select()
        .from(sessions)
        .where(and(eq(sessions.archived, false), ne(sessions.id, id)))
        .orderBy(desc(sessions.pinned), asc(sessions.sort))
        .limit(1);
      return row;
    },

    listSolves: (sessionId) =>
      readRows(
        database
          .select()
          .from(solves)
          .where(eq(solves.sessionId, sessionId))
          .orderBy(asc(solves.createdAt)),
      ),

    countSolves: async (sessionId) => {
      const [row] = await database
        .select({ total: count() })
        .from(solves)
        .where(eq(solves.sessionId, sessionId));
      return row?.total ?? 0;
    },

    addSolve: async (input) => {
      const [row] = await database
        .insert(solves)
        .values({ id: randomUUID(), penalty: 'none', ...input })
        .returning();
      return row!;
    },

    setPenalty: async (solveId, penalty) => {
      await database.update(solves).set({ penalty }).where(eq(solves.id, solveId));
    },

    setComment: async (solveId, comment) => {
      const value = comment?.trim() ? comment.trim() : null;
      await database.update(solves).set({ comment: value }).where(eq(solves.id, solveId));
    },

    deleteSolve: async (solveId) => {
      const [row] = await database.delete(solves).where(eq(solves.id, solveId)).returning();
      return row;
    },

    restoreSolve: async (solve) => {
      await database.insert(solves).values(solve).onConflictDoNothing();
    },

    deleteSolves: async (solveIds) => {
      const deleted: Solve[] = [];
      // The expo-sqlite driver is synchronous, so the transaction body is too.
      database.transaction((transaction) => {
        for (const group of chunks(solveIds)) {
          deleted.push(
            ...transaction.delete(solves).where(inArray(solves.id, group)).returning().all(),
          );
        }
      });
      return deleted;
    },

    restoreSolves: async (rows) => {
      database.transaction((transaction) => {
        for (const group of chunks(rows)) {
          transaction.insert(solves).values(group).onConflictDoNothing().run();
        }
      });
    },

    moveSolves: async (solveIds, sessionId) => {
      const places: SolvePlaces = {};
      database.transaction((transaction) => {
        for (const group of chunks(solveIds)) {
          const rows = transaction
            .select({ id: solves.id, sessionId: solves.sessionId })
            .from(solves)
            .where(inArray(solves.id, group))
            .all();
          for (const row of rows) places[row.id] = row.sessionId;
          transaction.update(solves).set({ sessionId }).where(inArray(solves.id, group)).run();
        }
      });
      return places;
    },

    returnSolves: async (places) => {
      const bySession = new Map<string, string[]>();
      for (const [solveId, sessionId] of Object.entries(places)) {
        // Added to in place: copying the list for each solve grew with the square
        // of the count (30 thousand took over a second).
        const solveIds = bySession.get(sessionId);
        if (solveIds) solveIds.push(solveId);
        else bySession.set(sessionId, [solveId]);
      }
      database.transaction((transaction) => {
        for (const [sessionId, solveIds] of bySession) {
          for (const group of chunks(solveIds)) {
            transaction.update(solves).set({ sessionId }).where(inArray(solves.id, group)).run();
          }
        }
      });
    },

    addDrill: async (input) => {
      const now = Date.now();
      // Read as if it came from outside: what is saved here is what the other
      // devices and a backup accept.
      const drill = readDrill(
        { ...input, id: randomUUID(), createdAt: now, updatedAt: now } satisfies Partial<Drill>,
        now,
      );
      if (!drill) throw new Error('Not a drill');
      const [row] = await database.insert(drills).values(drill).returning();
      return row!;
    },

    deleteDrill: async (id) => {
      const [row] = await database.delete(drills).where(eq(drills.id, id)).returning();
      return row;
    },

    restoreDrill: async (drill) => {
      await database.insert(drills).values(drill).onConflictDoNothing();
    },

    exportAll: async () => {
      const [allSessions, allSolves, allDrills] = await Promise.all([
        readRows(
          database.select().from(sessions).orderBy(asc(sessions.sort), asc(sessions.createdAt)),
        ),
        readRows(database.select().from(solves).orderBy(asc(solves.createdAt))),
        readRows(database.select().from(drills).orderBy(asc(drills.createdAt))),
      ]);
      return { sessions: allSessions, solves: allSolves, drills: allDrills };
    },

    importData: async (data) => {
      const [last] = await database
        .select({ sort: sessions.sort })
        .from(sessions)
        .orderBy(desc(sessions.sort))
        .limit(1);
      const base = (last?.sort ?? -1) + 1;
      const knownColor = (color: string): StickerColor =>
        (stickerColors as string[]).includes(color) ? (color as StickerColor) : 'blue';
      const ordered = data.sessions.map((session, index) => ({
        ...session,
        color: knownColor(session.color),
        sort: base + index,
      }));

      let addedSessions = 0;
      let addedSolves = 0;
      let addedDrills = 0;
      // The expo-sqlite driver is synchronous: the whole import runs in one
      // transaction, so a failure leaves nothing half-imported.
      database.transaction((transaction) => {
        for (const rows of chunks(ordered)) {
          addedSessions += transaction
            .insert(sessions)
            .values(rows)
            .onConflictDoNothing()
            .returning({ id: sessions.id })
            .all().length;
        }
        for (const rows of chunks(data.solves)) {
          addedSolves += transaction
            .insert(solves)
            .values(rows)
            .onConflictDoNothing()
            .returning({ id: solves.id })
            .all().length;
        }
        for (const rows of chunks(data.drills)) {
          addedDrills += transaction
            .insert(drills)
            .values(rows)
            .onConflictDoNothing()
            .returning({ id: drills.id })
            .all().length;
        }
      });
      return { sessions: addedSessions, solves: addedSolves, drills: addedDrills };
    },
  };
  return repository;
}
