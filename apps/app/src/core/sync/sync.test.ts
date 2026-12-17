/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it } from 'vitest';

import journal from '../../db/migrations/meta/_journal.json';

import { AccountChangedError, backUpAccount, LocalDataChangedError } from './engine';
import { decideJoining } from './joining';
import { createSyncStore } from './store';
import {
  addDrills,
  createConnection,
  createDatabaseBeforeDrills,
  createDevice,
  type TestDevice,
} from './testDevice';
import { FIRST_KINDS, SYNC_KINDS, type Caller, type SyncRow, type SyncServer } from './types';

const migrationFile = (name: string) =>
  readFileSync(new URL(`../../db/migrations/${name}`, import.meta.url), 'utf8');
const drillsMigration = migrationFile('0002_drills.sql');
const migrationsModule = migrationFile('migrations.js');

/** The account's clock, moved by hand. */
const clock = { time: 0 };

type Stored = SyncRow & { revision: number; deviceId: string };

type TestServer = SyncServer & {
  revision: number;
  online: boolean;
  /** False: a server from before drills. */
  knowsDrills: boolean;
  pushes: number;
  rows: Map<string, Stored>;
  /** Runs once, right before the next push reaches the server. */
  beforePush: (() => Promise<unknown>) | null;
  /** Most characters of data the account keeps; null for no limit. */
  room: number | null;
  /** Characters of data the account keeps now. */
  used: () => number;
};

const sizeOf = (data: SyncRow['data']) => (data ? JSON.stringify(data).length : 0);

/** The server's rules, as giro-server implements them. */
function createServer(pageSize = 3): TestServer {
  const rows = new Map<string, Stored>();
  const server: TestServer = {
    revision: 0,
    online: true,
    knowsDrills: true,
    pushes: 0,
    rows,
    beforePush: null,
    room: null,
    used: () => [...rows.values()].reduce((sum, row) => sum + sizeOf(row.data), 0),
    pull: async ({ deviceId, revision }, after, kinds) => {
      const wanted = server.knowsDrills ? kinds : FIRST_KINDS;
      if (!server.online) throw new Error('offline');
      const start = Number(after ?? 0);
      const changed = [...rows.values()]
        .filter((row) => row.revision > revision && row.deviceId !== deviceId)
        .filter((row) => wanted.includes(row.kind))
        .sort((first, second) => first.revision - second.revision);
      const page = changed.slice(start, start + pageSize);
      const more = start + page.length < changed.length;
      return {
        rows: page.map(({ kind, id, stamp, deleted, data }) => ({
          kind,
          id,
          stamp,
          deleted,
          data,
        })),
        now: clock.time,
        revision: server.revision,
        next: more ? String(start + page.length) : null,
        ...(server.knowsDrills ? { kinds } : {}),
      };
    },
    push: async ({ deviceId, revision }: Caller, pushed) => {
      if (!server.online) throw new Error('offline');
      const intruder = server.beforePush;
      server.beforePush = null;
      await intruder?.();
      server.pushes++;
      if (!server.knowsDrills && pushed.some(({ kind }) => kind === 'drill')) {
        throw new Error('invalidRow');
      }
      const saved = pushed.flatMap((row) => {
        const key = `${row.kind}/${row.id}`;
        const stored = rows.get(key);
        const seen = !stored || stored.revision <= revision || stored.deviceId === deviceId;
        const stamp = Math.min(row.stamp, clock.time);
        return !seen && stamp <= stored.stamp ? [] : [{ key, row: { ...row, stamp } }];
      });
      if (server.room !== null) {
        // Growing past the room is refused; what doesn't grow always goes.
        const grown = saved.reduce(
          (sum, { key, row }) => sum + sizeOf(row.data) - sizeOf(rows.get(key)?.data ?? null),
          0,
        );
        if (grown > 0 && server.used() + grown > server.room) throw new Error('accountFull');
      }
      const previousRevision = server.revision++;
      for (const { key, row } of saved) {
        rows.set(key, { ...row, revision: server.revision, deviceId });
      }
      return { now: clock.time, previousRevision, revision: server.revision };
    },
  };
  return server;
}

let server: TestServer;
let phone: TestDevice;
let web: TestDevice;

beforeEach(() => {
  clock.time = 1_800_000_000_000;
  server = createServer();
  phone = createDevice('phone', server, clock);
  web = createDevice('web', server, clock);
});

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

/** Both devices signed in, with one session and two solves everywhere. */
async function startTogether() {
  phone.addSession('main');
  phone.addSolve('one', 'main');
  phone.addSolve('two', 'main');
  phone.signIn();
  web.signIn();
  await phone.sync();
  await web.sync();
}

describe('a row that changes while it is being read', () => {
  it('is what it was in the last page it came in', async () => {
    await startTogether();
    const stored = server.rows.get('solve/one')!;
    const { kind, id, data } = stored;
    const pages = [
      { kind, id, stamp: clock.time + 1, deleted: true, data: null },
      { kind, id, stamp: clock.time + 2, deleted: false, data },
    ];
    const { pull } = server;
    server.pull = async (caller, after) => {
      const page = Number(after ?? 0);
      return {
        rows: [pages[page]!],
        now: clock.time,
        revision: server.revision,
        next: page === 0 ? '1' : null,
      };
    };
    await web.sync();
    expect(ids(web.solves())).toEqual(['one', 'two']);
    server.pull = pull;
  });
});

describe('what changed here', () => {
  it('notes every change once, cascades included', () => {
    phone.addSession('main');
    phone.addSolve('one', 'main');
    phone.change("UPDATE solves SET penalty = 'plus2' WHERE id = 'one'");
    expect(phone.store.pending(10).map(({ kind, id }) => [kind, id])).toEqual([
      ['session', 'main'],
      ['solve', 'one'],
    ]);
    phone.change("DELETE FROM sessions WHERE id = 'main'");
    const pending = phone.store.pending(10);
    expect(pending.every((entry) => entry.deleted && entry.data === null)).toBe(true);
    expect(ids(pending).sort()).toEqual(['main', 'one']);
  });

  it('dates changes by the real clock', () => {
    phone.connection.run(
      "INSERT INTO sessions (id, name, created_at, updated_at) VALUES ('main', 'Main', 0, 0)",
    );
    expect(Math.abs(phone.store.pending(1)[0]!.changedAt - Date.now())).toBeLessThan(2_000);
  });

  it('notes restoring a deleted row (undo) and adding one that may exist', () => {
    phone.addSession('main');
    phone.addSession('other');
    phone.change(
      "INSERT INTO sessions (id, name, created_at, updated_at) VALUES ('main', 'x', 0, 0) " +
        'ON CONFLICT DO NOTHING',
    );
    expect(phone.store.pendingCount()).toBe(2);
  });

  it('keeps a change that happened again while it was being sent', () => {
    phone.addSession('main');
    const [sent] = phone.store.pending(10);
    phone.change("UPDATE sessions SET name = 'New name' WHERE id = 'main'");
    phone.store.acknowledge([sent!.sequence]);
    expect(phone.store.pending(10)[0]?.data?.name).toBe('New name');
  });

  it('reads booleans back as booleans', () => {
    phone.addSession('main');
    phone.change('UPDATE sessions SET pinned = 1');
    expect(phone.store.pending(1)[0]!.data).toMatchObject({ pinned: true, archived: false });
  });
});

