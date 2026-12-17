import { formatAverage, formatSolve, type Penalty, type Precision } from '../format/time';
import { solveValue, trimmedIndexes } from '../stats/averages';
import { measureName, valueOf, type Measure } from '../stats/measures';

export type ShareSolve = { timeMs: number; penalty: Penalty; scramble: string };

/** One solve: "12.34 (3x3)" and its scramble on the next line. */
export function shareSolveText(solve: ShareSolve, puzzleLabel: string, precision: Precision = 2) {
  return `${formatSolve(solve.timeMs, solve.penalty, precision)} (${puzzleLabel})\n${solve.scramble}`;
}

/**
 * An average in the usual cubing format, oldest solve first, trimmed results
 * in parentheses (a mean trims nothing):
 *
 *   ao5: 48.52 (3x3)
 *   (43.38) (1:13.94) 44.54 47.57 53.44
 *
 *   1. (43.38)  R U ...
 */
export function shareAverageText(
  solves: readonly ShareSolve[],
  puzzleLabel: string,
  precision: Precision = 2,
  kind: Measure['kind'] = 'average',
): string {
  const values = solves.map(solveValue);
  const trimmed = kind === 'mean' ? new Set<number>() : trimmedIndexes(values);
  const times = solves.map((solve, index) => {
    const time = formatSolve(solve.timeMs, solve.penalty, precision);
    return trimmed.has(index) ? `(${time})` : time;
  });
  const name = measureName({ kind, size: solves.length });
  const header = `${name}: ${formatAverage(valueOf(values, kind), precision)} (${puzzleLabel})`;
  const list = solves.map((solve, index) => `${index + 1}. ${times[index]}  ${solve.scramble}`);
  return [header, times.join(' '), '', ...list].join('\n');
}
