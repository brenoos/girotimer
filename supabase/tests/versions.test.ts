import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { decideJoining } from '../../apps/app/src/core/sync/joining';
import { ASK_AGAIN_MS } from '../../apps/app/src/core/sync/requests';
import { createDevice } from '../../apps/app/src/core/sync/testDevice';

import { createDeviceBeforeDrills } from './beforeDrills/device';
import { decideJoining as decideJoiningBefore } from './beforeDrills/joining';
import { addDrills, createDatabase, createUser } from './database';
import { createServer, createServerBeforeDrills } from './server';

/**
 * Apps and servers from before and after drills, mixed: the app of before
 * drills (kept in beforeDrills), today's, and the real SQL of both.
 */
let database: PGlite;
let account: string;
/** How each app calls the server. */
let before: ReturnType<typeof createServerBeforeDrills>;
let now: ReturnType<typeof createServer>;
const clock = { time: 0 };

async function createAccount() {
  // The server's clock can't be moved by hand: the devices' starts a little behind it.
  clock.time = Date.now() - 24 * 3_600_000;
  account = (await createUser(database)).id;
  before = createServerBeforeDrills(database, account, clock);
  now = createServer(database, account, clock);
}

async function start(withDrills: boolean) {
  if (database) await database.close();
  database = await createDatabase({ withDrills });
  await createAccount();
}
afterAll(() => database.close());

const upgradeServer = async () => {
  await addDrills(database);
  clock.time += ASK_AGAIN_MS;
};
const ids = (rows: { id: string }[]) => rows.map(({ id }) => id);
const oldPhone = (name = 'old') => createDeviceBeforeDrills(name, before, clock);
const newPhone = (name = 'new') => createDevice(name, now, clock);
const given = () => [...new Set(before.given.map(({ kind }) => kind))].sort();

