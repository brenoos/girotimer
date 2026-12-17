// The fixtures are real cubes recorded by the author of smartcube-web-bluetooth
// (poliva/smartcube-web-bluetooth, MIT), cut down to the packets and to what was
// read in them. Two generations: 2 (GAN12 ui, GAN12 ui FreePlay, GAN356 i Carry)
// and 4 (GAN16 ui, GAN i4). There is none of generation 3.
import { describe, expect, it } from 'vitest';

import {
  applied,
  inverted,
  isFacelets,
  parseMoves,
  SOLVED,
  turned,
  type Move,
} from '../cube/state';
import gan12ui from './fixtures/gan12ui.json';
import gan12uiFreePlay from './fixtures/gan12uiFreePlay.json';
import gan16ui from './fixtures/gan16ui.json';
import gani4 from './fixtures/gani4.json';
import ganic from './fixtures/ganic.json';
import { GAN_COMPANY_IDS, ganAddress, ganProtocols, isGanCubeName } from './gan';
import { bitsOf, littleEndian, textOf, writeBits } from './ganBits';
import { createGanCipher } from './ganCipher';
import { readGanState, writeGanState } from './ganFacelets';
import { createGanMoveQueue, type Outcome } from './ganMoveQueue';
import {
  createSimulatedGanCube,
  GAN_SIMULATED_ADDRESS,
  ganBatteryPacket,
  ganHardwarePacket,
  ganMovePacket,
  ganOrientationPacket,
  ganStatePacket,
} from './ganSimulated';
import {
  createTestCube2,
  createTestCube3Or4,
  orientationPayload,
  packetOf,
  seeded,
  TEST_ADDRESS,
  type TestCube,
} from './ganTestCube';
import type { CubeSession, Packet, SmartCubeEvent } from './types';

type MoveEvent = Extract<SmartCubeEvent, { kind: 'move' }>;

const CAPTURES = [gan12ui, gan12uiFreePlay, ganic, gan16ui, gani4];
const GENERATIONS = [2, 3, 4] as const;

const fromHex = (hex: string) => Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
const moves = (text: string): Move[] => parseMoves(text)!;
const protocolOf = (generation: number) => ganProtocols[generation - 2]!;
const opened = (generation: number, address: readonly number[] = TEST_ADDRESS) =>
  protocolOf(generation).open(address, 'GAN');
const readAll = (session: CubeSession, packets: readonly Packet[]) =>
  packets.flatMap((packet) => session.receive(packet).events);
const movesIn = (events: readonly SmartCubeEvent[]) =>
  events.filter((event): event is MoveEvent => event.kind === 'move');
const textIn = (events: readonly SmartCubeEvent[]) =>
  movesIn(events)
    .map(({ move }) => move)
    .join(' ');
const statesIn = (events: readonly SmartCubeEvent[]) =>
  events.flatMap((event) => (event.kind === 'state' ? [event.facelets] : []));

/** A session and a cube that answers it, until nobody has anything else to say. */
function talking(cube: TestCube, session: CubeSession) {
  const events: SmartCubeEvent[] = [];
  function hear(packets: readonly Packet[]) {
    const queue = [...packets];
    for (let packet = queue.shift(); packet !== undefined; packet = queue.shift()) {
      const received = session.receive(packet);
      events.push(...received.events);
      queue.push(...received.send.flatMap((command) => cube.answer(command)));
    }
  }
  const write = (commands: readonly Packet[]) =>
    commands.forEach((command) => hear(cube.answer(command)));
  return { events, hear, write };
}

const testCube = (generation: 2 | 3 | 4, options: { serial?: number } = {}) =>
  generation === 2 ? createTestCube2(options) : createTestCube3Or4(generation, options);

/** A cube already connected, its first state read. */
function connected(generation: 2 | 3 | 4, options: { serial?: number } = {}) {
  const cube = testCube(generation, options);
  const session = opened(generation);
  const link = talking(cube, session);
  link.write(session.start());
  link.events.length = 0;
  cube.asked.length = 0;
  return { cube, session, ...link };
}

const QUARTERS = moves("U U' R R' F F' D D' L L' B B'");

