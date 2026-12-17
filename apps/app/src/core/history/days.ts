/** How a day is named: the near ones by word, the rest by date. */
export type DayName =
  | { kind: 'today' }
  | { kind: 'yesterday' }
  | { kind: 'weekday'; at: number }
  | { kind: 'date'; at: number };

/** A row of the Times grid: a day's heading, or one of its solves. */
export type DayItem<Solve> =
  | { kind: 'day'; key: string; name: DayName; count: number }
  | { kind: 'solve'; key: string; solve: Solve };

/** The local calendar day, as a number that only compares. */
const dayOf = (at: number) => {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/** Whole days from `earlier` to `later`; rounded, since a day may have 23 or 25 hours. */
const daysBetween = (earlier: number, later: number) => Math.round((later - earlier) / 86_400_000);

function nameOf(day: number, today: number): DayName {
  const distance = daysBetween(day, today);
  if (distance === 0) return { kind: 'today' };
  if (distance === 1) return { kind: 'yesterday' };
  if (distance > 1 && distance < 7) return { kind: 'weekday', at: day };
  return { kind: 'date', at: day };
}

/**
 * Solves in date order (either way), with a heading before each day's. The
 * key of a heading is its day, so it keeps its place as solves come in.
 */
export function groupByDay<Solve extends { id: string; createdAt: number }>(
  solves: readonly Solve[],
  today: number,
): DayItem<Solve>[] {
  const todayStart = dayOf(today);
  const items: DayItem<Solve>[] = [];
  let heading: Extract<DayItem<Solve>, { kind: 'day' }> | null = null;
  for (const solve of solves) {
    const day = dayOf(solve.createdAt);
    if (heading?.key !== `day-${day}`) {
      heading = { kind: 'day', key: `day-${day}`, name: nameOf(day, todayStart), count: 0 };
      items.push(heading);
    }
    heading.count += 1;
    items.push({ kind: 'solve', key: solve.id, solve });
  }
  return items;
}
