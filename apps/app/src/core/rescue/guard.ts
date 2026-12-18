/**
 * Keeps the times when the browser deletes the site's storage with the page
 * open (cleared by hand, or by the browser itself). SQLite may go on reading
 * and writing through the files it had open, but the next page finds nothing,
 * so the page holds a copy of the database in memory. When the database is
 * gone, the copy and whatever was recorded since are put aside and the page
 * starts over, which restores them.
 */

/** What is put aside, to be restored when the page opens again. */
export type Rescue<Row> = {
  /** The whole database, as SQLite's file; null if there was no time for a copy. */
  copy: Uint8Array | null;
  /** Recorded after the copy, or when saving was no longer possible. */
  solves: Row[];
  /** How many times restoring it was tried. */
  attempts: number;
};

export type GuardParts<Row> = {
  /** Reads something from the database; throws if it can't. */
  read: () => Promise<unknown>;
  /** Whether the browser still has the database's files; throws if it can't tell. */
  hasFiles: () => Promise<boolean>;
  copy: () => Promise<Uint8Array | null>;
  putAside: (rescue: Rescue<Row>) => Promise<void>;
  startOver: () => void;
  /** During a solve nothing happens: no copy and no starting over. */
  busy: () => boolean;
  warn: (message: string, error?: unknown) => void;
};

export type Guard<Row> = {
  /** Copies the database again. */
  remember: () => Promise<void>;
  /** Looks at whether the database is still there, and rescues it if not. */
  check: () => Promise<boolean>;
  /** It's gone and the page hasn't started over yet: nothing else may reload it. */
  lost: () => boolean;
  /** A solve that was saved, until a copy has it. */
  saved: (solve: Row) => void;
  /** A solve that couldn't be saved. */
  unsaved: (solve: Row) => void;
  /** A solve that is wanted no more. */
  removed: (id: string) => void;
};

const HEADER = 'SQLite format 3\0';

/** Whether these bytes start like a database. */
export function isDatabase(bytes: Uint8Array | null): bytes is Uint8Array {
  if (!bytes || bytes.length < 512) return false;
  return [...HEADER].every((letter, index) => bytes[index] === letter.charCodeAt(0));
}

export function createGuard<Row extends { id: string }>(parts: GuardParts<Row>): Guard<Row> {
  const { read, hasFiles, copy, putAside, startOver, busy, warn } = parts;
  let latest: Uint8Array | null = null;
  const solves = new Map<string, Row>();
  let gone = false;
  /** Its files were there once: not finding them then means they were deleted. */
  let seen = false;
  let rescuing = false;
  let checking: Promise<boolean> | null = null;
  let copying = false;

  /**
   * Gone means its files aren't there, even if it still reads: SQLite keeps
   * reading the files it had open after the browser deleted them. Until its
   * files were seen once, it must also fail to read: they may be kept
   * somewhere this doesn't know.
   */
  const isGone = async (): Promise<boolean> => {
    if (gone) return true;
    let failure: { error: unknown } | null = null;
    try {
      await read();
    } catch (error) {
      failure = { error };
    }
    try {
      if (await hasFiles()) {
        seen = true;
        return false;
      }
    } catch (unknown) {
      warn('Looking for the database files failed:', unknown);
      return false;
    }
    if (!failure && !seen) return false;
    warn(
      'The browser deleted the database with the page open:',
      failure ? failure.error : new Error('No files'),
    );
    gone = true;
    return true;
  };

  const rescue = async () => {
    if (rescuing || busy()) return;
    rescuing = true;
    try {
      let stored: Row[];
      do {
        stored = [...solves.values()];
        await putAside({ copy: latest, solves: stored, attempts: 0 });
        // A solve that came meanwhile goes too.
      } while (solves.size !== stored.length || stored.some((solve) => !solves.has(solve.id)));
    } catch (error) {
      // Nothing is lost while the page is open: the next check tries again.
      warn('Putting the times aside failed:', error);
      rescuing = false;
      return;
    }
    startOver();
  };

  const check = (): Promise<boolean> => {
    checking ??= (async () => {
      if (!(await isGone())) return false;
      await rescue();
      return true;
    })().finally(() => {
      checking = null;
    });
    return checking;
  };

  return {
    check,
    lost: () => gone,

    remember: async () => {
      if (gone || copying || busy()) return;
      copying = true;
      const included = [...solves.keys()];
      try {
        const bytes = await copy();
        if (!isDatabase(bytes)) throw new Error('Not a database');
        // Deleted halfway through, the copy would have holes in it.
        await read();
        if (!(await hasFiles())) throw new Error('No files');
        seen = true;
        latest = bytes;
        for (const id of included) solves.delete(id);
      } catch (error) {
        warn('Copying the database failed:', error);
        await check();
      } finally {
        copying = false;
      }
    },

    saved: (solve) => void solves.set(solve.id, solve),
    unsaved: (solve) => void solves.set(solve.id, solve),
    removed: (id) => void solves.delete(id),
  };
}