describe('recorded GAN cubes', () => {
  describe.each(CAPTURES)('$name', (capture) => {
    const packets = capture.packets.map(fromHex);
    const replay = () => {
      const session = opened(capture.generation, capture.address);
      return packets.map((packet) => session.receive(packet));
    };

    it('reads every packet', () => {
      expect(replay().filter(({ valid }) => !valid)).toEqual([]);
    });

    it('has moves that lead from each state it reports to the next', () => {
      let facelets: string | null = null;
      let states = 0;
      let turns = 0;
      for (const event of replay().flatMap(({ events }) => events)) {
        if (event.kind === 'move') {
          expect(facelets).not.toBeNull();
          facelets = turned(facelets!, event.move);
          turns += 1;
        } else if (event.kind === 'state') {
          expect(isFacelets(event.facelets)).toBe(true);
          if (facelets !== null) expect(event.facelets).toBe(facelets);
          facelets = event.facelets;
          states += 1;
        }
      }
      expect(states).toBeGreaterThanOrEqual(2);
      expect(turns).toBeGreaterThanOrEqual(8);
      expect(facelets).toBe(SOLVED);
    });

    it('reads the moves and their times as the recorder did', () => {
      const turns = movesIn(replay().flatMap(({ events }) => events));
      expect(turns.map(({ move, cubeMs }) => `${move}@${cubeMs}`).join(' ')).toBe(capture.turns);
      turns.slice(1).forEach(({ cubeMs }, index) => {
        expect(cubeMs!).toBeGreaterThan(turns[index]!.cubeMs!);
      });
    });

    it('reads the battery and what cube it is', () => {
      const events = replay().flatMap((received) => received.events);
      const batteries = events.flatMap((event) => (event.kind === 'battery' ? event.percent : []));
      expect(batteries).toEqual(capture.batteries);
      for (const percent of batteries) {
        expect(percent).toBeGreaterThanOrEqual(0);
        expect(percent).toBeLessThanOrEqual(100);
      }
      expect(events).toContainEqual({ kind: 'hardware', ...capture.hardware });
    });

    it('reads the orientation when it has one', () => {
      const turns = replay().flatMap(({ events }) =>
        events.flatMap((event) => (event.kind === 'orientation' ? [event.quaternion] : [])),
      );
      expect(turns.length > 100).toBe(capture.hardware.gyroscope);
      for (const { w, x, y, z } of turns) {
        expect(Math.abs(Math.hypot(w, x, y, z) - 1)).toBeLessThan(0.001);
      }
    });

    it('asks for nothing when nothing was lost', () => {
      const asked = replay().flatMap(({ send }) => send);
      expect(asked).toEqual([]);
    });

    it('makes no sense of it with another address', () => {
      const random = seeded(capture.packets.length);
      for (let attempt = 0; attempt < 8; attempt++) {
        const address = capture.address.map(() => Math.floor(random() * 256));
        const session = opened(capture.generation, address);
        const understood = packets.filter((packet) => session.receive(packet).valid);
        expect(understood.length).toBeLessThan(packets.length * 0.05);
      }
      // One byte of it is enough, whichever it is.
      capture.address.forEach((byte, index) => {
        const address = capture.address.with(index, (byte + 1) % 255);
        const session = opened(capture.generation, address);
        const understood = packets.filter((packet) => session.receive(packet).valid);
        expect(understood.length).toBeLessThan(packets.length * 0.05);
      });
    });

    it('writes the commands the recorder wrote', () => {
      const session = opened(capture.generation, capture.address);
      const [state, hardware] = session.start();
      const known = [state!, hardware!, ...session.request('state'), ...session.request('battery')];
      const written = new Set(capture.written);
      expect(new Set(known.map((packet) => Buffer.from(packet).toString('hex')))).toEqual(written);
    });

    it('never takes a damaged packet for a turn', () => {
      const random = seeded(7);
      const session = opened(capture.generation, capture.address);
      const turns: Move[] = [];
      for (const packet of packets) {
        const damaged = [...packet];
        damaged[Math.floor(random() * damaged.length)]! ^= 1 << Math.floor(random() * 8);
        const noise = session.receive(damaged);
        expect(noise.events.filter(({ kind }) => kind === 'move' || kind === 'state')).toEqual([]);
        turns.push(...movesIn(session.receive(packet).events).map(({ move }) => move));
      }
      const expected = capture.turns.split(' ').map((turn) => turn.split('@')[0]);
      expect(turns).toEqual(expected);
    });

    it('reads a packet that comes twice once', () => {
      const session = opened(capture.generation, capture.address);
      const turns = movesIn(
        readAll(
          session,
          packets.flatMap((packet) => [packet, packet]),
        ),
      );
      expect(turns.map(({ move, cubeMs }) => `${move}@${cubeMs}`).join(' ')).toBe(capture.turns);
    });
  });

  it('reads the state of a cube that isn’t solved', () => {
    const session = opened(4, gani4.address);
    const states = statesIn(readAll(session, gani4.packets.map(fromHex)));
    expect(states).toContain(applied(SOLVED, moves('R U')));
    expect(states).toContain(applied(SOLVED, moves("R U R' U' R' F R R U' R' U' R")));
  });

  it('recovers the turns of up to six lost packets in generation 2', () => {
    for (const capture of [gan12ui, gan12uiFreePlay, ganic]) {
      const packets = capture.packets.map(fromHex);
      const { decrypt } = createGanCipher(capture.address);
      const isTurn = packets.map((packet) => decrypt(packet)[0]! >> 4 === 2);
      for (let lost = 1; lost <= 6; lost++) {
        let seen = 0;
        // Of every `lost + 1` packets of turns, only the last arrives; the final one always does.
        const arrived = packets.filter((_, index) => {
          if (!isTurn[index]) return true;
          seen += 1;
          return seen % (lost + 1) === 0 || seen === 30;
        });
        const session = opened(2, capture.address);
        const turns = movesIn(readAll(session, arrived));
        const text = turns.map(({ move, cubeMs }) => `${move}@${cubeMs}`).join(' ');
        // Even the times are there: each packet has those of its seven turns.
        expect(text).toBe(capture.turns);
      }
    }
  });

  it('asks for the turns of lost packets in generation 4 and puts them in their place', () => {
    const capture = gani4;
    const { decrypt, encrypt } = createGanCipher(capture.address);
    const packets = capture.packets.map(fromHex);
    const plains = packets.map(decrypt);
    const serialOf = (plain: number[]) => (plain[0] === 0x01 ? plain[6]! : null);
    const turns = new Map(plains.map((plain) => [serialOf(plain), plain[8]!] as const));
    const history = (command: number[]) => {
      const [code, length, start, , count] = decrypt(command) as [
        number,
        number,
        number,
        0,
        number,
      ];
      expect([code, length]).toEqual([0xd1, 0x04]);
      const nibbles = Array.from({ length: count }, (_, index) => {
        const turn = turns.get(start - index) ?? 0;
        return [2, 32, 8, 1, 16, 4].findIndex((bit) => bit === (turn & 0x3f)) >= 0
          ? new Map([
              [2, 1],
              [32, 5],
              [8, 3],
              [1, 0],
              [16, 4],
              [4, 2],
            ]).get(turn & 0x3f)! *
              2 +
              (turn >> 6)
          : 0;
      });
      const bytes = [start];
      for (let index = 0; index < nibbles.length; index += 2) {
        bytes.push(nibbles[index]! * 16 + nibbles[index + 1]!);
      }
      return packetOf(4, capture.address, 0xd1, bytes);
    };
    const session = opened(4, capture.address);
    const random = seeded(3);
    const expected = capture.turns.split(' ').map((turn) => turn.split('@'));
    const events: SmartCubeEvent[] = [];
    let lost = 0;
    packets.forEach((packet, index) => {
      if (serialOf(plains[index]!) !== null && random() < 0.4) {
        lost += 1;
        return;
      }
      const received = session.receive(packet);
      events.push(...received.events);
      for (const command of received.send) {
        const answer = session.receive(history(command));
        expect(answer).toMatchObject({ valid: true, send: [] });
        events.push(...answer.events);
      }
    });
    expect(encrypt(plains[0]!)).toEqual(packets[0]);
    expect(lost).toBeGreaterThan(5);
    const read = movesIn(events);
    expect(read.map(({ move }) => move)).toEqual(expected.map(([move]) => move));
    expect(read.filter(({ cubeMs }) => cubeMs === null)).toHaveLength(lost);
    read.forEach(({ cubeMs }, index) => {
      if (cubeMs !== null) expect(cubeMs).toBe(Number(expected[index]![1]));
    });
  });
});

