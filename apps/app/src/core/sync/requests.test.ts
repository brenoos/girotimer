import { beforeEach, describe, expect, it } from 'vitest';

import { ASK_AGAIN_MS, createSyncServer, MissingFunctionError, type Call } from './requests';
import { SYNC_KINDS } from './types';

const clock = { time: 0 };
const caller = { deviceId: 'phone', revision: 7 };
let knowsDrills: boolean;
let failure: Error | null;
let calls: [string, object][];

const call = (async (name: string, parameters: object = {}) => {
  calls.push([name, parameters]);
  if (failure) throw failure;
  if ('kinds' in parameters && !knowsDrills) throw new MissingFunctionError(name);
  if (name === 'sync_summary') {
    return { sessions: 2, solves: 30, ...('kinds' in parameters ? { drills: 4 } : {}) };
  }
  return { rows: [], now: 0, next: null, revision: 9 };
}) as Call;

const create = () => createSyncServer(call, () => clock.time);
const asked = () => calls.map(([name, parameters]) => [name, 'kinds' in parameters]);

beforeEach(() => {
  clock.time = 1_800_000_000_000;
  knowsDrills = true;
  failure = null;
  calls = [];
});

describe('a server that knows drills', () => {
  it('is asked for the kinds', async () => {
    await create().pull(caller, 'after', ['drill']);
    expect(calls).toEqual([
      ['sync_pull', { device_id: 'phone', since: 7, after: 'after', kinds: ['drill'] }],
    ]);
  });

  it('is sent the rows as always', async () => {
    await create().push(caller, []);
    expect(calls).toEqual([['sync_push', { device_id: 'phone', since: 7, changes: [] }]]);
  });

  it('counts drills too', async () => {
    expect(await create().summary()).toEqual({ sessions: 2, solves: 30, drills: 4, revision: 9 });
    expect(asked()).toEqual([
      ['sync_pull', true],
      ['sync_summary', true],
    ]);
    // A revision nothing can be after: only the number comes.
    expect(calls[0]![1]).toMatchObject({ since: Number.MAX_SAFE_INTEGER, kinds: SYNC_KINDS });
  });
});

describe('a server from before drills', () => {
  beforeEach(() => {
    knowsDrills = false;
  });

  it('is asked the way it knows, with the very same parameters as before', async () => {
    await create().pull(caller, null, SYNC_KINDS);
    expect(calls[1]).toEqual(['sync_pull', { device_id: 'phone', since: 7, after: null }]);
  });

  it('has no drills to count', async () => {
    expect(await create().summary()).toEqual({ sessions: 2, solves: 30, drills: 0, revision: 9 });
    expect(calls.at(-1)).toEqual(['sync_summary', {}]);
  });

  it('is not asked about drills every time, but again after a while', async () => {
    const server = create();
    const pull = () => server.pull(caller, null, SYNC_KINDS);
    await pull();
    clock.time += ASK_AGAIN_MS - 1;
    await pull();
    expect(asked().map(([, kinds]) => kinds)).toEqual([true, false, false]);
    clock.time += 1;
    await pull();
    expect(asked().map(([, kinds]) => kinds)).toEqual([true, false, false, true, false]);
  });

  it('is asked again soon if the clock went back', async () => {
    const server = create();
    await server.pull(caller, null, SYNC_KINDS);
    clock.time -= 1;
    knowsDrills = true;
    calls = [];
    await server.pull(caller, null, SYNC_KINDS);
    expect(asked()).toEqual([['sync_pull', true]]);
  });

  it('is asked every time once it learned', async () => {
    const server = create();
    await server.pull(caller, null, SYNC_KINDS);
    clock.time += ASK_AGAIN_MS;
    knowsDrills = true;
    await server.pull(caller, null, SYNC_KINDS);
    // Even if the clock goes back to when it didn't know.
    clock.time -= ASK_AGAIN_MS / 2;
    calls = [];
    await server.pull(caller, null, SYNC_KINDS);
    expect(asked()).toEqual([['sync_pull', true]]);
  });
});

it('passes on any other failure, without taking it for an old server', async () => {
  const server = create();
  failure = new Error('offline');
  await expect(server.pull(caller, null, SYNC_KINDS)).rejects.toThrow('offline');
  expect(calls).toHaveLength(1);
  failure = null;
  await server.pull(caller, null, SYNC_KINDS);
  expect(asked().at(-1)).toEqual(['sync_pull', true]);
});

it('fails when the server has no such function at all', async () => {
  failure = new MissingFunctionError('sync_pull');
  await expect(create().pull(caller, null, SYNC_KINDS)).rejects.toThrow(MissingFunctionError);
});