describe('two devices', () => {
  it('end up with the same rows, column by column', async () => {
    await startTogether();
    expect(web.everything()).toEqual(phone.everything());
    expect(phone.store.pendingCount()).toBe(0);
    expect(web.store.pendingCount()).toBe(0);
  });

  it('sees edits, deletions and undone deletions from the other', async () => {
    await startTogether();
    web.change("UPDATE solves SET penalty = 'dnf' WHERE id = 'one'");
    web.change("DELETE FROM solves WHERE id = 'two'");
    await web.sync();
    await phone.sync();
    expect(phone.solves()).toEqual([{ id: 'one', sessionId: 'main', penalty: 'dnf' }]);

    phone.addSolve('two', 'main');
    await phone.sync();
    await web.sync();
    expect(ids(web.solves())).toEqual(['one', 'two']);
  });

  it('works offline and catches up', async () => {
    await startTogether();
    server.online = false;
    phone.addSolve('three', 'main');
    await expect(phone.sync()).rejects.toThrow('offline');
    server.online = true;
    await phone.sync();
    await web.sync();
    expect(ids(web.solves())).toEqual(['one', 'three', 'two']);
  });

  it('keeps the newest of two edits, whoever syncs first', async () => {
    await startTogether();
    phone.change("UPDATE sessions SET name = 'Older'");
    web.change("UPDATE sessions SET name = 'Newer'");
    await web.sync();
    await phone.sync();
    await web.sync();
    expect(phone.sessions()).toEqual([{ id: 'main', name: 'Newer' }]);
    expect(web.sessions()).toEqual(phone.sessions());
  });

  it('keeps the newest of two edits the other way around too', async () => {
    await startTogether();
    web.change("UPDATE sessions SET name = 'Older'");
    phone.change("UPDATE sessions SET name = 'Newer'");
    await web.sync();
    await phone.sync();
    await web.sync();
    expect(phone.sessions()[0]!.name).toBe('Newer');
    expect(web.sessions()).toEqual(phone.sessions());
  });

  it('keeps the newest when the other device gets in between reading and sending', async () => {
    await startTogether();
    web.change("UPDATE sessions SET name = 'Older'");
    phone.change("UPDATE sessions SET name = 'Newer'");
    // Phone's newer edit lands after the web read the account, before it sends.
    server.beforePush = () => phone.sync();
    await web.sync();
    await phone.sync();
    expect(phone.sessions()[0]!.name).toBe('Newer');
    expect(web.sessions()).toEqual(phone.sessions());
  });

  it('reads what the other device sent in between, even about other rows', async () => {
    await startTogether();
    web.addSolve('web-solve', 'main');
    phone.addSolve('phone-solve', 'main');
    server.beforePush = () => phone.sync();
    await web.sync();
    expect(ids(web.solves())).toEqual(['one', 'phone-solve', 'two', 'web-solve']);
  });

  it.each([-3_600_000, 3_600_000])('corrects a clock that is %i ms off', async (clockError) => {
    const wrong = createDevice('wrong', server, clock, clockError);
    await startTogether();
    wrong.signIn();
    await wrong.sync();

    phone.change("UPDATE sessions SET name = 'Older'");
    wrong.change("UPDATE sessions SET name = 'Newer, from the wrong clock'");
    await phone.sync();
    await wrong.sync();
    await phone.sync();
    expect(phone.sessions()[0]!.name).toBe('Newer, from the wrong clock');
    expect(wrong.sessions()).toEqual(phone.sessions());

    wrong.change("UPDATE sessions SET name = 'Older, from the wrong clock'");
    phone.change("UPDATE sessions SET name = 'Newest'");
    await phone.sync();
    await wrong.sync();
    await phone.sync();
    expect(phone.sessions()[0]!.name).toBe('Newest');
    expect(wrong.sessions()).toEqual(phone.sessions());
  });

  it('never loses its own newer edit to its older one, even if the clock correction wobbles', async () => {
    await startTogether();
    phone.change("UPDATE sessions SET name = 'First'");
    await phone.sync();
    // The next edit is dated before the first by a bad estimate of the server's clock.
    phone.change("UPDATE sessions SET name = 'Second'");
    phone.connection.run('UPDATE sync_outbox SET changed_at = changed_at - 5000');
    web.addSolve('three', 'main');
    await web.sync();
    await phone.sync();
    await web.sync();
    expect(phone.sessions()[0]!.name).toBe('Second');
    expect(web.sessions()[0]!.name).toBe('Second');
  });

  it('deletes a session with its solves everywhere', async () => {
    await startTogether();
    phone.change("DELETE FROM sessions WHERE id = 'main'");
    await phone.sync();
    await web.sync();
    expect(web.everything()).toEqual([[], [], []]);
    expect(web.store.pendingCount()).toBe(0);
  });

  it('brings a deleted session back when a solve was recorded in it offline', async () => {
    await startTogether();
    const tablet = createDevice('tablet', server, clock);
    web.addSolve('three', 'main');
    phone.change("DELETE FROM sessions WHERE id = 'main'");
    await phone.sync();
    await web.sync();
    await phone.sync();
    tablet.signIn();
    await tablet.sync();
    for (const device of [phone, web, tablet]) {
      expect(ids(device.sessions())).toEqual(['main']);
      expect(ids(device.solves())).toEqual(['three']);
    }
  });

  it('brings it back too when the solve was already on the server', async () => {
    await startTogether();
    phone.change("DELETE FROM sessions WHERE id = 'main'");
    web.addSolve('three', 'main');
    await web.sync();
    await phone.sync();
    await web.sync();
    await phone.sync();
    expect(ids(phone.solves())).toEqual(['three']);
    expect(web.everything()).toEqual(phone.everything());
  });

  it('moves solves between sessions', async () => {
    await startTogether();
    web.addSession('other');
    web.change("UPDATE solves SET session_id = 'other' WHERE id = 'one'");
    await web.sync();
    await phone.sync();
    expect(phone.solves()[0]).toMatchObject({ id: 'one', sessionId: 'other' });
  });

  it('does not download what it sent', async () => {
    await startTogether();
    const { revision } = web.store.state();
    web.addSolve('three', 'main');
    await web.sync();
    const page = await server.pull(
      { deviceId: web.store.state().deviceId!, revision },
      null,
      SYNC_KINDS,
    );
    expect(page.rows).toEqual([]);
  });

  it('sends many rows over several requests and reads them over several pages', async () => {
    phone.addSession('main');
    for (let index = 0; index < 1_000; index++) phone.addSolve(`solve-${index}`, 'main');
    phone.signIn();
    web.signIn();
    server.pushes = 0;
    await phone.sync();
    expect(server.pushes).toBe(3);
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
  });

  it('makes few calls to the database, however many rows there are', async () => {
    phone.addSession('main');
    for (let index = 0; index < 2_000; index++) phone.addSolve(`solve-${index}`, 'main');
    phone.signIn();
    let calls = 0;
    for (const device of [phone, web]) {
      const { run, all } = device.connection;
      device.connection.run = (...request) => (calls++, run(...request));
      device.connection.all = (...request) => (calls++, all(...request)) as never;
    }
    await phone.sync();
    web.signIn();
    await web.sync();
    expect(web.solves()).toHaveLength(2_000);
    expect(calls).toBeLessThan(150);
  });

  it('sends a row too large for the server without what makes it large', async () => {
    await startTogether();
    phone.change(
      "UPDATE solves SET moves_json = ?, comment = 'kept' WHERE id = 'one'",
      'x'.repeat(70_000),
    );
    phone.change(
      "UPDATE solves SET moves_json = ?, comment = ? WHERE id = 'two'",
      'x'.repeat(900_000),
      'y'.repeat(90_000),
    );
    await phone.sync();
    await web.sync();
    const [one, two] = web.connection.all<{ moves: string | null; comment: string }>(
      'SELECT moves_json AS moves, comment FROM solves ORDER BY id',
    );
    expect(one).toEqual({ moves: null, comment: 'kept' });
    expect(two!.moves).toBeNull();
    expect(two!.comment).toHaveLength(4_000);
    for (const row of server.rows.values()) {
      expect(JSON.stringify(row.data).length).toBeLessThan(64_000);
    }
    expect(phone.store.pendingCount()).toBe(0);
  });

  it('keeps every value exactly', async () => {
    await startTogether();
    const comment = `"aspas" 'simples' \\ ção 🧊 \n '); DROP TABLE solves; --`;
    phone.change("UPDATE solves SET comment = ?, inspection_ms = 0 WHERE id = 'one'", comment);
    phone.change('UPDATE sessions SET pinned = 1, archived = 1, sort = 7, name = ?', comment);
    await phone.sync();
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
  });

  it('can be stopped halfway without losing anything', async () => {
    await startTogether();
    web.addSolve('three', 'main');
    await web.sync();
    phone.addSolve('four', 'main');
    expect(await phone.sync(() => false)).toBe(false);
    expect(ids(phone.solves())).toEqual(['four', 'one', 'two']);
    await phone.sync();
    await web.sync();
    expect(ids(phone.solves())).toEqual(['four', 'one', 'three', 'two']);
    expect(web.everything()).toEqual(phone.everything());
  });

  it('sends again, with later edits, when the answer to a push got lost', async () => {
    await startTogether();
    phone.change("UPDATE sessions SET name = 'First'");
    const push = server.push;
    server.push = async (...request) => {
      await push(...request);
      throw new Error('connection lost');
    };
    await expect(phone.sync()).rejects.toThrow('connection lost');
    server.push = push;
    // The next edit looks older, from a worse estimate of the server's clock.
    phone.change("UPDATE sessions SET name = 'Second'");
    phone.connection.run('UPDATE sync_outbox SET changed_at = changed_at - 5000');
    server.beforePush = async () => {
      web.addSolve('three', 'main');
      await web.sync();
    };
    // Sent without having read its own lost push back.
    const { pull } = server;
    server.pull = async (caller, after, kinds) => ({
      ...(await pull(caller, after, kinds)),
      revision: caller.revision,
    });
    await phone.sync().catch(() => {});
    server.pull = pull;
    await phone.sync();
    await web.sync();
    expect(web.sessions()[0]!.name).toBe('Second');
  });

  it('dates what it sends by the server clock', async () => {
    const behind = createDevice('behind', server, clock, -3_600_000);
    await startTogether();
    behind.signIn();
    await behind.sync();
    phone.change("UPDATE sessions SET name = 'Older'");
    behind.change("UPDATE sessions SET name = 'Newer'");
    server.beforePush = () => phone.sync();
    await behind.sync();
    await phone.sync();
    expect(phone.sessions()[0]!.name).toBe('Newer');
  });

  it('does not count what came from the server as a change made here', async () => {
    await startTogether();
    web.addSolve('three', 'main');
    web.change("DELETE FROM solves WHERE id = 'two'");
    await web.sync();
    const lastSequence = () =>
      phone.connection.all("SELECT seq FROM sqlite_sequence WHERE name = 'sync_outbox'");
    const before = lastSequence();
    server.pushes = 0;
    await phone.sync();
    expect(server.pushes).toBe(0);
    expect(lastSequence()).toEqual(before);
  });

  it('skips rows it cannot read', async () => {
    await startTogether();
    server.revision++;
    server.rows.set('solve/bad', {
      kind: 'solve',
      id: 'bad',
      stamp: clock.time,
      deleted: false,
      data: { id: 'other', sessionId: 'main', timeMs: 'ten' },
      revision: server.revision,
      deviceId: 'someone',
    });
    server.rows.set('solve/renamed', {
      ...server.rows.get('solve/bad')!,
      id: 'renamed',
      data: { id: 'not-renamed', sessionId: 'main', timeMs: 10 },
    });
    await web.sync();
    expect(ids(web.solves())).toEqual(['one', 'two']);
  });

  it('reads only what fits in one read, and at least one row', () => {
    phone.addSession('main');
    for (let index = 0; index < 5; index++) phone.addSolve(`solve-${index}`, 'main');
    phone.change('UPDATE solves SET moves_json = ?', 'x'.repeat(300_000));
    expect(ids(phone.store.pending(10))).toEqual(['main', 'solve-0']);
    phone.change("UPDATE solves SET moves_json = ? WHERE id = 'solve-0'", 'x'.repeat(900_000));
    phone.connection.run("DELETE FROM sync_outbox WHERE row_id <> 'solve-0'");
    expect(ids(phone.store.pending(10))).toEqual(['solve-0']);
  });

  it('starts over when the server lost what it had', async () => {
    await startTogether();
    server.rows.clear();
    server.revision = 0;
    await web.sync();
    const tablet = createDevice('tablet', server, clock);
    tablet.signIn();
    await tablet.sync();
    expect(tablet.everything()).toEqual(web.everything());
  });
});