describe('an old app with a new server', () => {
  beforeAll(() => start(true), 60_000);
  beforeEach(createAccount);

  it('syncs with a new app, both ways, without ever getting a drill', async () => {
    const older = oldPhone();
    const newer = newPhone();
    older.addSession('main');
    older.addSolve('from-old', 'main');
    older.signIn();
    newer.signIn();
    await older.sync();
    await newer.sync();
    newer.addDrill('drill');
    newer.addSolve('from-new', 'main');
    await newer.sync();
    older.addSolve('from-old-later', 'main');
    await older.sync();
    await newer.sync();
    expect(ids(older.solves())).toEqual(['from-new', 'from-old', 'from-old-later']);
    expect(newer.everything().slice(0, 2)).toEqual(older.everything());
    expect(ids(newer.drills())).toEqual(['drill']);
    expect(given()).toEqual(['solve']);
    expect(older.store.state().revision).toBe(newer.store.state().revision);
  });

  it('settles after one pull when others only sent drills', async () => {
    const older = oldPhone();
    const newer = newPhone();
    older.addSession('main');
    older.signIn();
    await older.sync();
    newer.signIn();
    await newer.sync();
    for (let round = 0; round < 3; round++) {
      newer.addDrill(`drill-${round}`);
      await newer.sync();
    }
    older.addSolve('one', 'main');
    let pulls = 0;
    const { pull } = before;
    before.pull = async (...request) => (pulls++, pull(...request));
    await older.sync();
    expect(pulls).toBe(1);
    expect(older.store.pendingCount()).toBe(0);
    expect(older.store.state().revision).toBe(newer.store.state().revision + 1);
  });

  it('gets everything through pages cut among many drills', async () => {
    const older = oldPhone();
    const newer = newPhone();
    newer.addSession('main');
    for (let index = 0; index < 1_300; index++) {
      newer.addDrill(`drill-${index}`);
      if (index % 2) newer.addSolve(`solve-${index}`, 'main');
    }
    newer.signIn();
    await newer.sync();
    older.signIn();
    await older.sync();
    expect(older.solves()).toHaveLength(650);
    expect(newer.everything().slice(0, 2)).toEqual(older.everything());
    expect(given()).toEqual(['session', 'solve']);
  }, 60_000);

  it('gets the drills it missed once it is updated, whatever it had read', async () => {
    const older = oldPhone();
    const newer = newPhone();
    newer.addSession('main');
    newer.addDrill('early');
    newer.signIn();
    await newer.sync();
    older.signIn();
    await older.sync();
    newer.addDrill('late');
    await newer.sync();
    older.addSolve('unsent', 'main');
    const { revision } = newer.store.state();
    const updated = older.update(now);
    updated.addDrill('from-updated');
    expect(updated.store.state()).toMatchObject({ drillsRevision: 0 });
    await updated.sync();
    expect(ids(updated.drills())).toEqual(['early', 'from-updated', 'late']);
    expect(updated.store.state().drillsRevision).toBe(updated.store.state().revision);
    expect(updated.store.state().revision).toBeGreaterThan(revision);
    await newer.sync();
    expect(newer.everything()).toEqual(updated.everything());
  });

  it("using only its data leaves the account's drills, which nobody was asked about", async () => {
    const newer = newPhone();
    newer.addSession('main');
    newer.addSolve('one', 'main');
    newer.addDrill('drill');
    newer.signIn();
    await newer.sync();
    const older = oldPhone();
    older.addSession('old-main');
    older.addSolve('old-one', 'old-main');
    const seen = await before.summary();
    expect(seen).toEqual({ sessions: 1, solves: 1, revision: 1 });
    await older.replaceAccount(seen);
    await older.sync();
    await newer.sync();
    expect(ids(newer.solves())).toEqual(['old-one']);
    expect(ids(newer.drills())).toEqual(['drill']);
    expect(await now.summary()).toMatchObject({ sessions: 1, solves: 1, drills: 1 });
    const updated = older.update(now);
    await updated.sync();
    expect(updated.everything()).toEqual(newer.everything());
  });

  it("using only the account's brings what it knows, and the drills when updated", async () => {
    const newer = newPhone();
    newer.addSession('main');
    newer.addDrill('drill');
    newer.signIn();
    await newer.sync();
    const older = oldPhone();
    older.addSession('old-main');
    await older.replace();
    expect(ids(older.sessions())).toEqual(['main']);
    const updated = older.update(now);
    await updated.sync();
    expect(updated.everything()).toEqual(newer.everything());
  });

  it('joins an account that has only drills as an empty one, and deletes none', async () => {
    const newer = newPhone();
    newer.addDrill('drill');
    newer.signIn();
    await newer.sync();
    const older = oldPhone();
    older.addSession('main');
    older.addSolve('one', 'main');
    const summary = await before.summary();
    expect(decideJoiningBefore('account', older.store.contents(), summary)).toBe('join');
    older.signIn();
    await older.sync();
    await newer.sync();
    expect(ids(newer.drills())).toEqual(['drill']);
    expect(ids(newer.solves())).toEqual(['one']);
    // Today's app asks.
    const local = { ...older.store.contents(), linkedTo: null, drills: 0 };
    expect(decideJoining('account', local, await now.summary())).toBe('ask');
  });

  it('starts over and sends it all again when the server lost what it had', async () => {
    const older = oldPhone();
    older.addSession('main');
    older.signIn();
    await older.sync();
    await database.exec('delete from sync.rows; delete from sync.accounts');
    await older.sync();
    const newer = newPhone();
    newer.signIn();
    await newer.sync();
    expect(ids(newer.sessions())).toEqual(['main']);
  });
});