describe('the encryption of GAN cubes', () => {
  const cipher = createGanCipher([0x01, 0x02, 0x03, 0x04, 0x05, 0x06]);

  it('gives back what was encrypted, whatever its length', () => {
    for (let length = 16; length <= 32; length++) {
      const plain = Array.from({ length }, (_, index) => (index * 37) & 0xff);
      const packet = cipher.encrypt(plain);
      expect(packet).toHaveLength(length);
      expect(packet).not.toEqual(plain);
      expect(cipher.decrypt(packet)).toEqual(plain);
    }
  });

  it('needs the six bytes of the address', () => {
    expect(() => createGanCipher([])).toThrow();
    expect(() => opened(2, [1, 2, 3])).toThrow();
  });
});

describe('the bits of GAN packets', () => {
  it('are read and written where they are, and only there', () => {
    const bytes = new Array<number>(8).fill(0xff);
    writeBits(bytes, 5, 13, 0b1000000000001);
    expect(bitsOf(bytes, 5, 13)).toBe(0b1000000000001);
    expect(bitsOf(bytes, 0, 5)).toBe(0b11111);
    expect(bitsOf(bytes, 18, 46)).toBe(2 ** 46 - 1);
    expect(bitsOf([0x80, 0, 0, 1], 0, 32)).toBe(0x80000001);
    expect(bitsOf([0xff], 4, 8)).toBe(0xf0);
    expect(littleEndian([1, 2, 3, 0x80], 0, 4)).toBe(0x80030201);
  });

  it('tells text from noise', () => {
    expect(textOf([0x47, 0x41, 0x4e, 0, 0x20])).toBe('GAN');
    expect(textOf([0, 0])).toBe('');
    expect(textOf([0x47, 0x07, 0x4e])).toBeNull();
    expect(textOf([0x47, 0xc3])).toBeNull();
  });

  it('are a state whatever it is, and only if a cube can be like that', () => {
    const random = seeded(11);
    let facelets = SOLVED;
    for (let round = 0; round < 300; round++) {
      const bytes = new Array<number>(20).fill(0);
      const place = { start: 12, gap: round % 3 };
      writeGanState(bytes, place, facelets);
      expect(readGanState(bytes, place)).toBe(facelets);
      facelets = turned(facelets, QUARTERS[Math.floor(random() * QUARTERS.length)]!);
    }
    const place = { start: 0, gap: 0 };
    const solved = () => {
      const bytes = new Array<number>(20).fill(0);
      writeGanState(bytes, place, SOLVED);
      return bytes;
    };
    const twice = solved();
    writeBits(twice, 0, 3, 1); // a corner in two places
    expect(readGanState(twice, place)).toBeNull();
    const twisted = solved();
    writeBits(twisted, 21, 2, 3); // a corner has three ways to be, not four
    expect(readGanState(twisted, place)).toBeNull();
    const none = solved();
    writeBits(none, 35, 4, 15); // there is no edge 15
    expect(readGanState(none, place)).toBeNull();
    writeBits(none, 0, 3, 1); // nor with the corners as odd as it may look
    writeBits(none, 3, 3, 0);
    expect(readGanState(none, place)).toBeNull();
    const swapped = solved();
    writeBits(swapped, 0, 3, 1); // two corners swapped and no edges
    writeBits(swapped, 3, 3, 0);
    expect(readGanState(swapped, place)).toBeNull();
    expect(() => writeGanState([], place, 'U'.repeat(54))).toThrow();
    expect(() => writeGanState([], place, SOLVED.replace('UR', 'RU'))).toThrow();
  });
});