describe('a full account', () => {
  /** Signed in, with `count` solves sent in a session `old` and an empty `main`. */
  async function fill(count: number) {
    phone.addSession('old');
    phone.addSession('main');
    for (let index = 0; index < count; index++) phone.addSolve(`old-${index}`, 'old');
    phone.signIn();
    web.signIn();
    await phone.sync();
    server.room = server.used();
  }
  const addNew = (count: number) => {
    for (let index = 0; index < count; index++) phone.addSolve(`new-${index}`, 'main');
  };
  const refusal = (work: Promise<unknown>) =>
    work.then(
      () => null,
      (error: unknown) => (error as Error).message,
    );

  it('keeps what it could not send, and says so', async () => {
    await fill(3);
    addNew(1);
    expect(await refusal(phone.sync())).toBe('accountFull');
    expect(phone.store.pendingCount()).toBe(1);
    expect(server.rows.has('solve/new-0')).toBe(false);
  });

  it('sends the times deleted here first, even behind more than one request of new ones', async () => {
    await fill(500);
    addNew(450);
    phone.change("DELETE FROM sessions WHERE id = 'old'");
    expect(await phone.sync()).toBe(true);
    expect(phone.store.pendingCount()).toBe(0);
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
    expect(ids(web.solves())).toHaveLength(450);
    expect(server.used()).toBeLessThanOrEqual(server.room!);
  });

  it('sends the deletions even when they are not enough, but never a session out of its turn', async () => {
    await fill(3);
    addNew(450);
    phone.change("DELETE FROM sessions WHERE id = 'old'");
    server.room = server.used() - sizeOf(server.rows.get('solve/old-0')!.data) * 3;
    expect(await refusal(phone.sync())).toBe('accountFull');
    expect(server.rows.get('solve/old-0')?.deleted).toBe(true);
    expect(server.rows.get('session/old')?.deleted).toBe(false);
    expect(phone.store.pendingCount()).toBe(451);
  });
});