describe('a new app with an old server', () => {
  beforeEach(() => start(false), 60_000);

  it('syncs sessions and solves, and keeps its drills to send', async () => {
    const first = newPhone('first');
    const second = newPhone('second');
    first.addSession('main');
    first.addSolve('one', 'main');
    first.addDrill('drill');
    first.signIn();
    second.signIn();
    expect(await first.sync()).toBe(true);
    expect(await second.sync()).toBe(true);
    expect(ids(second.solves())).toEqual(['one']);
    expect(first.store.pending(10).map(({ id }) => id)).toEqual(['drill']);
    second.change("DELETE FROM solves WHERE id = 'one'");
    await second.sync();
    expect(await first.sync()).toBe(true);
    expect(first.solves()).toEqual([]);
    expect(await now.summary()).toMatchObject({ sessions: 1, solves: 0, drills: 0 });
  });

  it('sends nothing at all when there are only drills to send', async () => {
    const newer = newPhone();
    newer.addSession('main');
    newer.signIn();
    await newer.sync();
    const { revision } = newer.store.state();
    newer.addDrill('drill');
    for (let round = 0; round < 3; round++) expect(await newer.sync()).toBe(true);
    expect(newer.store.state().revision).toBe(revision);
    expect((await before.summary()).revision).toBe(revision);
  });

  it('chooses between the two sides as always', async () => {
    const other = newPhone('other');
    other.addSession('main');
    other.addSolve('one', 'main');
    other.signIn();
    await other.sync();
    const replacing = newPhone('replacing');
    replacing.addSession('mine');
    replacing.addDrill('drill');
    const summary = await now.summary();
    expect(summary).toEqual({ sessions: 1, solves: 1, drills: 0, revision: 1 });
    await replacing.replaceAccount(summary);
    await replacing.sync();
    await other.sync();
    expect(ids(other.sessions())).toEqual(['mine']);
    expect(ids(replacing.drills())).toEqual(['drill']);
    expect(replacing.store.pendingCount()).toBe(1);
  });

  it('works together with an old app', async () => {
    const older = oldPhone();
    const newer = newPhone();
    older.addSession('main');
    older.signIn();
    await older.sync();
    newer.signIn();
    await newer.sync();
    newer.addSolve('one', 'main');
    newer.addDrill('drill');
    await newer.sync();
    await older.sync();
    expect(newer.everything().slice(0, 2)).toEqual(older.everything());
  });

  it('sends its drills once the server is updated, and nothing is lost on the way', async () => {
    const first = newPhone('first');
    const second = newPhone('second');
    const older = oldPhone();
    first.addSession('main');
    for (const device of [first, second]) {
      device.signIn();
      await device.sync();
    }
    older.signIn();
    await older.sync();
    first.addDrill('from-first');
    second.addDrill('from-second');
    second.addSolve('one', 'main');
    for (const device of [first, second, older]) await device.sync();
    await upgradeServer();
    for (const device of [first, second, older, first]) await device.sync();
    expect(ids(first.drills())).toEqual(['from-first', 'from-second']);
    expect(second.everything()).toEqual(first.everything());
    expect(first.everything().slice(0, 2)).toEqual(older.everything());
    expect(first.store.pendingCount() + second.store.pendingCount()).toBe(0);
    expect(given()).toEqual(['session', 'solve']);
  });

  it('notices in between that the server was updated, and misses no drill of the others', async () => {
    const early = newPhone('early');
    early.addSession('main');
    early.signIn();
    await early.sync();
    await addDrills(database);
    // Another one asks right away; this one still thinks the server is old.
    const late = createDevice('late', createServer(database, account, clock), clock);
    late.signIn();
    late.addDrill('late');
    await late.sync();
    await early.sync();
    expect(early.store.state().revision).toBe(late.store.state().revision);
    expect(early.drills()).toEqual([]);
    clock.time += ASK_AGAIN_MS;
    await early.sync();
    expect(ids(early.drills())).toEqual(['late']);
  });

  it('asks again before deleting drills that nobody was told about', async () => {
    const other = newPhone('other');
    other.addSession('main');
    other.signIn();
    other.addDrill('drill');
    await other.sync();
    await addDrills(database);
    const fresh = createServer(database, account, clock);
    const updated = createDevice('updated', fresh, clock);
    updated.signIn();
    updated.addDrill('another');
    await updated.sync();
    // Asked while it still thought the server was old: it counted none.
    const seen = await now.summary();
    expect(seen.drills).toBe(0);
    clock.time += ASK_AGAIN_MS;
    const replacing = newPhone('replacing');
    replacing.addSession('mine');
    await expect(replacing.replaceAccount(seen)).rejects.toThrow();
    expect(await now.summary()).toMatchObject({ sessions: 1, drills: 1 });
    await replacing.replaceAccount(await now.summary());
    await replacing.sync();
    expect(await now.summary()).toMatchObject({ sessions: 1, drills: 0 });
  });

  it('starts over with a server restored from before it knew drills, and back', async () => {
    const newer = newPhone();
    newer.addSession('main');
    newer.addDrill('drill');
    await addDrills(database);
    newer.signIn();
    await newer.sync();
    expect(newer.store.pendingCount()).toBe(0);
    const kept = clock.time;
    await start(false);
    clock.time = kept;
    const restored = createServer(database, account, clock);
    const again = createDevice('again', restored, clock, 0, newer.database);
    expect(await again.sync()).toBe(true);
    expect(await restored.summary()).toMatchObject({ sessions: 1, drills: 0 });
    expect(again.store.pending(10).map(({ id }) => id)).toEqual(['drill']);
    await upgradeServer();
    await again.sync();
    expect(await restored.summary()).toMatchObject({ sessions: 1, drills: 1 });
  }, 60_000);
});

