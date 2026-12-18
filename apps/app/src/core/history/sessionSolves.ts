/** What placing a solve in its session's list needs. */
export type Placed = { id: string; sessionId: string; createdAt: number };

/** A row of the table read back: its rowid (what SQLite names in a change) and the solve. */
export type ReadBack<Solve> = { rowId: number; solve: Solve };

/**
 * A session's solves, oldest first (ties in the table's order, as an index
 * on the session and the time gives them), kept in step with the table by
 * the rows that change: SQLite says which rowids changed, those rows are read
 * back, and only they move. Reading 130 thousand solves again for each new
 * one held a page on the web for most of a second.
 */
export type SessionSolves<Solve extends Placed> = {
  readonly sessionId: string;
  /** Oldest first. A new array whenever something in it changed, the same one otherwise. */
  solves: () => readonly Solve[];
  /**
   * After the rows `changed` changed: `found` are those of them still in the
   * table, read back, of any session (a solve may have moved in or out).
   * Says whether the list changed.
   */
  apply: (changed: Iterable<number>, found: readonly ReadBack<Solve>[]) => boolean;
};

/** The list of `sessionId`'s solves, from all of them read in order (see `SessionSolves`). */
export function createSessionSolves<Solve extends Placed>(
  sessionId: string,
  rows: readonly ReadBack<Solve>[],
): SessionSolves<Solve> {
  let solves: readonly Solve[] = rows.map((row) => row.solve);
  /** The rowid of each solve listed, and the solve at each rowid. */
  const rowIdOf = new Map<string, number>();
  const idAt = new Map<number, string>();
  for (const { rowId, solve } of rows) {
    rowIdOf.set(solve.id, rowId);
    idAt.set(rowId, solve.id);
  }

  /** Whether `solve`, at `rowId`, goes after `other` in the table's order. */
  const after = (createdAt: number, rowId: number, other: Solve) =>
    createdAt > other.createdAt ||
    (createdAt === other.createdAt && rowId > (rowIdOf.get(other.id) ?? -Infinity));

  const apply = (changed: Iterable<number>, found: readonly ReadBack<Solve>[]): boolean => {
    // What changed leaves the list, and comes back where it now belongs if it's still here.
    const leaving = new Set<string>();
    for (const rowId of changed) {
      const id = idAt.get(rowId);
      if (id !== undefined) leaving.add(id);
    }
    // The same solve at another rowid: replaced, not changed in place.
    for (const { solve } of found) if (rowIdOf.has(solve.id)) leaving.add(solve.id);

    let next: Solve[] | null = null;
    if (leaving.size > 0) {
      next = solves.slice();
      // From the end, where what changes usually is.
      let left = leaving.size;
      for (let index = next.length - 1; index >= 0 && left > 0; index--) {
        const id = next[index]!.id;
        if (!leaving.has(id)) continue;
        next.splice(index, 1);
        left -= 1;
      }
      for (const id of leaving) {
        idAt.delete(rowIdOf.get(id)!);
        rowIdOf.delete(id);
      }
    }

    const arriving = found
      .filter(({ solve }) => solve.sessionId === sessionId)
      .sort((first, second) => first.rowId - second.rowId);
    if (arriving.length > 0) {
      next ??= solves.slice();
      for (const { rowId, solve } of arriving) {
        // The first solve it goes before.
        let low = 0;
        let high = next.length;
        while (low < high) {
          const middle = (low + high) >>> 1;
          if (after(solve.createdAt, rowId, next[middle]!)) low = middle + 1;
          else high = middle;
        }
        next.splice(low, 0, solve);
        rowIdOf.set(solve.id, rowId);
        idAt.set(rowId, solve.id);
      }
    }

    if (next === null) return false;
    solves = next;
    return true;
  };

  return { sessionId, solves: () => solves, apply };
}