describe('signing in', () => {
  it('joins what both devices already had', async () => {
    phone.addSession('phone-main');
    phone.addSolve('phone-solve', 'phone-main');
    web.addSession('web-main');
    web.addSolve('web-solve', 'web-main');
    phone.signIn();
    await phone.sync();
    web.signIn();
    await web.sync();
    await phone.sync();
    expect(ids(phone.sessions())).toEqual(['phone-main', 'web-main']);
    expect(web.everything()).toEqual(phone.everything());
  });

  it("drops the app's own empty session when the account has sessions", async () => {
    phone.addSession('main');
    phone.addSolve('one', 'main');
    phone.signIn();
    await phone.sync();
    web.addSession('web-starter');
    web.signIn();
    await web.sync();
    await phone.sync();
    expect(ids(web.sessions())).toEqual(['main']);
    expect(ids(phone.sessions())).toEqual(['main']);
  });

  it("drops the app's own session too when others were created next to it", async () => {
    await startTogether();
    const tablet = createDevice('tablet', server, clock);
    tablet.addSession('tablet-starter', 'Main');
    tablet.addSession('tablet-empty', 'My practice');
    tablet.addSession('tablet-used', 'Main');
    tablet.addSolve('tablet-solve', 'tablet-used');
    tablet.addSession('tablet-renamed', 'Other');
    tablet.change(
      "UPDATE sessions SET name = 'Main', updated_at = updated_at + 1 WHERE id = 'tablet-renamed'",
    );
    tablet.signIn();
    await tablet.sync();
    await phone.sync();
    expect(ids(tablet.sessions())).toEqual([
      'main',
      'tablet-empty',
      'tablet-renamed',
      'tablet-used',
    ]);
    expect(phone.everything()).toEqual(tablet.everything());
  });

  it("keeps the app's own session if a solve was recorded in it meanwhile", async () => {
    await startTogether();
    const tablet = createDevice('tablet', server, clock);
    tablet.addSession('tablet-starter', 'Main');
    tablet.signIn();
    tablet.addSolve('tablet-solve', 'tablet-starter');
    await tablet.sync();
    expect(ids(tablet.sessions())).toEqual(['main', 'tablet-starter']);
    expect(ids(tablet.solves())).toContain('tablet-solve');
  });

  it('keeps the empty session when the account is new', async () => {
    phone.addSession('main');
    phone.signIn();
    await phone.sync();
    expect(ids(phone.sessions())).toEqual(['main']);
    expect([...server.rows.keys()]).toEqual(['session/main']);
  });

  it('wiping this device leaves the account alone', async () => {
    await startTogether();
    web.store.wipe();
    expect(web.everything()).toEqual([[], [], []]);
    expect(web.store.state()).toEqual({
      accountId: null,
      deviceId: null,
      revision: 0,
      drillsRevision: 0,
    });
    expect(web.store.pendingCount()).toBe(0);
    await phone.sync();
    expect(ids(phone.solves())).toEqual(['one', 'two']);
    web.signIn();
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
  });

  it('remembers deletions made while signed out of the same account', async () => {
    await startTogether();
    web.change("DELETE FROM solves WHERE id = 'two'");
    // Signing out and back in to the same account keeps the position.
    await web.sync();
    await phone.sync();
    expect(ids(phone.solves())).toEqual(['one']);
  });
});

describe('choosing when both sides have data', () => {
  beforeEach(async () => {
    phone.addSession('account-main');
    phone.addSolve('account-solve', 'account-main');
    phone.signIn();
    await phone.sync();
    web.addSession('web-main');
    web.addSolve('web-solve', 'web-main');
  });

  it('merging keeps both everywhere', async () => {
    web.signIn();
    await web.sync();
    await phone.sync();
    expect(ids(phone.solves())).toEqual(['account-solve', 'web-solve']);
    expect(web.everything()).toEqual(phone.everything());
  });

  it("using only the account's discards what was here, and sends none of it", async () => {
    await web.replace();
    expect(web.everything()).toEqual(phone.everything());
    expect(web.store.pendingCount()).toBe(0);
    await web.sync();
    await phone.sync();
    expect(ids(phone.solves())).toEqual(['account-solve']);
    expect([...server.rows.keys()].some((key) => key.includes('web'))).toBe(false);
  });

  it('then goes on syncing both ways', async () => {
    await web.replace();
    web.addSolve('new-solve', 'account-main');
    await web.sync();
    phone.change("UPDATE solves SET penalty = 'dnf' WHERE id = 'account-solve'");
    await phone.sync();
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
    expect(ids(web.solves())).toEqual(['account-solve', 'new-solve']);
  });

  it('changes nothing until it is chosen', () => {
    expect(ids(web.solves())).toEqual(['web-solve']);
    expect(web.store.state().accountId).toBeNull();
    expect([...server.rows.keys()]).toEqual(['session/account-main', 'solve/account-solve']);
  });

  it.each([1, 2, 3])('changes nothing if the connection drops on page %i', async (failing) => {
    for (let index = 0; index < 8; index++) phone.addSolve(`more-${index}`, 'account-main');
    await phone.sync();
    const before = web.everything();
    const { pull } = server;
    let pages = 0;
    server.pull = async (caller, after, kinds) => {
      if (++pages === failing) throw new Error('offline');
      return pull(caller, after, kinds);
    };
    await expect(web.replace()).rejects.toThrow('offline');
    expect(web.everything()).toEqual(before);
    expect(web.store.state().accountId).toBeNull();
    server.pull = pull;
    await web.replace();
    expect(web.everything()).toEqual(phone.everything());
  });

  it('changes nothing if stopped while downloading', async () => {
    const before = web.everything();
    expect(await web.replace('account', { shouldContinue: () => false })).toBe(false);
    expect(web.everything()).toEqual(before);
  });

  it('refuses if a solve was recorded after the question', async () => {
    const { version } = web.store.contents();
    web.addSolve('just-now', 'web-main');
    await expect(web.replace('account', { version })).rejects.toThrow(LocalDataChangedError);
    expect(ids(web.solves())).toEqual(['just-now', 'web-solve']);
    expect(web.store.state().accountId).toBeNull();
  });

  it('refuses if a solve was recorded while downloading', async () => {
    const { pull } = server;
    server.pull = async (caller, after, kinds) => {
      web.addSolve('just-now', 'web-main');
      return pull(caller, after, kinds);
    };
    await expect(web.replace()).rejects.toThrow(LocalDataChangedError);
    expect(ids(web.solves())).toEqual(['just-now', 'web-solve']);
  });

  it('downloads the rest if the app closed right after discarding', async () => {
    const { apply } = web.store;
    web.store.apply = async () => {
      throw new Error('app closed');
    };
    await expect(web.replace()).rejects.toThrow('app closed');
    web.store.apply = apply;
    expect(web.everything()).toEqual([[], [], []]);
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
  });

  it('empties the device when the chosen account is empty', async () => {
    server.rows.clear();
    await web.replace('another account');
    expect(web.everything()).toEqual([[], [], []]);
    expect(web.store.state().accountId).toBe('another account');
  });
});