describe('a GAN cube’s turns in order', () => {
  const list = (...serials: number[]) =>
    serials.map((serial) => ({ serial, move: QUARTERS[serial % 12]!, clock: serial }));
  const expected = (...serials: number[]) =>
    serials.map((serial) => ({ kind: 'move', move: QUARTERS[serial % 12]!, clock: serial }));
  const state = (jumped = false) => ({ kind: 'state', facelets: SOLVED, jumped });
  const started = (serial: number, hasHistory = true) => {
    const queue = createGanMoveQueue({ hasHistory });
    queue.state(serial, SOLVED);
    return queue;
  };
  /** History answers from `serial` back. */
  const recorded = (serial: number, count: number) =>
    Array.from({ length: count }, (_, index) => QUARTERS[((serial - index) & 0xff) % 12]!);
  const recovered = (...serials: number[]) =>
    serials.map((serial) => ({ kind: 'move', move: QUARTERS[serial % 12]!, clock: null }));
  const nothing: Outcome = { delivered: [], wanted: null };

  it('waits for a state, and asks for it', () => {
    const queue = createGanMoveQueue({ hasHistory: true });
    expect(queue.turns(list(5))).toEqual({ delivered: [], wanted: { kind: 'state' } });
    expect(queue.state(5, SOLVED)).toEqual({ delivered: [state()], wanted: null });
    expect(queue.turns(list(6)).delivered).toEqual(expected(6));
  });

  it('goes round from 255 to 0', () => {
    const queue = started(254);
    const serials = [255, 0, 1, 2];
    expect(serials.flatMap((serial) => queue.turns(list(serial)).delivered)).toEqual(
      expected(...serials),
    );
  });

  it('goes round more than once, whatever it loses on the way', () => {
    const queue = started(0, false);
    const read: unknown[] = [];
    for (let serial = 1; serial <= 1000; serial++) {
      const packet = list(...Array.from({ length: 7 }, (_, index) => (serial - 6 + index) & 0xff));
      if (serial % 5 !== 0) read.push(...queue.turns(packet).delivered);
    }
    const all = Array.from({ length: 999 }, (_, index) => (index + 1) & 0xff);
    expect(read).toEqual(expected(...all));
  });

  it('asks for an odd number and an even count, as the cube answers', () => {
    const asked = (from: number, serial: number) => started(from).turns(list(serial)).wanted;
    expect(asked(2, 5)).toEqual({ kind: 'history', serial: 5, count: 4 });
    expect(asked(2, 6)).toEqual({ kind: 'history', serial: 5, count: 4 });
    expect(asked(3, 5)).toEqual({ kind: 'history', serial: 5, count: 2 });
    expect(asked(3, 6)).toEqual({ kind: 'history', serial: 5, count: 4 });
    expect(asked(253, 0)).toEqual({ kind: 'history', serial: 255, count: 4 });
  });

  it('puts what it asked for before what was waiting', () => {
    const queue = started(2);
    queue.turns(list(6));
    expect(queue.history(5, recorded(5, 4))).toEqual({
      delivered: [...recovered(3, 4, 5), ...expected(6)],
      wanted: null,
    });
  });

  it('never asks past 0, and asks for the rest next', () => {
    const queue = started(252);
    expect(queue.turns(list(3)).wanted).toEqual({ kind: 'history', serial: 3, count: 4 });
    const partial = queue.history(3, recorded(3, 4));
    expect(partial).toEqual({
      delivered: [],
      wanted: { kind: 'history', serial: 255, count: 4 },
    });
    expect(queue.history(255, recorded(255, 4))).toEqual({
      delivered: [...recovered(253, 254, 255, 0, 1, 2), ...expected(3)],
      wanted: null,
    });
  });

  it('doesn’t believe the turns made up past 0', () => {
    const queue = started(252);
    queue.turns(list(1));
    expect(queue.history(1, [...recorded(1, 2), 'D', 'D', 'D', 'D'])).toEqual({
      delivered: [],
      wanted: { kind: 'history', serial: 255, count: 4 },
    });
  });

  it('puts turns that come out of order back in order', () => {
    const queue = started(0);
    expect(queue.turns(list(2)).delivered).toEqual([]);
    expect(queue.turns(list(3)).delivered).toEqual([]);
    expect(queue.turns(list(1)).delivered).toEqual(expected(1, 2, 3));
    // The answer to what was asked in the meantime comes late.
    expect(queue.history(1, recorded(1, 2))).toEqual(nothing);
  });

  it('keeps the first of two turns with the same number', () => {
    const queue = started(0);
    queue.turns(list(2));
    queue.turns([{ serial: 2, move: 'B2', clock: 99 }]);
    expect(queue.history(1, recorded(1, 2)).delivered).toEqual([...recovered(1), ...expected(2)]);
  });

  it('ignores a history nobody asked for, or that says nothing new', () => {
    const queue = started(0);
    expect(queue.history(1, recorded(1, 2))).toEqual(nothing);
    queue.turns(list(4));
    expect(queue.history(5, [null, ...recorded(4, 1)])).toEqual(nothing);
    // That was the answer; another one isn't.
    expect(queue.history(3, recorded(3, 4))).toEqual(nothing);
    queue.turns(list(5));
    expect(queue.history(3, recorded(3, 4)).delivered).toHaveLength(5);
  });

  it('skips only the turns of a history that make no sense', () => {
    const queue = started(0);
    queue.turns(list(4));
    const partial = queue.history(3, [QUARTERS[3]!, null, QUARTERS[1]!, QUARTERS[0]!]);
    expect(partial).toEqual({
      delivered: recovered(1),
      wanted: { kind: 'history', serial: 3, count: 2 },
    });
    expect(queue.history(3, recorded(3, 2)).delivered).toEqual([
      ...recovered(2, 3),
      ...expected(4),
    ]);
  });

  it('holds a state until every turn before it is there', () => {
    const queue = started(0);
    expect(queue.state(2, SOLVED)).toEqual({
      delivered: [],
      wanted: { kind: 'history', serial: 3, count: 4 },
    });
    expect(queue.history(3, recorded(3, 4)).delivered).toEqual([...recovered(1, 2), state()]);
    // In its place, also with more turns behind.
    queue.state(4, SOLVED);
    queue.turns(list(5));
    queue.turns(list(4));
    expect(queue.turns(list(3)).delivered).toEqual([...expected(3, 4), state(), ...expected(5)]);
  });

  it('drops a state older than the turns, unless the cube insists', () => {
    const queue = started(10);
    queue.turns(list(11));
    const refused = { delivered: [], wanted: { kind: 'state' } };
    expect(queue.state(10, SOLVED)).toEqual(refused);
    expect(queue.state(10, SOLVED)).toEqual(refused);
    queue.turns(list(12));
    expect(queue.state(0, SOLVED)).toEqual(refused);
    queue.state(12, SOLVED);
    expect(queue.state(0, SOLVED)).toEqual(refused);
    expect(queue.state(0, SOLVED)).toEqual(refused);
    expect(queue.state(0, SOLVED)).toEqual({ delivered: [state(true)], wanted: null });
    expect(queue.turns(list(1)).delivered).toEqual(expected(1));
  });

  it('doesn’t trust a state numbered 0 at the end of a cycle', () => {
    const queue = started(255);
    expect(queue.state(0, SOLVED)).toEqual(nothing);
    expect(queue.turns(list(0)).delivered).toEqual(expected(0));
    expect(queue.state(0, SOLVED).delivered).toEqual([state()]);
  });

  it('gives lost turns up for a state when the history doesn’t come', () => {
    const queue = started(0);
    const asked = [2, 3, 4, 5, 6, 7, 8].map((serial) => queue.turns(list(serial)).wanted?.kind);
    expect(asked).toEqual([...new Array(6).fill('history'), 'state']);
    expect(queue.state(7, SOLVED).delivered).toEqual([state(true), ...expected(8)]);
    expect(queue.turns(list(9)).delivered).toEqual(expected(9));
  });

  it('gives them up after three states too', () => {
    const queue = started(0);
    for (let times = 0; times < 3; times++) {
      expect(queue.state(1, SOLVED).wanted?.kind).toBe('history');
    }
    expect(queue.state(1, SOLVED)).toEqual({ delivered: [state(true)], wanted: null });
  });

  it('asks for the state when there is no history, and goes on from it', () => {
    const queue = started(0, false);
    const packet = list(4, 5, 6, 7, 8, 9, 10);
    expect(queue.turns(packet)).toEqual({ delivered: [], wanted: { kind: 'state' } });
    expect(queue.state(9, SOLVED)).toEqual({
      delivered: [state(true), ...expected(10)],
      wanted: null,
    });
  });

  it('asks for the state when every turn looks old', () => {
    const queue = started(0, false);
    const asked = Array.from({ length: 9 }, (_, index) => queue.turns(list(200 + index)).wanted);
    expect(asked.map((wanted) => wanted?.kind ?? null)).toEqual([
      ...new Array(7).fill(null),
      'state',
      null,
    ]);
  });

  it('never delivers the same turn twice', () => {
    const queue = started(0);
    queue.turns(list(1));
    expect(queue.turns(list(1))).toEqual(nothing);
    expect(queue.turns(list(0, 1, 2)).delivered).toEqual(expected(2));
  });

  it('starts over when told to', () => {
    const queue = started(50);
    queue.turns(list(53));
    queue.forget();
    expect(queue.turns(list(54))).toEqual({ delivered: [], wanted: { kind: 'state' } });
    expect(queue.state(0, SOLVED)).toEqual({ delivered: [state()], wanted: null });
    expect(queue.turns(list(1)).delivered).toEqual(expected(1));
  });
});

