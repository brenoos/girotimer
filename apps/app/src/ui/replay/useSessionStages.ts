import { desc } from 'drizzle-orm';
import { useMemo } from 'react';

import { averagesOf, newestSteps, type StageBests } from '@/core/replay/compare';
import { useDatabase } from '@/db/DatabaseProvider';
import { useLiveQuery } from '@/db/firstLoad';
import { solves } from '@/db/schema';
import { selectStageBests, withStages } from '@/db/stageBests';

/** Enough for fifty with steps, unless most solves are by another method. */
const NEWEST = 200;

const NONE: StageBests = { cross: null, f2l: null, oll: null, pll: null, count: 0 };

/**
 * What a solve of the session is compared with: the average of each part in
 * its last solves that have stages, and the best of each stage. As everywhere in
 * the app, a DNF counts for neither.
 */
export function useSessionStages(sessionId: string) {
  const database = useDatabase();
  const { data: newest, updatedAt } = useLiveQuery(
    database
      .select({ movesJson: solves.movesJson, scramble: solves.scramble })
      .from(solves)
      .where(withStages(sessionId))
      .orderBy(desc(solves.createdAt))
      .limit(NEWEST),
    [sessionId],
  );
  const { data: bests } = useLiveQuery(selectStageBests(database, sessionId), [sessionId]);
  const averages = useMemo(
    () => (updatedAt ? averagesOf(newestSteps(newest)) : null),
    [newest, updatedAt],
  );
  return { averages, bests: bests[0] ?? NONE };
}