describe('replacing the account with what is on this device', () => {
  const contents = () => {
    const live = [...server.rows.values()].filter((row) => !row.deleted);
    return {
      sessions: live.filter(({ kind }) => kind === 'session').length,
      solves: live.filter(({ kind }) => kind === 'solve').length,
      drills: live.filter(({ kind }) => kind === 'drill').length,
      revision: server.revision,
    };
  };
  const liveIds = () =>
    [...server.rows.values()]
      .filter((row) => !row.deleted)
      .map(({ id }) => id)
      .sort();

  beforeEach(async () => {
    phone.addSession('account-main');
    phone.addSession('account-other');
    for (let index = 0; index < 5; index++) phone.addSolve(`account-${index}`, 'account-main');
    phone.addSolve('account-9', 'account-other');
    phone.signIn();
    await phone.sync();
    web.addSession('web-main');
    web.addSolve('web-solve', 'web-main');
  });

  it('leaves only this device in the account and on the other devices', async () => {
    expect(await web.replaceAccount(contents())).toBe(true);
    await web.sync();
    expect(liveIds()).toEqual(['web-main', 'web-solve']);
    await phone.sync();
    expect(ids(phone.sessions())).toEqual(['web-main']);
    expect(phone.everything()).toEqual(web.everything());
    expect(phone.store.pendingCount()).toBe(0);
    const tablet = createDevice('tablet', server, clock);
    tablet.signIn();
    await tablet.sync();
    expect(tablet.everything()).toEqual(web.everything());
  });

  it('changes nothing on this device', async () => {
    const before = web.everything();
    await web.replaceAccount(contents());
    await web.sync();
    expect(web.everything()).toEqual(before);
  });

  it('then goes on syncing both ways', async () => {
    await web.replaceAccount(contents());
    await web.sync();
    await phone.sync();
    phone.addSolve('from-phone', 'web-main');
    await phone.sync();
    web.addSolve('from-web', 'web-main');
    await web.sync();
    await phone.sync();
    expect(ids(web.solves())).toEqual(['from-phone', 'from-web', 'web-solve']);
    expect(phone.everything()).toEqual(web.everything());
  });

  it("keeps this device's version of what both have, even if the account's is newer", async () => {
    web.addSession('account-main', 'Name here');
    web.addSolve('account-0', 'account-main', 1_234);
    phone.change("UPDATE sessions SET name = 'Newer in the account' WHERE id = 'account-main'");
    await phone.sync();
    await web.replaceAccount(contents());
    await web.sync();
    await phone.sync();
    expect(ids(web.sessions())).toEqual(['account-main', 'web-main']);
    expect(web.sessions()[0]!.name).toBe('Name here');
    expect(phone.everything()).toEqual(web.everything());
    expect(liveIds()).toEqual(['account-0', 'account-main', 'web-main', 'web-solve']);
  });

  it('changes nothing until it is chosen', () => {
    expect(contents()).toMatchObject({ sessions: 2, solves: 6 });
    expect(web.store.state().accountId).toBeNull();
  });

  it.each([1, 2, 3])('changes nothing if the connection drops on page %i', async (failing) => {
    const before = web.everything();
    const { pull } = server;
    let pages = 0;
    server.pull = async (caller, after, kinds) => {
      if (++pages === failing) throw new Error('offline');
      return pull(caller, after, kinds);
    };
    await expect(web.replaceAccount(contents())).rejects.toThrow('offline');
    expect(web.everything()).toEqual(before);
    expect(web.store.state().accountId).toBeNull();
    expect(contents()).toMatchObject({ sessions: 2, solves: 6 });
  });

  it('changes nothing if stopped while reading the account', async () => {
    expect(await web.replaceAccount(contents(), { shouldContinue: () => false })).toBe(false);
    expect(web.store.state().accountId).toBeNull();
    expect(contents()).toMatchObject({ sessions: 2, solves: 6 });
  });

  it.each([
    ['a solve', () => phone.addSolve('just-now', 'account-main')],
    ['a session', () => phone.addSession('just-now')],
    ['a deletion', () => phone.change("DELETE FROM solves WHERE id = 'account-9'")],
    ['an edit', () => phone.change("UPDATE sessions SET name = 'New name'")],
    [
      'one solve in place of another',
      () => {
        phone.change("DELETE FROM solves WHERE id = 'account-9'");
        phone.addSolve('just-now', 'account-main');
      },
    ],
  ])('refuses if %s reached the account after the question', async (_, act) => {
    const seen = contents();
    act();
    await phone.sync();
    const now = contents();
    await expect(web.replaceAccount(seen)).rejects.toThrow(AccountChangedError);
    expect(contents()).toEqual(now);
    expect(web.store.state().accountId).toBeNull();
    expect(web.store.contents().solves).toBe(1);
  });

  it('refuses if a solve was recorded here after the question', async () => {
    const { version } = web.store.contents();
    web.addSolve('just-now', 'web-main');
    await expect(web.replaceAccount(contents(), { version })).rejects.toThrow(
      LocalDataChangedError,
    );
    expect(web.store.state().accountId).toBeNull();
    expect(contents()).toMatchObject({ sessions: 2, solves: 6 });
  });

  it('finishes later if the app closed before sending', async () => {
    await web.replaceAccount(contents());
    expect(contents()).toMatchObject({ sessions: 2, solves: 6 });
    server.online = false;
    await expect(web.sync()).rejects.toThrow('offline');
    expect(web.store.contents()).toMatchObject({ sessions: 1, solves: 1 });
    server.online = true;
    await web.sync();
    expect(liveIds()).toEqual(['web-main', 'web-solve']);
    await phone.sync();
    expect(phone.everything()).toEqual(web.everything());
  });

  it('never deletes a solve nobody was asked about, recorded elsewhere offline', async () => {
    phone.addSolve('offline-solve', 'account-main');
    await web.replaceAccount(contents());
    await web.sync();
    await phone.sync();
    await web.sync();
    await phone.sync();
    expect(ids(phone.solves())).toEqual(['offline-solve', 'web-solve']);
    expect(ids(phone.sessions())).toEqual(['account-main', 'web-main']);
    expect(web.everything()).toEqual(phone.everything());
  });

  it('never deletes what another device sends between reading and sending', async () => {
    await web.replaceAccount(contents());
    phone.addSolve('in-between', 'account-main');
    server.beforePush = () => phone.sync();
    await web.sync();
    for (const device of [phone, web, phone, web]) await device.sync();
    expect(ids(web.solves())).toContain('in-between');
    expect(web.everything()).toEqual(phone.everything());
  });

  it('replaces an account with many rows', async () => {
    for (let index = 0; index < 900; index++) phone.addSolve(`many-${index}`, 'account-main');
    await phone.sync();
    await web.replaceAccount(contents());
    await web.sync();
    expect(liveIds()).toEqual(['web-main', 'web-solve']);
    await phone.sync();
    expect(phone.everything()).toEqual(web.everything());
  });

  it("links a device whose data was another account's", async () => {
    web.signIn('another account');
    await web.replaceAccount(contents());
    expect(web.store.state().accountId).toBe('account');
    await web.sync();
    expect(liveIds()).toEqual(['web-main', 'web-solve']);
  });

  it('can save what the account has to a file first', async () => {
    phone.change("DELETE FROM solves WHERE id = 'account-9'");
    await phone.sync();
    const backup = await backUpAccount(server, { now: () => clock.time, deviceId: 'new' });
    expect(backup!.sessions.map(({ id }) => id).sort()).toEqual(['account-main', 'account-other']);
    expect(backup!.solves.map(({ id }) => id).sort()).toEqual(
      [0, 1, 2, 3, 4].map((index) => `account-${index}`),
    );
    expect(backup!.solves[0]).toMatchObject({ sessionId: 'account-main', timeMs: 10_000 });
    expect(contents()).toMatchObject({ sessions: 2, solves: 5 });
    expect(web.store.state().accountId).toBeNull();
  });
});

describe('what to do when signing in', () => {
  const device = { sessions: 2, solves: 5, drills: 0, linkedTo: null, version: 1 };
  const nothing = { sessions: 0, solves: 0, drills: 0 };
  const something = { sessions: 1, solves: 3, drills: 0 };

  it.each([
    ['both have data', device, something, 'ask'],
    ['only the device has data', device, nothing, 'join'],
    ['only the account has data', { ...device, ...nothing }, something, 'join'],
    [
      "the device has only the app's own session",
      { ...device, sessions: 1, solves: 0 },
      something,
      'join',
    ],
    ['the device has sessions without solves', { ...device, solves: 0 }, something, 'ask'],
    ['the account has only an empty session', device, { sessions: 1, solves: 0, drills: 0 }, 'ask'],
    ['the account has only drills', device, { ...nothing, drills: 2 }, 'ask'],
    [
      'the device has only drills',
      { ...device, sessions: 1, solves: 0, drills: 2 },
      something,
      'ask',
    ],
    [
      'the device has only drills and the account has nothing',
      { ...device, sessions: 1, solves: 0, drills: 2 },
      nothing,
      'join',
    ],
    [
      'only the account has anything, and it is drills',
      { ...device, ...nothing },
      { ...nothing, drills: 2 },
      'join',
    ],
    ['neither has data', { ...device, ...nothing }, nothing, 'join'],
    ['the device is from this account', { ...device, linkedTo: 'me' }, something, 'continue'],
    ['the device is from another account', { ...device, linkedTo: 'other' }, something, 'ask'],
    [
      'it is from another account and mine is empty',
      { ...device, linkedTo: 'other' },
      nothing,
      'ask',
    ],
    [
      'it is from another account but empty',
      { ...device, ...nothing, linkedTo: 'other' },
      something,
      'join',
    ],
  ])('%s', (_, local, account, expected) => {
    expect(decideJoining('me', local, account)).toBe(expected);
  });

  it('counts what is on the device', async () => {
    phone.addSession('main');
    phone.addSolve('one', 'main');
    phone.addSolve('two', 'main');
    expect(phone.store.contents()).toMatchObject({ sessions: 1, solves: 2, linkedTo: null });
    const { version } = phone.store.contents();
    phone.change("UPDATE solves SET penalty = 'dnf' WHERE id = 'one'");
    expect(phone.store.contents().version).not.toBe(version);
    phone.signIn();
    expect(phone.store.contents().linkedTo).toBe('account');
  });
});