describe.each(GENERATIONS)('a GAN cube of generation %i', (generation) => {
  it('is asked for its state first, then what it is and its battery', () => {
    const cube = testCube(generation);
    const session = opened(generation);
    const { events, write } = talking(cube, session);
    write(session.start());
    expect(events.map(({ kind }) => kind)).toEqual(['state', 'hardware', 'battery']);
    expect(statesIn(events)).toEqual([SOLVED]);
    events.length = 0;
    write(session.request('battery'));
    write(session.request('state'));
    expect(events.map(({ kind }) => kind)).toEqual(['battery', 'state']);
  });

  it('turns every face both ways, as our cube does', () => {
    const { cube, events, hear } = connected(generation);
    for (const move of QUARTERS) {
      hear(cube.turn(move, 100));
      hear([cube.state()]);
      expect(textIn(events)).toBe(move);
      expect(statesIn(events)).toEqual([cube.facelets()]);
      events.length = 0;
    }
  });

  it('times its turns by its own clock', () => {
    const { cube, events, hear } = connected(generation);
    for (const elapsed of [100, 250, 1, 30_000]) hear(cube.turn('R', elapsed));
    const times = movesIn(events).map(({ cubeMs }) => cubeMs!);
    expect(times.slice(1).map((time, index) => time - times[index]!)).toEqual([250, 1, 30_000]);
  });

  it('goes on when its numbers go round', () => {
    const { cube, events, hear } = connected(generation, { serial: 250 });
    const turns = [...QUARTERS, ...QUARTERS];
    for (const move of turns) hear(cube.turn(move, 100));
    expect(textIn(events)).toBe(turns.join(' '));
    expect(cube.asked).toEqual([]);
  });

  it('is told that it is solved, and counts from there', () => {
    const { cube, session, events, hear, write } = connected(generation);
    hear(cube.turn('R', 100));
    hear(cube.turn('U', 100));
    events.length = 0;
    const [reset, ask] = session.reset();
    const start = { 2: [0x0a], 3: [0x68, 0x05], 4: [0xd2, 0x0d] }[generation];
    const solved = [0x05, 0x39, 0x77, 0, 0, 0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0, 0, 0];
    const length = generation === 3 ? 16 : 20;
    const padding = new Array<number>(length - start.length - solved.length).fill(0);
    const { decrypt } = createGanCipher(TEST_ADDRESS);
    expect(decrypt(reset!)).toEqual([...start, ...solved, ...padding]);
    // A turn on its way when the cube was told: what it leads to isn't known.
    const late = cube.turn('F', 100);
    write([reset!]);
    const received = late.map((packet) => session.receive(packet));
    expect(received.flatMap(({ events: found }) => found)).toEqual([]);
    write([ask!]);
    expect(events).toEqual([{ kind: 'state', facelets: SOLVED }]);
    hear(cube.turn('L', 100));
    expect(textIn(events)).toBe('L');
    expect(applied(SOLVED, moves('L'))).toBe(cube.facelets());
  });

  it('finds a lost turn when asked after the turns, without waiting for its next state', () => {
    const { cube, session, events, hear, write } = connected(generation);
    hear(cube.turn('L', 100));
    // The second half of an M, whose packet never arrives.
    cube.turn("R'", 3);
    expect(textIn(events)).toBe('L');
    if (generation === 2) {
      // Its next turn tells the last ones again.
      expect(session.afterTurns()).toEqual([]);
      return;
    }
    write(session.afterTurns());
    expect(textIn(events)).toBe("L R'");
    expect(movesIn(events)[1]!.cubeMs).toBeNull();
    expect(statesIn(events)).toEqual([cube.facelets()]);
    // The state told which turn it was: its history wasn't asked for.
    expect(cube.asked).toHaveLength(1);
  });

  it('asks for the history when the state is more than one turn ahead', () => {
    if (generation === 2) return;
    const { cube, session, events, hear, write } = connected(generation);
    hear(cube.turn('L', 100));
    cube.turn("R'", 3);
    cube.turn('U', 3);
    write(session.afterTurns());
    expect(textIn(events)).toBe("L R' U");
    expect(cube.asked).toHaveLength(2);
  });

  it('doesn’t understand what is too short, empty or noise', () => {
    const session = opened(generation);
    const random = seeded(generation);
    const invalid = { events: [], send: [], valid: false };
    for (let length = 0; length < 16; length++) {
      expect(session.receive(new Array(length).fill(0))).toEqual(invalid);
    }
    let understood = 0;
    for (let round = 0; round < 1000; round++) {
      const length = 16 + Math.floor(random() * 16);
      const bytes = Array.from({ length }, () => Math.floor(random() * 256));
      const received = session.receive(bytes);
      if (received.valid) understood += 1;
      else expect(received).toEqual(invalid);
    }
    expect(understood).toBeLessThan(30);
  });

  /**
   * Random turns through a link that loses, repeats, shuffles and damages
   * packets, both ways. The turns that come out must be the ones made, in the
   * order they were made, and a state always the one after the last turn read;
   * only a state may skip turns, and only where the cube has no history.
   */
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('survives a bad link (%i)', (seed) => {
    const random = seeded(seed * 1000 + generation);
    const cube = testCube(generation, { serial: 240 });
    const session = opened(generation);
    const states = [cube.facelets()];
    const made: Move[] = [];
    let position: number | null = null;
    let read = 0;
    let skipped = 0;

    /** Never back to where it was, so that each state tells which turn it comes after. */
    function turnAtRandom(): Packet[] {
      const move = QUARTERS[Math.floor(random() * QUARTERS.length)]!;
      if (states.includes(turned(cube.facelets(), move))) return turnAtRandom();
      const packets = cube.turn(move, 80);
      made.push(move);
      states.push(cube.facelets());
      return packets;
    }
    function check(events: readonly SmartCubeEvent[]) {
      for (const event of events) {
        if (event.kind === 'move') {
          expect(position).not.toBeNull();
          expect(event.move).toBe(made[position!]);
          position! += 1;
          read += 1;
        } else if (event.kind === 'state') {
          const found: number = states.indexOf(event.facelets, position ?? 0);
          expect(found).toBeGreaterThanOrEqual(0);
          skipped += found - (position ?? found);
          position = found;
        }
      }
    }
    function deliver(packet: Packet) {
      const chance = random();
      if (chance < 0.15) return;
      if (chance < 0.25) {
        const damaged = [...packet];
        damaged[Math.floor(random() * damaged.length)]! ^= 1 + Math.floor(random() * 255);
        session.receive(damaged);
        return;
      }
      const times = chance < 0.35 ? 2 : 1;
      for (let time = 0; time < times; time++) {
        const received = session.receive(packet);
        check(received.events);
        for (const command of received.send) {
          if (random() < 0.85) cube.answer(command).forEach(deliver);
        }
      }
    }
    for (const command of session.start()) cube.answer(command).forEach(deliver);
    let held: Packet[] = [];
    for (let turn = 0; turn < 600; turn++) {
      const packets = turnAtRandom();
      // Generations 3 and 4 tell their state every now and then.
      if (generation !== 2 && turn % 6 === 0) packets.push(cube.state());
      if (random() < 0.1) held = packets;
      else {
        packets.forEach(deliver);
        held.forEach(deliver);
        held = [];
      }
    }
    expect(read).toBeGreaterThan(generation === 2 ? 550 : 500);
    // Those before the first state was read count as skipped too.
    expect(skipped).toBeLessThan(40);
    // On a good link again, it ends where the cube is.
    for (let turn = 0; turn < 12; turn++) {
      const packets = turnAtRandom();
      for (const packet of [...packets, cube.state()]) {
        const received = session.receive(packet);
        check(received.events);
        received.send
          .flatMap((command) => cube.answer(command))
          .forEach((answer) => {
            check(session.receive(answer).events);
          });
      }
    }
    expect(position).toBe(made.length);
  });
});

