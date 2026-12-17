import { and, eq, isNotNull, ne, sql } from 'drizzle-orm';

import { stageBestsSql } from '@/core/replay/compare';

import type { Database } from './client';
import { solves } from './schema';

const BESTS = stageBestsSql('"moves_json"');

/** Of a session, the solves with turns that count: as everywhere in the app, a DNF doesn't. */
export const withStages = (sessionId: string) =>
  and(eq(solves.sessionId, sessionId), isNotNull(solves.movesJson), ne(solves.penalty, 'dnf'));

/** The best time of each stage in a session, worked out by the database (one row). */
export const selectStageBests = (database: Database, sessionId: string) =>
  database
    .select({
      cross: sql<number | null>`${sql.raw(BESTS.cross)}`,
      f2l: sql<number | null>`${sql.raw(BESTS.f2l)}`,
      oll: sql<number | null>`${sql.raw(BESTS.oll)}`,
      pll: sql<number | null>`${sql.raw(BESTS.pll)}`,
      count: sql<number>`${sql.raw(BESTS.count)}`,
    })
    .from(solves)
    .where(withStages(sessionId));
