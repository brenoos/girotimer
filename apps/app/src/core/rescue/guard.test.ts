import { beforeEach, describe, expect, it } from 'vitest';

import { createGuard, isDatabase, type Guard, type Rescue } from './guard';

type Row = { id: string };

const database = (mark = 0) => {
  const bytes = new Uint8Array(1024);
  bytes.set(new TextEncoder().encode('SQLite format 3\0'));
  bytes[600] = mark;
  return bytes;
};

/** A browser whose storage can be deleted, and a page on it. */
let readable: boolean;
let files: boolean | Error;
let copied: () => Promise<Uint8Array | null>;
let storing: () => Promise<void>;
let busy: boolean;
let aside: Rescue<Row>[];
let restarts: number;
let guard: Guard<Row>;

beforeEach(() => {
  readable = true;
  files = true;
  copied = async () => database(1);
  storing = async () => {};
  busy = false;
  aside = [];
  restarts = 0;
  guard = createGuard<Row>({
    read: async () => {
      if (!readable) throw new Error('no such table: sessions');
    },
    hasFiles: async () => {
      if (files instanceof Error) throw files;
      return files;
    },
    copy: () => copied(),
    putAside: async (rescue) => {
      await storing();
      aside.push(rescue);
    },
    startOver: () => restarts++,
    busy: () => busy,
    warn: () => {},
  });
});

const deleteStorage = () => {
  readable = false;
  files = false;
};

/**
 * What Chrome does (Clear-Site-Data, "Clear site data"): the files are gone,
 * but SQLite goes on reading and writing through the ones it had open.
 */
const deleteFiles = () => {
  files = false;
};

describe('telling whether the database is gone', () => {
  it('does nothing while it is there', async () => {
    expect(await guard.check()).toBe(false);
    await guard.remember();
    expect(await guard.check()).toBe(false);
    expect(guard.lost()).toBe(false);
    expect(restarts).toBe(0);
  });

  it('knows it is gone when its files are, though it still reads', async () => {
    await guard.remember();
    deleteFiles();
    expect(await guard.check()).toBe(true);
    expect(aside).toEqual([{ copy: database(1), solves: [], attempts: 0 }]);
    expect(restarts).toBe(1);
  });

  it('notices it when the next copy finds no files', async () => {
    guard.saved({ id: 'in the copy' });
    await guard.remember();
    deleteFiles();
    guard.saved({ id: 'after it' });
    await guard.remember();
    expect(aside).toEqual([{ copy: database(1), solves: [{ id: 'after it' }], attempts: 0 }]);
    expect(restarts).toBe(1);
  });

  it('does nothing while it reads, if its files were never seen', async () => {
    // Kept somewhere it doesn't look (another version of expo-sqlite): never a loop of reloads.
    files = false;
    expect(await guard.check()).toBe(false);
    await guard.remember();
    expect(await guard.check()).toBe(false);
    expect(restarts).toBe(0);
  });

  it('does nothing about an error with the files still there', async () => {
    readable = false;
    expect(await guard.check()).toBe(false);
    expect(aside).toEqual([]);
    expect(restarts).toBe(0);
  });

  it("does nothing when it can't tell", async () => {
    readable = false;
    files = new Error('SecurityError');
    expect(await guard.check()).toBe(false);
    expect(restarts).toBe(0);
  });
});