describe('a GAN cube of generation 2', () => {
  it('recovers six lost packets by itself, and asks for its state past that', () => {
    const { cube, events, hear } = connected(2);
    for (const move of QUARTERS.slice(0, 6)) cube.turn(move, 100);
    hear(cube.turn('F', 100));
    expect(textIn(events)).toBe([...QUARTERS.slice(0, 6), 'F'].join(' '));
    expect(cube.asked).toEqual([]);
    events.length = 0;
    for (const move of QUARTERS.slice(0, 7)) cube.turn(move, 100);
    hear(cube.turn('B', 100));
    expect(cube.asked.map(([command]) => command)).toEqual([0x04]);
    expect(events).toEqual([{ kind: 'state', facelets: cube.facelets() }]);
    // The time of the next turn says nothing about the ones that were lost.
    hear(cube.turn('L', 100));
    hear(cube.turn('L', 100));
    const times = movesIn(events).map(({ cubeMs }) => cubeMs);
    expect(times).toEqual([null, expect.any(Number)]);
  });

  it('doesn’t know the time of a turn after a pause it can’t count', () => {
    const { cube, events, hear } = connected(2);
    const packets = [cube.turn('R', 500), cube.turn('R', 70_000), cube.turn('R', 250)];
    packets.forEach(hear);
    expect(movesIn(events).map(({ cubeMs }) => cubeMs)).toEqual([500, null, 750]);
    const older = ganMovePacket(TEST_ADDRESS, 4, [{ move: 'U', elapsed: 0xffff }]);
    const after = ganMovePacket(TEST_ADDRESS, 5, [{ move: 'U', elapsed: 10 }]);
    hear([older, after]);
    expect(movesIn(events).map(({ cubeMs }) => cubeMs)).toEqual([500, null, 750, null, 66_295]);
  });

  it('is simulated with what a real one sends', () => {
    const session = opened(2, GAN_SIMULATED_ADDRESS);
    const scrambled = applied(SOLVED, moves("R U2 F' D L2 B'"));
    const read = (packet: Packet) => {
      const received = session.receive(packet);
      expect(packet).toHaveLength(20);
      expect(received.valid).toBe(true);
      return received.events;
    };
    expect(read(ganStatePacket(GAN_SIMULATED_ADDRESS, 9, scrambled))).toEqual([
      { kind: 'state', facelets: scrambled },
    ]);
    const turn = ganMovePacket(GAN_SIMULATED_ADDRESS, 10, [{ move: "F'", elapsed: 321 }]);
    expect(read(turn)).toEqual([{ kind: 'move', move: "F'", cubeMs: 321 }]);
    for (const percent of [0, 1, 50, 100]) {
      expect(read(ganBatteryPacket(GAN_SIMULATED_ADDRESS, percent))).toEqual([
        { kind: 'battery', percent },
      ]);
    }
    expect(read(ganBatteryPacket(GAN_SIMULATED_ADDRESS, 130))).toEqual([
      { kind: 'battery', percent: 100 },
    ]);
    expect(read(ganHardwarePacket(GAN_SIMULATED_ADDRESS, 'GANgiro', true))).toEqual([
      { kind: 'hardware', name: 'GANgiro', gyroscope: true },
    ]);
    expect(read(ganHardwarePacket(GAN_SIMULATED_ADDRESS, '', false))).toEqual([
      { kind: 'hardware', name: null, gyroscope: false },
    ]);
    const quaternion = { w: 0.5, x: -0.5, y: 0.5, z: -0.5 };
    const [orientation] = read(ganOrientationPacket(GAN_SIMULATED_ADDRESS, quaternion));
    expect(orientation).toMatchObject({ kind: 'orientation' });
    if (orientation?.kind !== 'orientation') return;
    for (const part of ['w', 'x', 'y', 'z'] as const) {
      expect(orientation.quaternion[part]).toBeCloseTo(quaternion[part], 4);
    }
    const short = ganOrientationPacket(GAN_SIMULATED_ADDRESS, { w: 0.5, x: 0, y: 0, z: 0 });
    expect(session.receive(short).valid).toBe(false);
  });

  it('is simulated with half turns as two quarters, and as it answers', () => {
    const cube = createSimulatedGanCube();
    const session = opened(2, GAN_SIMULATED_ADDRESS);
    const answers = session.start().flatMap((command) => cube.answer(command));
    expect(answers.flatMap((packet) => session.receive(packet).events)).toEqual([
      { kind: 'state', facelets: SOLVED },
      { kind: 'hardware', name: 'GANgiro', gyroscope: true },
      { kind: 'battery', percent: 100 },
    ]);
    const scramble = moves("R2 U F' D2 L B");
    const turns = scramble.flatMap((move) => readAll(session, cube.turn(move, 100)));
    expect(textIn(turns)).toBe("R R U F' D D L B");
    expect(cube.facelets()).toBe(applied(SOLVED, scramble));
    inverted(scramble).forEach((move) => readAll(session, cube.turn(move, 100)));
    expect(cube.facelets()).toBe(SOLVED);
    cube.place(applied(SOLVED, scramble));
    const [state] = session.request('state').flatMap((command) => cube.answer(command));
    expect(session.receive(state!).events).toEqual([
      { kind: 'state', facelets: applied(SOLVED, scramble) },
    ]);
    expect(session.receive(cube.setBattery(40)).events).toEqual([{ kind: 'battery', percent: 40 }]);
    const quaternion = { w: 1, x: 0, y: 0, z: 0 };
    expect(session.receive(cube.orient(quaternion)).events).toEqual([
      { kind: 'orientation', quaternion },
    ]);
    expect(cube.answer([1, 2, 3])).toEqual([]);
  });

  it('takes a goodbye for what it is, and what isn’t a message for noise', () => {
    const { encrypt } = createGanCipher(TEST_ADDRESS);
    const session = opened(2);
    const said = (first: number, rest = 0) =>
      session.receive(encrypt([first, ...new Array(19).fill(rest)]));
    expect(said(0xd0)).toEqual({ events: [], send: [], valid: true });
    expect(said(0xd0, 1).valid).toBe(false);
    expect(said(0x90, 1).valid).toBe(false);
    expect(said(0x70).valid).toBe(false);
    expect(said(0x20, 0x77).valid).toBe(false); // there is no face 14
    expect(said(0x50, 0x07).valid).toBe(false); // a name that isn't text
    const turn = createGanCipher(TEST_ADDRESS).decrypt(
      ganMovePacket(TEST_ADDRESS, 1, [{ move: 'R', elapsed: 1 }]),
    );
    expect(session.receive(encrypt(turn)).valid).toBe(true);
    expect(session.receive(encrypt(turn.slice(0, 19))).valid).toBe(false);
  });
});