it('random changes on old, updated and new apps end up the same, with the server updated halfway', async () => {
  for (let seed = 1; seed <= 5; seed++) {
    await start(false);
    let state = seed * 2_654_435_761;
    const random = (limit: number) => {
      state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 3_266_489_917) >>> 0;
      return state % limit;
    };
    const staysOld = oldPhone('stays-old');
    const updates = oldPhone('updates');
    let updated: ReturnType<typeof updates.update> | null = null;
    // Each app has its own memory of whether the server knows drills.
    const alone = () => createServer(database, account, clock);
    const newer = [0, 1].map((index) =>
      createDevice(`new-${index}`, alone(), clock, (index * 2 - 1) * 30_000),
    );
    for (const device of [staysOld, updates, ...newer]) device.signIn();
    let created = 0;
    const STEPS = 160;
    for (let step = 0; step < STEPS; step++) {
      if (step === STEPS / 2) await addDrills(database);
      // Before the server or after it, depending on the seed.
      if (step === 40 + seed * 15) updated = updates.update(alone());
      // Enough for who was told that the server doesn't know drills to ask again.
      if (random(12) === 0) clock.time += ASK_AGAIN_MS / 2;
      const device = [staysOld, updated ?? updates, ...newer][random(4)]!;
      const session = device.sessions()[random(Math.max(1, device.sessions().length))];
      const solve = device.solves()[random(Math.max(1, device.solves().length))];
      const drills = 'drills' in device ? device.drills() : [];
      const drill = drills[random(Math.max(1, drills.length))];
      const action = random(12);
      if (action === 0) device.addSession(`session-${created++}`);
      else if (action <= 2 && session) device.addSolve(`solve-${created++}`, session.id);
      else if (action === 3 && solve) {
        device.change("UPDATE solves SET penalty = 'dnf' WHERE id = ?", solve.id);
      } else if (action === 4 && solve) {
        device.change('DELETE FROM solves WHERE id = ?', solve.id);
      } else if (action === 5 && session && random(5) === 0) {
        device.change('DELETE FROM sessions WHERE id = ?', session.id);
      } else if (action <= 7 && 'addDrill' in device) device.addDrill(`drill-${created++}`);
      else if (action === 8 && drill) {
        device.change('UPDATE drills SET time_ms = ? WHERE id = ?', step, drill.id);
      } else if (action === 9 && drill) {
        device.change('DELETE FROM drills WHERE id = ?', drill.id);
      } else if (action >= 10) expect(await device.sync()).toBe(true);
    }
    clock.time += ASK_AGAIN_MS;
    const last = [staysOld, updated!, ...newer];
    for (let round = 0; round < 4; round++) for (const device of last) await device.sync();
    const [first, second] = newer;
    expect(second!.everything(), `seed ${seed}`).toEqual(first!.everything());
    expect(updated!.everything(), `seed ${seed}`).toEqual(first!.everything());
    expect(staysOld.everything(), `seed ${seed}`).toEqual(first!.everything().slice(0, 2));
    expect(first!.drills().length).toBeGreaterThan(0);
    expect(last.map((device) => device.store.pendingCount())).toEqual([0, 0, 0, 0]);
    expect(given()).not.toContain('drill');
  }
}, 120_000);
