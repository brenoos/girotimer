import { useCallback, useEffect, useRef } from 'react';

import type { TimedSolve } from '@/core/stats/averages';
import type { Measure } from '@/core/stats/measures';
import { bestsOf, type Bests } from '@/core/stats/records';
import { whenIdle } from '@/ui/idle';

type Kept = { solves: readonly TimedSolve[]; measures: readonly Measure[]; bests: Bests };

/**
 * The bests of the session's solves, to tell the bests a solve sets the moment
 * it ends. Found while nothing else happens, and from then on only for the
 * solves added (`bestsOf`), so stopping the timer never waits on a long
 * history: 130 thousand solves held the key for a second. `measures` must keep
 * its identity between renders.
 */
export function useSessionBests(
  solves: readonly TimedSolve[],
  measures: readonly Measure[],
): () => Bests {
  const kept = useRef<Kept | null>(null);
  const current = useCallback((): Bests => {
    const known = kept.current;
    if (known?.solves === solves && known.measures === measures) return known.bests;
    const bests = bestsOf(solves, measures, known?.bests ?? null);
    kept.current = { solves, measures, bests };
    return bests;
  }, [solves, measures]);
  useEffect(() => whenIdle(() => void current()), [current]);
  return current;
}