describe.each([3, 4] as const)('the history of a GAN cube of generation %i', (generation) => {
  it('gives lost turns back, without a time and in their place', () => {
    const { cube, events, hear } = connected(generation);
    hear(cube.turn('R', 100));
    cube.turn('U', 100);
    cube.turn("F'", 100);
    hear(cube.turn('D', 100));
    hear(cube.turn('L', 50));
    expect(textIn(events)).toBe("R U F' D L");
    const [first, second, third, fourth, fifth] = movesIn(events).map(({ cubeMs }) => cubeMs);
    expect([second, third]).toEqual([null, null]);
    expect(fourth! - first!).toBe(300);
    expect(fifth! - fourth!).toBe(50);
  });

  it('is asked for the last turn too, when only the state tells it was lost', () => {
    const { cube, events, hear } = connected(generation);
    hear(cube.turn('R', 100));
    cube.turn("U'", 100);
    hear([cube.state()]);
    expect(textIn(events)).toBe("R U'");
    expect(events[events.length - 1]).toEqual({ kind: 'state', facelets: cube.facelets() });
  });

  it('crosses from 255 to 0, with more lost than fits in one answer', () => {
    const { cube, events, hear } = connected(generation, { serial: 236 });
    const turns = Array.from({ length: 60 }, (_, index) => QUARTERS[(index * 5) % 12]!);
    turns.slice(0, -1).forEach((move) => cube.turn(move, 100));
    hear(cube.turn(turns[59]!, 100));
    expect(textIn(events)).toBe(turns.join(' '));
    for (const command of cube.asked) {
      const [serial, count] = [command[2]!, command[4]!];
      expect(serial % 2).toBe(1);
      expect(count % 2).toBe(0);
      expect(count).toBeLessThanOrEqual(serial + 1);
    }
  });

  it('is done without when the cube doesn’t answer', () => {
    const cube = createTestCube3Or4(generation, { history: false });
    const session = opened(generation);
    const { events, hear, write } = talking(cube, session);
    write(session.start());
    cube.turn('R', 100);
    for (let turn = 0; turn < 10; turn++) hear(cube.turn('U', 100));
    expect(statesIn(events)[1]).toBe(applied(SOLVED, moves('R U U U U U U U')));
    expect(textIn(events)).toBe('U U U');
  });

  it('keeps the time when the cube’s clock goes round, and never goes back', () => {
    const cube = createTestCube3Or4(generation, { clock: 2 ** 32 - 150 });
    const session = opened(generation);
    const { events, hear, write } = talking(cube, session);
    write(session.start());
    for (let turn = 0; turn < 4; turn++) hear(cube.turn('R', 100));
    const times = movesIn(events).map(({ cubeMs }) => cubeMs!);
    expect(times.map((time) => time - times[0]!)).toEqual([0, 100, 200, 300]);
    // The clock goes back: the time stays where it was.
    hear(cube.turn('R', 2 ** 32 - 5000));
    hear(cube.turn('R', 100));
    const later = movesIn(events).map(({ cubeMs }) => cubeMs! - times[0]!);
    expect(later.slice(3)).toEqual([300, 300, 400]);
  });

  it('is the only thing that is ever asked of it for a lost turn', () => {
    const { cube, hear } = connected(generation);
    hear(cube.turn('R', 100));
    cube.turn('U', 100);
    hear(cube.turn('D', 100));
    expect(cube.asked).toHaveLength(1);
    const [first, second, serial, , count] = cube.asked[0]!;
    expect([first, second]).toEqual(generation === 3 ? [0x68, 0x03] : [0xd1, 0x04]);
    expect([serial, count]).toEqual([3, 2]);
    expect(cube.asked[0]).toHaveLength(generation === 3 ? 16 : 20);
  });

  it('is written with the two bits of the direction: only 0 and 1 are one', () => {
    const type = 0x01;
    const turn = (last: number) =>
      opened(generation).receive(packetOf(generation, TEST_ADDRESS, type, [0, 0, 0, 0, 1, 0, last]))
        .valid;
    expect([0x20, 0x60, 0xa0, 0xe0, 0x03, 0x00].map(turn)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('a GAN cube of generation 3', () => {
  it('has no gyroscope, and says nothing without its first byte', () => {
    const session = opened(3);
    const hardware = packetOf(3, TEST_ADDRESS, 0x07, [0, ...Buffer.from('GANi3'), 1, 1]);
    expect(session.receive(hardware).events).toEqual([
      { kind: 'hardware', name: 'GANi3', gyroscope: false },
    ]);
    const battery = packetOf(3, TEST_ADDRESS, 0x10, [120, 7]);
    expect(session.receive(battery).events).toEqual([{ kind: 'battery', percent: 100 }]);
    expect(session.receive(packetOf(3, TEST_ADDRESS, 0x11, [0])).valid).toBe(true);
    expect(session.receive(packetOf(3, TEST_ADDRESS, 0x42, [0])).valid).toBe(false);
    const { encrypt } = createGanCipher(TEST_ADDRESS);
    const other = encrypt([0x54, 0x10, 1, 88, ...new Array(16).fill(0)]);
    expect(session.receive(other).valid).toBe(false);
  });
});

describe('a state of generation 3 cut short', () => {
  it('isn’t one', () => {
    const { decrypt, encrypt } = createGanCipher(TEST_ADDRESS);
    const whole = decrypt(createTestCube3Or4(3).state());
    expect(opened(3).receive(encrypt(whole.slice(0, 17))).valid).toBe(true);
    // It must not be read as if the rest were zeros, whatever length it says it has.
    const short = [0x55, 0x02, 13, ...whole.slice(3, 16)];
    expect(opened(3).receive(encrypt(short)).valid).toBe(false);
  });
});

describe('a GAN cube of generation 4', () => {
  const orientation = orientationPayload({ w: 0.6, x: 0, y: -0.8, z: 0 });
  const hardware = (name: string) => packetOf(4, TEST_ADDRESS, 0xfc, [0, ...Buffer.from(name)]);

  it('has a gyroscope if its model does, or if it was heard', () => {
    const session = opened(4);
    const said = (name: string) => session.receive(hardware(name)).events;
    expect(said('GANi4')).toEqual([{ kind: 'hardware', name: 'GANi4', gyroscope: true }]);
    expect(said('GANnew')).toEqual([{ kind: 'hardware', name: 'GANnew', gyroscope: false }]);
    const [heard] = session.receive(packetOf(4, TEST_ADDRESS, 0xec, orientation)).events;
    expect(heard).toMatchObject({ kind: 'orientation' });
    if (heard?.kind !== 'orientation') return;
    expect(heard.quaternion.w).toBeCloseTo(0.6, 4);
    expect(heard.quaternion.y).toBeCloseTo(-0.8, 4);
    expect(said('GANnew')).toEqual([{ kind: 'hardware', name: 'GANnew', gyroscope: true }]);
  });

  it('demands the check sum only of a cube that sends it', () => {
    const turn = [0, 0, 0, 0, 1, 0, 0x20];
    const sealed = packetOf(4, TEST_ADDRESS, 0x01, turn);
    const bare = packetOf(4, TEST_ADDRESS, 0x01, turn, false);
    const session = opened(4);
    expect(session.receive(bare).valid).toBe(true);
    expect(session.receive(sealed).valid).toBe(true);
    expect(session.receive(bare).valid).toBe(false);
    const cube = createTestCube3Or4(4, { crc: false });
    const older = opened(4);
    const { events, hear, write } = talking(cube, older);
    write(older.start());
    hear(cube.turn('R', 100));
    expect(textIn(events)).toBe('R');
  });

  it('may send what isn’t known yet, as long as it is whole', () => {
    const session = opened(4);
    expect(session.receive(packetOf(4, TEST_ADDRESS, 0x42, [1], false)).valid).toBe(false);
    expect(session.receive(packetOf(4, TEST_ADDRESS, 0x42, [1]))).toEqual({
      events: [],
      send: [],
      valid: true,
    });
    const { encrypt } = createGanCipher(TEST_ADDRESS);
    const long = [0xef, 19, ...new Array(18).fill(1)];
    expect(opened(4).receive(encrypt(long)).valid).toBe(false);
    const empty = [0xef, 0, ...new Array(18).fill(0)];
    expect(opened(4).receive(encrypt(empty)).valid).toBe(false);
  });
});

describe('finding GAN cubes', () => {
  it('has one protocol per generation', () => {
    expect(ganProtocols.map(({ service }) => service.slice(0, 8))).toEqual([
      '6e400001',
      '8653000a',
      '00000010',
    ]);
    for (const { brand, service, state, command, needsAddress } of ganProtocols) {
      expect({ brand, needsAddress }).toEqual({ brand: 'gan', needsAddress: true });
      for (const uuid of [service, state, command]) {
        expect(uuid).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
      }
    }
  });

  it('reads the address, backwards, at the end of the first nine bytes', () => {
    const address = [0x0c, 0x3d, 0x5e, 0xbd, 0xa2, 0x6e];
    const advertised = [0x01, 0x02, 0x03, ...[...address].reverse()];
    expect(ganAddress(advertised)).toEqual(address);
    expect(ganAddress([...advertised, 0xaa, 0xbb])).toEqual(address);
    expect(ganAddress(advertised.slice(3))).toEqual(address);
    expect(ganAddress(advertised.slice(4))).toBeNull();
    expect(ganAddress([])).toBeNull();
  });

  it('knows the company ids they use', () => {
    expect(GAN_COMPANY_IDS).toHaveLength(256);
    expect(GAN_COMPANY_IDS[0]).toBe(0x0001);
    expect(GAN_COMPANY_IDS[255]).toBe(0xff01);
  });

  it('knows their names', () => {
    const cubes = [...CAPTURES.map(({ name }) => name), 'MG3Ai_1234', ' GAN-ABCD '];
    expect(cubes.filter(isGanCubeName)).toEqual(cubes);
    const others = [
      'AiCube_1234',
      'QY-Timer-1234',
      'XMD-1',
      'WCU_MY32',
      'MoYu',
      '',
      null,
      undefined,
    ];
    expect(others.filter(isGanCubeName)).toEqual([]);
  });
});