describe('drills', () => {
  beforeEach(async () => {
    await startTogether();
    phone.addDrill('drill-one');
    phone.addDrill('drill-two', 2_000);
    await phone.sync();
    await web.sync();
  });

  it('notes every change once', () => {
    phone.addDrill('three');
    phone.change("UPDATE drills SET turns = 8 WHERE id = 'three'");
    phone.change("DELETE FROM drills WHERE id = 'drill-one'");
    expect(phone.store.pending(10).map(({ kind, id, deleted }) => [kind, id, deleted])).toEqual([
      ['drill', 'three', false],
      ['drill', 'drill-one', true],
    ]);
    expect(phone.store.pendingCount()).toBe(2);
  });

  it('dates changes by the real clock', () => {
    phone.connection.run(
      'INSERT INTO drills (id, kind, scramble, time_ms, created_at, updated_at) ' +
        "VALUES ('now', 'cross', '', 1, 0, 0)",
    );
    const dated = () => phone.store.pending(1)[0]!.changedAt;
    expect(Math.abs(dated() - Date.now())).toBeLessThan(2_000);
    const forget = () => phone.connection.run('DELETE FROM sync_outbox');
    forget();
    phone.connection.run("UPDATE drills SET turns = 1 WHERE id = 'now'");
    expect(Math.abs(dated() - Date.now())).toBeLessThan(2_000);
    forget();
    phone.connection.run("DELETE FROM drills WHERE id = 'now'");
    expect(Math.abs(dated() - Date.now())).toBeLessThan(2_000);
  });

  it('end up the same, column by column, and nothing is left to send', async () => {
    phone.change(
      "INSERT INTO drills VALUES ('whole', 'cross', NULL, ?, 900, NULL, NULL, 6, 1, 2)",
      `F2 "aspas" 'simples' ção`,
    );
    await phone.sync();
    await web.sync();
    expect(web.drills()).toHaveLength(3);
    expect(web.everything()).toEqual(phone.everything());
    expect([phone.store.pendingCount(), web.store.pendingCount()]).toEqual([0, 0]);
    expect(phone.store.state().drillsRevision).toBe(server.revision);
  });

  it.each([
    ['added', () => web.addDrill('three')],
    ['changed', () => web.change("UPDATE drills SET turns = 5 WHERE id = 'drill-one'")],
    ['deleted', () => web.change("DELETE FROM drills WHERE id = 'drill-one'")],
  ])('%s on another device do not count as a change made here', async (_, act) => {
    act();
    await web.sync();
    const { version } = phone.store.contents();
    server.pushes = 0;
    await phone.sync();
    expect(phone.drills()).toEqual(web.drills());
    expect(phone.store.contents().version).toBe(version);
    expect(server.pushes).toBe(0);
  });

  it('keep the newest of two edits, whoever syncs first', async () => {
    phone.change("UPDATE drills SET time_ms = 1 WHERE id = 'drill-one'");
    web.change("UPDATE drills SET time_ms = 2 WHERE id = 'drill-one'");
    web.change("UPDATE drills SET time_ms = 3 WHERE id = 'drill-two'");
    phone.change("UPDATE drills SET time_ms = 4 WHERE id = 'drill-two'");
    await web.sync();
    await phone.sync();
    await web.sync();
    expect(phone.drills().map(({ timeMs }) => timeMs)).toEqual([2, 4]);
    expect(web.drills()).toEqual(phone.drills());
  });

  it.each([
    ['edit', "UPDATE drills SET time_ms = 5 WHERE id = 'drill-one'"],
    ['deletion', "DELETE FROM drills WHERE id = 'drill-one'"],
  ])('forget a change not sent that loses to a newer %s', async (_, sql) => {
    web.change("UPDATE drills SET time_ms = 4 WHERE id = 'drill-one'");
    phone.change(sql);
    await phone.sync();
    server.pushes = 0;
    await web.sync();
    expect(server.pushes).toBe(0);
    expect(web.store.pendingCount()).toBe(0);
    expect(web.drills()).toEqual(phone.drills());
  });

  it('are deleted everywhere, and come back when that is undone', async () => {
    phone.change("DELETE FROM drills WHERE id = 'drill-one'");
    await phone.sync();
    await web.sync();
    expect(ids(web.drills())).toEqual(['drill-two']);
    expect(web.store.pendingCount()).toBe(0);
    phone.addDrill('drill-one');
    await phone.sync();
    await web.sync();
    expect(ids(web.drills())).toEqual(['drill-one', 'drill-two']);
  });

  it('an edit newer than a deletion made elsewhere wins over it', async () => {
    phone.change("DELETE FROM drills WHERE id = 'drill-one'");
    web.change("UPDATE drills SET time_ms = 7 WHERE id = 'drill-one'");
    await phone.sync();
    await web.sync();
    await phone.sync();
    expect(phone.drills()[0]).toEqual({ id: 'drill-one', timeMs: 7 });
    expect(web.drills()).toEqual(phone.drills());
  });

  it('do not go with a session that is deleted', async () => {
    phone.change("DELETE FROM sessions WHERE id = 'main'");
    await phone.sync();
    await web.sync();
    expect(ids(web.drills())).toEqual(['drill-one', 'drill-two']);
  });

  it('that cannot be read are skipped', async () => {
    server.revision++;
    const bad = { ...server.rows.get('drill/drill-one')!, revision: server.revision };
    server.rows.set('drill/bad', { ...bad, id: 'bad', data: { id: 'bad', kind: 'pll' } });
    server.rows.set('drill/other', { ...bad, id: 'other' });
    await web.sync();
    expect(ids(web.drills())).toEqual(['drill-one', 'drill-two']);
  });

  it('too large for the server are cut, and stop nothing else', async () => {
    phone.change("UPDATE drills SET scramble = ? WHERE id = 'drill-one'", 'x'.repeat(900_000));
    phone.addDrill('three');
    await phone.sync();
    await web.sync();
    for (const row of server.rows.values()) {
      expect(JSON.stringify(row.data).length).toBeLessThan(64_000);
    }
    expect(ids(web.drills())).toEqual(['drill-one', 'drill-two', 'three']);
    expect(phone.store.pendingCount()).toBe(0);
  });

  it('are read only as far as fits in one read', () => {
    for (let index = 0; index < 5; index++) phone.addDrill(`large-${index}`);
    phone.change("UPDATE drills SET scramble = ? WHERE id LIKE 'large-%'", 'x'.repeat(300_000));
    expect(phone.store.pending(10)).toHaveLength(1);
  });

  it('are counted, and make a device that has only them not empty', () => {
    expect(phone.store.contents()).toMatchObject({ sessions: 1, solves: 2, drills: 2 });
    const { version } = phone.store.contents();
    phone.addDrill('three');
    expect(phone.store.contents().version).not.toBe(version);
  });

  it('are removed from this device, not from the account, when signing out with removal', async () => {
    web.store.wipe();
    expect(web.drills()).toEqual([]);
    expect(web.store.pendingCount()).toBe(0);
    await phone.sync();
    expect(ids(phone.drills())).toEqual(['drill-one', 'drill-two']);
    web.signIn();
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
  });

  it('are discarded with the rest when using only the account, and none is sent', async () => {
    const tablet = createDevice('tablet', server, clock);
    tablet.addDrill('tablet-drill');
    await tablet.replace();
    expect(tablet.everything()).toEqual(phone.everything());
    expect(tablet.store.pendingCount()).toBe(0);
    expect(tablet.store.state().drillsRevision).toBe(server.revision);
    await tablet.sync();
    expect(server.rows.has('drill/tablet-drill')).toBe(false);
  });

  it('refuse to be discarded when one was recorded after the question', async () => {
    const tablet = createDevice('tablet', server, clock);
    const { version } = tablet.store.contents();
    tablet.addDrill('just-now');
    await expect(tablet.replace('account', { version })).rejects.toThrow(LocalDataChangedError);
    expect(ids(tablet.drills())).toEqual(['just-now']);
  });

  it('are replaced in the account by those of this device, when that is chosen', async () => {
    const tablet = createDevice('tablet', server, clock);
    tablet.addDrill('tablet-drill');
    tablet.addDrill('drill-two', 9_000);
    const account = { sessions: 1, solves: 2, drills: 2, revision: server.revision };
    await expect(tablet.replaceAccount({ ...account, drills: 1 })).rejects.toThrow(
      AccountChangedError,
    );
    await tablet.replaceAccount(account);
    expect(tablet.store.state().drillsRevision).toBe(account.revision);
    await tablet.sync();
    await phone.sync();
    expect(phone.drills()).toEqual([
      { id: 'drill-two', timeMs: 9_000 },
      { id: 'tablet-drill', timeMs: 1_500 },
    ]);
    expect(phone.everything()).toEqual(tablet.everything());
  });

  it('are in the file that keeps what the account has, without the deleted ones', async () => {
    phone.change("DELETE FROM drills WHERE id = 'drill-one'");
    await phone.sync();
    const backup = await backUpAccount(server, { now: () => clock.time, deviceId: 'new' });
    expect(backup!.drills).toMatchObject([
      { id: 'drill-two', kind: 'pll', case: 'PLL Aa', timeMs: 2_000 },
    ]);
  });

  it('are all sent again when the server lost what it had', async () => {
    server.rows.clear();
    server.revision = 0;
    await web.sync();
    const tablet = createDevice('tablet', server, clock);
    tablet.signIn();
    await tablet.sync();
    expect(tablet.everything()).toEqual(web.everything());
    expect(tablet.drills()).toHaveLength(2);
  });

  it.each([
    ['another account', () => phone.store.adopt('other', 'again', [])],
    ['no account', () => phone.store.unlink()],
    ['what the account has', () => phone.store.discardAndLink('other', 'again')],
    ['nothing', () => phone.store.wipe()],
  ])('are read from the start when the device is left with %s', (_, act) => {
    expect(phone.store.state().drillsRevision).toBeGreaterThan(0);
    act();
    expect(phone.store.state()).toMatchObject({ revision: 0, drillsRevision: 0 });
  });

  it('are sent after sessions and solves when a device is linked', () => {
    phone.store.startOver('again');
    expect(phone.store.pending(10).map(({ kind }) => kind)).toEqual([
      'session',
      'solve',
      'solve',
      'drill',
      'drill',
    ]);
  });
});

