import { formatSolve, type Penalty, type Precision } from '../format/time';
import { DNF, solveValue } from '../stats/averages';

export type SortOrder = 'newest' | 'oldest' | 'fastest' | 'slowest';
export type SolveFilter = 'all' | 'plus2' | 'dnf' | 'commented';

export type HistoryQuery = { text: string; sort: SortOrder; filter: SolveFilter };

export const DEFAULT_QUERY: HistoryQuery = { text: '', sort: 'newest', filter: 'all' };

export type HistorySolve = {
  timeMs: number;
  penalty: Penalty;
  comment: string | null;
  createdAt: number;
};

/** True when the sort or the filter differs from the default (search aside). */
export function isRefined(query: HistoryQuery): boolean {
  return query.sort !== DEFAULT_QUERY.sort || query.filter !== DEFAULT_QUERY.filter;
}

/** Lowercase without accents, so "cruz" finds "Cruz" and "pausa" finds "páusa". */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** "12", "12.3", "1:0", "12,3": the start of a time as it is shown. */
const TIME_PREFIX = /^[\d:.,]+$/;

/**
 * Solves matching the query, in its order. A search made of digits matches
 * the start of the shown time ("12." finds 12.34 and 12.80+); any other
 * search matches the comment.
 */
export function filterSolves<Solve extends HistorySolve>(
  solves: readonly Solve[],
  query: HistoryQuery,
  precision: Precision,
): Solve[] {
  const text = query.text.trim();
  const timeSearch = TIME_PREFIX.test(text) ? text.replace(/,/g, '.') : null;
  const commentSearch = text && timeSearch === null ? fold(text) : null;

  const matches = solves.filter((solve) => {
    if (query.filter === 'plus2' && solve.penalty !== 'plus2') return false;
    if (query.filter === 'dnf' && solve.penalty !== 'dnf') return false;
    if (query.filter === 'commented' && !solve.comment) return false;
    if (timeSearch !== null) {
      // A DNF shows no time, so a time search never finds it.
      if (solve.penalty === 'dnf') return false;
      return formatSolve(solve.timeMs, solve.penalty, precision).startsWith(timeSearch);
    }
    if (commentSearch !== null) return fold(solve.comment ?? '').includes(commentSearch);
    return true;
  });

  const byDate = (first: Solve, second: Solve) => first.createdAt - second.createdAt;
  const byValue = (first: Solve, second: Solve) => {
    const firstValue = solveValue(first);
    const secondValue = solveValue(second);
    if (firstValue === secondValue) return byDate(first, second);
    // Infinity - Infinity is NaN; DNFs are compared by the check above.
    if (firstValue === DNF) return 1;
    if (secondValue === DNF) return -1;
    return firstValue - secondValue;
  };
  switch (query.sort) {
    case 'newest':
      return matches.sort((first, second) => byDate(second, first));
    case 'oldest':
      return matches.sort(byDate);
    case 'fastest':
      return matches.sort(byValue);
    case 'slowest':
      return matches.sort((first, second) => byValue(second, first));
  }
}
