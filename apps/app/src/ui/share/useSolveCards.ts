import { eq } from 'drizzle-orm';
import { useMemo } from 'react';

import { readMovesJson } from '@/core/cube/moves';
import type { Precision } from '@/core/format/time';
import { bestStages } from '@/core/replay/compare';
import { solveDetails } from '@/core/share/solveCard';
import { useDatabase } from '@/db/DatabaseProvider';
import { useLiveQuery } from '@/db/firstLoad';
import { solveMovesColumn, solves, type ListedSolve } from '@/db/schema';
import { selectStageBests } from '@/db/stageBests';

import { useStepName } from '../replay/useStepName';

/**
 * The cards a solve has for having been made with a smart cube, null when it
 * has none. The lists come without the turns: only this solve's are read, and
 * until then (`known`) there's no telling.
 */
export function useSolveCards(solve: ListedSolve | undefined, precision: Precision) {
  const database = useDatabase();
  const { nameOf } = useStepName();
  const { data: rows, error } = useLiveQuery(
    database
      .select({ id: solves.id, movesJson: solveMovesColumn })
      .from(solves)
      .where(eq(solves.id, solve?.id ?? ''))
      .limit(1),
    [solve?.id],
  );
  const row = rows.find(({ id }) => id === solve?.id);
  const movesJson = row?.movesJson ?? null;
  const scramble = solve?.scramble ?? '';
  const moves = useMemo(() => readMovesJson(movesJson, scramble), [movesJson, scramble]);

  // As everywhere, a DNF's stages aren't compared with the session's.
  const steps = solve?.penalty === 'dnf' ? [] : (moves?.analysis.steps ?? []);
  const compared = steps.length > 0 ? (solve?.sessionId ?? '') : '';
  const { data: bests } = useLiveQuery(selectStageBests(database, compared), [compared]);

  const cards = solveDetails(moves, scramble, {
    nameOf,
    best: compared && bests[0] ? bestStages(steps, bests[0]) : [],
    precision,
  });
  return { known: !solve || row !== undefined || error !== undefined, cards };
}