describe('with a server from before drills', () => {
  beforeEach(() => {
    server.knowsDrills = false;
  });

  it('syncs the rest, keeps the drills to send, and does not insist', async () => {
    await startTogether();
    phone.addDrill('drill-one');
    phone.addSolve('three', 'main');
    server.pushes = 0;
    expect(await phone.sync()).toBe(true);
    expect(server.pushes).toBe(1);
    expect(await phone.sync()).toBe(true);
    expect(server.pushes).toBe(1);
    expect(phone.store.pending(10).map(({ id }) => id)).toEqual(['drill-one']);
    await web.sync();
    expect(ids(web.solves())).toEqual(['one', 'three', 'two']);
  });

  it('sends them once it knows them, from every device', async () => {
    await startTogether();
    phone.addDrill('from-phone');
    web.addDrill('from-web');
    web.addDrill('undone');
    web.change("DELETE FROM drills WHERE id = 'undone'");
    await phone.sync();
    await web.sync();
    server.knowsDrills = true;
    for (const device of [phone, web, phone]) await device.sync();
    expect(ids(phone.drills())).toEqual(['from-phone', 'from-web']);
    expect(web.everything()).toEqual(phone.everything());
    expect([phone.store.pendingCount(), web.store.pendingCount()]).toEqual([0, 0]);
  });

  it('sends them even after hundreds of other changes', async () => {
    await startTogether();
    for (let index = 0; index < 450; index++) phone.addDrill(`drill-${index}`);
    phone.addSolve('three', 'main');
    await phone.sync();
    await web.sync();
    expect(ids(web.solves())).toContain('three');
    expect(phone.store.pendingCount()).toBe(450);
  });

  it('brings the drills that went by while it read the account without them', async () => {
    await startTogether();
    server.knowsDrills = true;
    phone.addDrill('went-by');
    await phone.sync();
    // The web is answered as by the old server (a cache, a restore) and moves on.
    server.knowsDrills = false;
    await web.sync();
    expect(web.store.state()).toMatchObject({ revision: server.revision });
    expect(web.store.state().drillsRevision).toBeLessThan(server.revision);
    expect(web.drills()).toEqual([]);
    server.knowsDrills = true;
    await web.sync();
    expect(ids(web.drills())).toEqual(['went-by']);
    expect(web.store.state().drillsRevision).toBe(server.revision);
    // Read once: the next time there is nothing to ask for.
    const { pull } = server;
    let pulls = 0;
    server.pull = async (...request) => (pulls++, pull(...request));
    await web.sync();
    expect(pulls).toBe(1);
  });

  it('asks only for the drills that went by, not for everything again', async () => {
    await startTogether();
    server.knowsDrills = true;
    phone.addDrill('known');
    await phone.sync();
    await web.sync();
    phone.addDrill('went-by');
    await phone.sync();
    server.knowsDrills = false;
    await web.sync();
    server.knowsDrills = true;
    const { pull } = server;
    const brought: string[] = [];
    server.pull = async (...request) => {
      const page = await pull(...request);
      brought.push(...ids(page.rows));
      return page;
    };
    await web.sync();
    expect(brought).toEqual(['went-by']);
  });

  it('never sends an older edit over a drill it has not read', async () => {
    await startTogether();
    server.knowsDrills = true;
    phone.addDrill('shared');
    await phone.sync();
    await web.sync();
    server.knowsDrills = false;
    web.change("UPDATE drills SET time_ms = 1 WHERE id = 'shared'");
    server.knowsDrills = true;
    phone.change("UPDATE drills SET time_ms = 2 WHERE id = 'shared'");
    await phone.sync();
    server.knowsDrills = false;
    web.addSolve('three', 'main');
    await web.sync();
    server.knowsDrills = true;
    await web.sync();
    await phone.sync();
    expect(phone.drills()).toEqual([{ id: 'shared', timeMs: 2 }]);
    expect(web.drills()).toEqual(phone.drills());
  });

  it('is asked once each time, not again for the drills it does not know', async () => {
    await startTogether();
    const { pull } = server;
    let pulls = 0;
    server.pull = async (...request) => (pulls++, pull(...request));
    await web.sync();
    expect(pulls).toBe(1);
  });

  it('stays behind after sending too, so nothing that another sends is missed', async () => {
    await startTogether();
    web.addSolve('three', 'main');
    await web.sync();
    expect(web.store.state().revision).toBe(server.revision);
    expect(web.store.state().drillsRevision).toBe(0);
  });

  it('does not send drills when it answered for them only in the first page', async () => {
    await startTogether();
    web.addDrill('from-web');
    for (let index = 0; index < 5; index++) phone.addSolve(`more-${index}`, 'main');
    await phone.sync();
    server.knowsDrills = true;
    const { pull } = server;
    server.pull = async (...request) => {
      const page = await pull(...request);
      server.knowsDrills = false;
      return page;
    };
    expect(await web.sync()).toBe(true);
    expect(ids(web.solves())).toContain('more-4');
    expect(web.store.pendingCount()).toBe(1);
    expect(web.store.state().drillsRevision).toBe(0);
  });

  it('does not count as read what it answered for only in the last page', async () => {
    await startTogether();
    phone.addDrill('went-by');
    for (let index = 0; index < 5; index++) phone.addSolve(`more-${index}`, 'main');
    server.knowsDrills = true;
    await phone.sync();
    server.knowsDrills = false;
    const { pull } = server;
    server.pull = async (...request) => {
      const page = await pull(...request);
      server.knowsDrills = true;
      return page;
    };
    web.store.setRevision(0, true);
    await web.sync();
    expect(ids(web.solves())).toContain('more-4');
    expect(web.store.state().drillsRevision).toBe(0);
    server.pull = pull;
    await web.sync();
    expect(ids(web.drills())).toEqual(['went-by']);
  });

  it('goes on when the server forgets about drills right after answering for them', async () => {
    await startTogether();
    server.knowsDrills = true;
    phone.addDrill('went-by');
    await phone.sync();
    const { pull } = server;
    server.pull = async (caller, after, kinds) => {
      if (!kinds.includes('solve')) server.knowsDrills = false;
      return pull(caller, after, kinds);
    };
    web.store.setRevision(server.revision - 1, false);
    web.connection.run('UPDATE sync_state SET drills_revision = 0');
    expect(await web.sync()).toBe(true);
    expect(web.store.state().drillsRevision).toBe(0);
    expect(web.store.state().revision).toBe(server.revision);
  });

  it('can be stopped while it brings the drills that went by', async () => {
    await startTogether();
    server.knowsDrills = true;
    phone.addDrill('went-by');
    await phone.sync();
    web.connection.run('UPDATE sync_state SET revision = ?', [server.revision]);
    web.connection.run('UPDATE sync_state SET drills_revision = 0');
    let questions = 0;
    expect(await web.sync(() => ++questions < 2)).toBe(false);
    expect(web.drills()).toEqual([]);
    await web.sync();
    expect(ids(web.drills())).toEqual(['went-by']);
  });

  it("using only this device's keeps its drills to send, and deletes none it did not read", async () => {
    server.knowsDrills = true;
    phone.addSession('main');
    phone.addDrill('in-the-account');
    phone.signIn();
    await phone.sync();
    server.knowsDrills = false;
    web.addSession('web-main');
    web.addDrill('from-web');
    await web.replaceAccount({ sessions: 1, solves: 0, drills: 0, revision: server.revision });
    expect(web.store.state().drillsRevision).toBe(0);
    await web.sync();
    server.knowsDrills = true;
    for (const device of [web, phone, web]) await device.sync();
    expect(ids(phone.sessions())).toEqual(['web-main']);
    expect(ids(phone.drills())).toEqual(['from-web', 'in-the-account']);
    expect(web.everything()).toEqual(phone.everything());
  });

  it("using only the account's brings its drills later", async () => {
    server.knowsDrills = true;
    phone.addSession('main');
    phone.addDrill('in-the-account');
    phone.signIn();
    await phone.sync();
    server.knowsDrills = false;
    web.addDrill('from-web');
    await web.replace();
    expect(web.drills()).toEqual([]);
    expect(web.store.state().drillsRevision).toBe(0);
    server.knowsDrills = true;
    await web.sync();
    expect(ids(web.drills())).toEqual(['in-the-account']);
  });
});