describe('rescuing', () => {
  it('puts the copy aside and starts over', async () => {
    await guard.remember();
    deleteStorage();
    expect(await guard.check()).toBe(true);
    expect(aside).toEqual([{ copy: database(1), solves: [], attempts: 0 }]);
    expect(restarts).toBe(1);
  });

  it('keeps the last good copy', async () => {
    await guard.remember();
    copied = async () => database(2);
    await guard.remember();
    deleteStorage();
    await guard.check();
    expect(aside[0]!.copy).toEqual(database(2));
  });

  it('also takes the solves the copy has no time to have', async () => {
    guard.saved({ id: 'in the copy' });
    await guard.remember();
    guard.saved({ id: 'after it' });
    deleteStorage();
    guard.unsaved({ id: 'not saved' });
    await guard.check();
    expect(aside[0]!.solves).toEqual([{ id: 'after it' }, { id: 'not saved' }]);
  });

  it('keeps a solve saved while the copy was being made', async () => {
    copied = async () => {
      guard.saved({ id: 'meanwhile' });
      return database(1);
    };
    await guard.remember();
    deleteStorage();
    await guard.check();
    expect(aside[0]!.solves).toEqual([{ id: 'meanwhile' }]);
  });

  it('leaves out a solve that was deleted', async () => {
    guard.saved({ id: 'deleted' });
    guard.removed('deleted');
    deleteStorage();
    await guard.check();
    expect(aside[0]!.solves).toEqual([]);
  });

  it('rescues the solves even without a copy', async () => {
    deleteStorage();
    guard.unsaved({ id: 'not saved' });
    await guard.check();
    expect(aside).toEqual([{ copy: null, solves: [{ id: 'not saved' }], attempts: 0 }]);
  });

  it('waits for the solve to end', async () => {
    await guard.remember();
    busy = true;
    deleteStorage();
    expect(await guard.check()).toBe(true);
    expect(restarts).toBe(0);
    // Until it starts over, nothing else may reload the page.
    expect(guard.lost()).toBe(true);
    busy = false;
    guard.unsaved({ id: 'the one that ended' });
    await guard.check();
    expect(aside[0]!.solves).toEqual([{ id: 'the one that ended' }]);
    expect(restarts).toBe(1);
  });

  it('stays open and tries again if it can’t put them aside', async () => {
    await guard.remember();
    deleteStorage();
    storing = async () => {
      throw new Error('full');
    };
    expect(await guard.check()).toBe(true);
    expect(restarts).toBe(0);
    storing = async () => {};
    await guard.check();
    expect(aside[0]!.copy).toEqual(database(1));
    expect(restarts).toBe(1);
  });

  it('also takes a solve that comes while putting them aside', async () => {
    guard.saved({ id: 'deleted meanwhile' });
    deleteStorage();
    let times = 0;
    storing = async () => {
      if (++times > 1) return;
      guard.unsaved({ id: 'just in time' });
      guard.removed('deleted meanwhile');
    };
    await guard.check();
    expect(aside.at(-1)!.solves).toEqual([{ id: 'just in time' }]);
    expect(aside).toHaveLength(2);
    expect(restarts).toBe(1);
  });

  it('also takes one more, with the others still there', async () => {
    guard.saved({ id: 'first' });
    deleteStorage();
    storing = async () => guard.unsaved({ id: 'second' });
    await guard.check();
    expect(aside.at(-1)!.solves).toEqual([{ id: 'first' }, { id: 'second' }]);
  });

  it('starts over once, however many ask at the same time', async () => {
    deleteStorage();
    await Promise.all([guard.check(), guard.check(), guard.remember()]);
    await guard.check();
    expect(restarts).toBe(1);
    expect(aside).toHaveLength(1);
  });

  it('doesn’t change its mind if files show up again', async () => {
    busy = true;
    await guard.remember();
    deleteStorage();
    await guard.check();
    readable = true;
    files = true;
    busy = false;
    await guard.check();
    expect(restarts).toBe(1);
  });
});

describe('copying', () => {
  it('not during a solve', async () => {
    busy = true;
    await guard.remember();
    busy = false;
    deleteStorage();
    await guard.check();
    expect(aside[0]!.copy).toBeNull();
  });

  it.each([
    ['nothing', null],
    ['something else', new Uint8Array(1024)],
    ['a piece', database().slice(0, 100)],
  ])('refuses %s', async (_name, bytes) => {
    await guard.remember();
    copied = async () => bytes;
    await guard.remember();
    deleteStorage();
    await guard.check();
    expect(aside[0]!.copy).toEqual(database(1));
  });

  it('refuses one made while the storage was being deleted, and rescues', async () => {
    await guard.remember();
    copied = async () => {
      deleteStorage();
      return database(9);
    };
    await guard.remember();
    expect(aside[0]!.copy).toEqual(database(1));
    expect(restarts).toBe(1);
  });

  it('refuses one if reading stops working halfway through', async () => {
    await guard.remember();
    copied = async () => {
      readable = false;
      return database(9);
    };
    await guard.remember();
    files = false;
    await guard.check();
    expect(aside[0]!.copy).toEqual(database(1));
  });

  it('refuses one if the files are gone even though it still reads', async () => {
    await guard.remember();
    copied = async () => database(9);
    files = false;
    await guard.remember();
    readable = false;
    await guard.check();
    expect(aside[0]!.copy).toEqual(database(1));
  });

  it('notices the database is gone when copying fails', async () => {
    await guard.remember();
    copied = async () => {
      throw new Error('disk I/O error');
    };
    deleteStorage();
    await guard.remember();
    expect(restarts).toBe(1);
  });
});

it('knows a database by how it starts', () => {
  expect(isDatabase(database())).toBe(true);
  const other = database();
  other[15] = 1;
  expect(isDatabase(other)).toBe(false);
  expect(isDatabase(null)).toBe(false);
});
