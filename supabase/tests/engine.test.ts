import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { AccountChangedError } from '../../apps/app/src/core/sync/engine';
import { createDevice, type TestDevice } from '../../apps/app/src/core/sync/testDevice';

import { createDatabase, createUser } from './database';
import { createServer } from './server';

/** The app's engine and database against the real SQL of the account's server. */
let database: PGlite;
let server: ReturnType<typeof createServer>;
const clock = { time: 0 };

beforeAll(async () => {
  database = await createDatabase();
}, 60_000);
afterAll(() => database.close());

beforeEach(async () => {
  // The server's clock can't be moved by hand: the devices' starts a little behind it.
  clock.time = Date.now() - 3_600_000;
  const { id } = await createUser(database);
  server = createServer(database, id, clock);
});

const syncAll = async (devices: TestDevice[]) => {
  for (let round = 0; round < 4; round++) for (const device of devices) await device.sync();
};

it('brings 2,000 solves and 1,200 drills to another device, column by column', async () => {
  const phone = createDevice('phone', server, clock);
  const web = createDevice('web', server, clock);
  phone.addSession('main');
  for (let index = 0; index < 2_000; index++) phone.addSolve(`solve-${index}`, 'main', index);
  for (let index = 0; index < 1_200; index++) phone.addDrill(`drill-${index}`, index);
  phone.signIn();
  await phone.sync();
  web.signIn();
  await web.sync();
  expect(web.everything()).toEqual(phone.everything());
}, 60_000);

it('sends times without a date from a device whose clock is ahead', async () => {
  // Half a second ahead: in the server's clock, a solve from 0 is from before it.
  const phone = createDevice('phone', server, clock, 500);
  const web = createDevice('web', server, clock);
  // As csTimer's import leaves them.
  phone.connection.run(
    "INSERT INTO sessions (id, name, created_at, updated_at) VALUES ('old', 'Old', 0, 0)",
  );
  phone.connection.run(
    'INSERT INTO solves (id, session_id, time_ms, scramble, puzzle, created_at, updated_at) ' +
      "VALUES ('undated', 'old', 9000, 'R U', '333', 0, 0)",
  );
  phone.addSolve('dated', 'old');
  phone.signIn();
  await phone.sync();
  expect(phone.store.pendingCount()).toBe(0);
  web.signIn();
  await web.sync();
  expect(web.everything()).toEqual(phone.everything());
}, 60_000);

it("replaces a device's data with the account's", async () => {
  const phone = createDevice('phone', server, clock);
  const web = createDevice('web', server, clock);
  phone.addSession('main');
  for (let index = 0; index < 700; index++) phone.addSolve(`solve-${index}`, 'main');
  for (let index = 0; index < 600; index++) phone.addDrill(`drill-${index}`);
  phone.signIn();
  await phone.sync();
  web.addSession('web-main');
  web.addSolve('web-solve', 'web-main');
  web.addDrill('web-drill');
  await web.replace();
  expect(web.everything()).toEqual(phone.everything());
  await syncAll([phone, web]);
  expect(phone.solves().some(({ id }) => id === 'web-solve')).toBe(false);
}, 60_000);

it('makes the account hold only what is on one device', async () => {
  const phone = createDevice('phone', server, clock);
  const web = createDevice('web', server, clock);
  phone.addSession('main');
  for (let index = 0; index < 700; index++) phone.addSolve(`solve-${index}`, 'main');
  for (let index = 0; index < 600; index++) phone.addDrill(`drill-${index}`);
  phone.signIn();
  await phone.sync();
  web.addSession('web-main');
  web.addSolve('web-solve', 'web-main');
  web.addDrill('web-drill');

  const account = await server.summary();
  const { revision } = phone.store.state();
  expect(account).toEqual({ sessions: 1, solves: 700, drills: 600, revision });
  for (const wrong of [{ revision: revision - 1 }, { drills: 0 }]) {
    await expect(web.replaceAccount({ ...account, ...wrong })).rejects.toThrow(AccountChangedError);
  }
  await web.replaceAccount(account);
  await syncAll([web, phone]);
  expect(phone.solves().map(({ id }) => id)).toEqual(['web-solve']);
  expect(phone.drills().map(({ id }) => id)).toEqual(['web-drill']);
  expect(phone.everything()).toEqual(web.everything());
}, 60_000);

it('random changes on three devices always end up the same', async () => {
  for (let seed = 1; seed <= 6; seed++) {
    let state = seed * 2_654_435_761;
    const random = (limit: number) => {
      state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 3_266_489_917) >>> 0;
      return state % limit;
    };
    const accountServer = server;
    const devices = ['a', 'b', 'c'].map((name, index) =>
      createDevice(`${name}${seed}`, accountServer, clock, (index - 1) * 60_000),
    );
    devices.forEach((device) => device.signIn());
    let created = 0;
    for (let step = 0; step < 120; step++) {
      const device = devices[random(3)]!;
      const sessions = device.sessions();
      const solves = device.solves();
      const session = sessions[random(Math.max(1, sessions.length))];
      const solve = solves[random(Math.max(1, solves.length))];
      const drills = device.drills();
      const drill = drills[random(Math.max(1, drills.length))];
      const action = random(12);
      if (action === 0) device.addSession(`session-${seed}-${created++}`);
      else if (action <= 2 && session) device.addSolve(`solve-${seed}-${created++}`, session.id);
      else if (action === 3 && solve) {
        device.change("UPDATE solves SET penalty = 'plus2' WHERE id = ?", solve.id);
      } else if (action === 4 && solve) {
        device.change('DELETE FROM solves WHERE id = ?', solve.id);
      } else if (action === 5 && session && random(4) === 0) {
        device.change('DELETE FROM sessions WHERE id = ?', session.id);
      } else if (action === 6 || action === 7) device.addDrill(`drill-${seed}-${created++}`);
      else if (action === 8 && drill) {
        device.change('UPDATE drills SET time_ms = ? WHERE id = ?', step, drill.id);
      } else if (action === 9 && drill) {
        device.change('DELETE FROM drills WHERE id = ?', drill.id);
      } else if (action >= 10) await device.sync();
    }
    await syncAll(devices);
    expect(devices[1]!.everything(), `seed ${seed}`).toEqual(devices[0]!.everything());
    expect(devices[2]!.everything(), `seed ${seed}`).toEqual(devices[0]!.everything());
    expect(devices.map((device) => device.store.pendingCount())).toEqual([0, 0, 0]);
  }
}, 60_000);