describe('a database from before drills', () => {
  it('gets them without changing anything it has', async () => {
    const database = createDatabaseBeforeDrills();
    database.exec(`
      INSERT INTO sessions (id, name, pinned, created_at, updated_at) VALUES ('main', 'Main', 1, 1, 2);
      INSERT INTO solves (id, session_id, time_ms, scramble, puzzle, moves_json, created_at, updated_at)
        VALUES ('one', 'main', 10000, 'R U', '333', '{}', 3, 4);
      DELETE FROM solves;
      INSERT INTO solves (id, session_id, time_ms, scramble, puzzle, created_at, updated_at)
        VALUES ('two', 'main', 9000, 'R U', '333', 5, 6);
      UPDATE sync_state SET account_id = 'account', device_id = 'phone', revision = 41;
    `);
    const tables = ['sessions', 'solves', 'sync_outbox', 'sqlite_sequence'];
    const read = () => tables.map((table) => database.prepare(`SELECT * FROM ${table}`).all());
    const shape = () =>
      database
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE name NOT IN ('sync_state', 'drills') " +
            "AND name NOT LIKE '%drills%' ORDER BY name",
        )
        .all();
    const before = { rows: read(), shape: shape() };
    expect(before.rows[2]).toHaveLength(3);
    addDrills(database);
    expect({ rows: read(), shape: shape() }).toEqual(before);
    expect(createSyncStore(createConnection(database)).state()).toEqual({
      accountId: 'account',
      deviceId: 'phone',
      revision: 41,
      drillsRevision: 0,
    });
    expect(
      database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'drills'")
        .all()
        .map(({ name }) => name),
    ).toContain('drills_kind_case_created_idx');
  });

  it('runs one statement at a time, as the app runs it', () => {
    const database = createDatabaseBeforeDrills();
    const statements = drillsMigration.split('--> statement-breakpoint');
    for (const statement of statements) database.prepare(statement).run();
    expect(
      database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'drills'")
        .all(),
    ).toHaveLength(3);
  });

  it('is what the app runs, in this order', () => {
    expect(journal.entries.map(({ tag }) => tag)).toEqual([
      '0000_init',
      '0001_account_sync',
      '0002_drills',
    ]);
    const dates = journal.entries.map(({ when }) => when);
    expect(dates).toEqual([...dates].sort((first, second) => first - second));
    for (const [index, { tag }] of journal.entries.entries()) {
      expect(migrationsModule).toContain(`import m000${index} from './${tag}.sql'`);
    }
  });
});

it('many random changes on three devices always end up the same', async () => {
  for (let seed = 1; seed <= 25; seed++) {
    let state = seed * 2_654_435_761;
    const random = (limit: number) => {
      state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 3_266_489_917) >>> 0;
      return state % limit;
    };
    const shared = createServer(4);
    const devices = ['a', 'b', 'c'].map((name, index) =>
      createDevice(name, shared, clock, (index - 1) * 60_000),
    );
    devices.forEach((device) => device.signIn());
    let created = 0;
    for (let step = 0; step < 170; step++) {
      const device = devices[random(devices.length)]!;
      const session = device.sessions()[random(Math.max(1, device.sessions().length))];
      const solve = device.solves()[random(Math.max(1, device.solves().length))];
      const drill = device.drills()[random(Math.max(1, device.drills().length))];
      switch (random(13)) {
        case 0:
          device.addSession(`session-${created++}`);
          break;
        case 1:
        case 2:
        case 3:
          if (session) device.addSolve(`solve-${created++}`, session.id);
          break;
        case 4:
          if (solve) {
            const penalty = ['none', 'plus2', 'dnf'][random(3)]!;
            device.change('UPDATE solves SET penalty = ? WHERE id = ?', penalty, solve.id);
          }
          break;
        case 5:
          if (solve) device.change('DELETE FROM solves WHERE id = ?', solve.id);
          break;
        case 6:
          if (session && random(4) === 0)
            device.change('DELETE FROM sessions WHERE id = ?', session.id);
          break;
        case 7:
          if (session && solve)
            device.change('UPDATE solves SET session_id = ? WHERE id = ?', session.id, solve.id);
          break;
        case 8:
        case 9:
          device.addDrill(`drill-${created++}`);
          break;
        case 10:
          if (drill) device.change('UPDATE drills SET time_ms = ? WHERE id = ?', step, drill.id);
          break;
        case 11:
          if (drill) device.change('DELETE FROM drills WHERE id = ?', drill.id);
          break;
        default:
          await device.sync();
      }
    }
    for (let round = 0; round < 4; round++) for (const device of devices) await device.sync();
    expect(devices[1]!.everything(), `seed ${seed}`).toEqual(devices[0]!.everything());
    expect(devices[2]!.everything(), `seed ${seed}`).toEqual(devices[0]!.everything());
    expect(devices.map((device) => device.store.pendingCount())).toEqual([0, 0, 0]);
  }
});
