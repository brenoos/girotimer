import { describe, expect, it } from 'vitest';

import { crc16Modbus } from '../bluetooth/crc';
import {
  OPPOSITE,
  SOLVED,
  applied,
  faceOf,
  inverted,
  isFacelets,
  turned,
  type Facelets,
  type Move,
} from '../cube/state';

import {
  isQiyiCubeName,
  QIYI_CUBE_CHARACTERISTIC,
  QIYI_CUBE_SERVICE,
  qiyiProtocol,
  qiyiAddress,
} from './qiyi';
import {
  createSimulatedQiyiCube,
  decryptQiyi,
  encryptQiyi,
  QIYI_QUARTERS,
  qiyiChangeMessage,
  qiyiStateBytes,
  qiyiStateMessage,
  sealQiyi,
  type QiyiTurn,
} from './qiyiSimulated';
import type { CubeSession, SmartCubeEvent } from './types';

/** The address of the description's own example. */
const ADDRESS = [0xcc, 0xa3, 0x00, 0x00, 0x25, 0x13];
const NOTHING = { events: [], send: [], valid: true };
const REFUSED = { events: [], send: [], valid: false };

const open = () => qiyiProtocol.open(ADDRESS, 'QY-QYSC-S-2513');

const bytesOf = (text: string) => text.split(/\s+/).map((byte) => Number.parseInt(byte, 16));

const SOLVED_BYTES =
  '33 33 33 33 13 11 11 11 11 44 44 44 44 24 22 22 22 22 00 00 00 00 50 55 55 55 55';

/** A message as the description writes it: XX XX is its checksum. */
const said = (text: string) => sealQiyi(bytesOf(text.replace(/ XX XX$/, '')));

/** What a packet has, without the zeros after it. */
function contentOf(packet: readonly number[]): number[] {
  const message = decryptQiyi(packet);
  return message.slice(0, message[1]!);
}

const withoutChecksum = (packet: readonly number[]) => contentOf(packet).slice(0, -2);

/** Always the same numbers for the same seed, from 0 to 1. */
function randomOf(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
  const below = (limit: number) => Math.floor(next() * limit);
  return { next, below, pick: <Item>(items: readonly Item[]) => items[below(items.length)]! };
}

const movesIn = (events: readonly SmartCubeEvent[]) =>
  events.flatMap((event) => (event.kind === 'move' ? [event.move] : []));

const statesIn = (events: readonly SmartCubeEvent[]) =>
  events.flatMap((event) => (event.kind === 'state' ? [event.facelets] : []));

/** What someone listening believes the cube is. */
function folded(events: readonly SmartCubeEvent[], facelets: Facelets = ''): Facelets {
  return events.reduce((cube, event) => {
    if (event.kind === 'state') return event.facelets;
    return event.kind === 'move' ? turned(cube, event.move) : cube;
  }, facelets);
}

/** A cube and a session that said hello to each other. */
function connected(settings: { facelets?: Facelets; ticks?: number; battery?: number } = {}) {
  const cube = createSimulatedQiyiCube({ address: ADDRESS, ...settings });
  const session = open();
  const events: SmartCubeEvent[] = [];
  /** Gives the session what the cube said, and the cube what the session answers. */
  function hear(...packets: number[][]) {
    const received = packets.map((packet) => session.receive(packet));
    const heard = received.flatMap((each) => each.events);
    events.push(...heard);
    for (const packet of received.flatMap(({ send }) => send)) hear(...cube.write(packet));
    return heard;
  }
  const tell = (packets: number[][]) => packets.flatMap((packet) => cube.write(packet));
  hear(...tell(session.start()));
  return { cube, session, events, hear, tell };
}

describe('the examples in the description', () => {
  it('checksum', () => {
    const example = bytesOf('fe 09 02 00 02 45 2c ef 1b');
    expect(crc16Modbus(example.slice(0, 7))).toBe(0x1bef);
  });

  it('hello to the cube', () => {
    const packets = open().start();
    expect(packets).toHaveLength(1);
    expect(packets[0]).toHaveLength(32);
    expect(withoutChecksum(packets[0]!)).toEqual(
      bytesOf('fe 15 00 6b 01 00 00 22 06 00 02 08 00 13 25 00 00 a3 cc'),
    );
    expect(decryptQiyi(packets[0]!).slice(21)).toEqual(new Array(11).fill(0));
    const content = contentOf(packets[0]!);
    expect(crc16Modbus(content.slice(0, 19))).toBe(content[19]! | (content[20]! << 8));
  });

  it('hello from the cube, acknowledged', () => {
    const hello = said(`fe 26 02 00 0e 2d aa ${SOLVED_BYTES} 00 64 XX XX`);
    const received = open().receive(hello);
    expect(received.events).toEqual([
      { kind: 'state', facelets: SOLVED },
      { kind: 'battery', percent: 100 },
    ]);
    expect(received.valid).toBe(true);
    expect(received.send.map(withoutChecksum)).toEqual([bytesOf('fe 09 02 00 0e 2d aa')]);
  });

  it('acknowledgement, whole', () => {
    const hello = said(`fe 26 02 00 02 45 2c ${SOLVED_BYTES} 00 64 XX XX`);
    const [acknowledgement] = open().receive(hello).send;
    expect(acknowledgement).toEqual(encryptQiyi(bytesOf('fe 09 02 00 02 45 2c ef 1b')));
    expect(acknowledgement).toHaveLength(16);
  });

  const blank = new Array(40).fill('ff').join(' ');
  const turn = `fe 5e 03 00 06 98 e5 ${SOLVED_BYTES} 08 64 ${blank} 00 03 00 c6 01 00 03 04 ee 02 00 06 94 ab 07 01 XX XX`;

  it('a turn, and the previous ones in it', () => {
    const session = open();
    session.receive(said(`fe 26 02 00 00 00 10 ${SOLVED_BYTES} 00 64 XX XX`));
    const received = session.receive(said(turn));
    expect(received.events).toEqual([
      { kind: 'move', move: "L'", cubeMs: 0x000300c6 * 0.625 },
      { kind: 'move', move: 'L', cubeMs: 0x000304ee * 0.625 },
      { kind: 'move', move: "U'", cubeMs: 0x000694ab * 0.625 },
      { kind: 'move', move: 'U', cubeMs: 0x000698e5 * 0.625 },
    ]);
    expect(received.send.map(withoutChecksum)).toEqual([bytesOf('fe 09 03 00 06 98 e5')]);
  });

  it('1.6 units of the clock make a millisecond', () => {
    const session = open();
    session.receive(said(`fe 26 02 00 00 00 10 ${SOLVED_BYTES} 00 64 XX XX`));
    const times = session
      .receive(said(turn))
      .events.map((event) => (event.kind === 'move' ? event.cubeMs! : 0));
    expect(times[1]! - times[0]!).toBe(665);
    expect(times[3]! - times[2]!).toBe(676.25);
  });

  it('synchronizing', () => {
    const packets = open().reset();
    expect(packets.map(withoutChecksum)).toEqual([
      bytesOf(`fe 26 04 17 88 8b 31 ${SOLVED_BYTES} 00 00`),
    ]);
    expect(packets[0]).toHaveLength(48);
  });

  it('confirmation of synchronizing, not acknowledged', () => {
    const session = open();
    expect(session.receive(said(`fe 26 04 00 00 df cc ${SOLVED_BYTES} 00 64 XX XX`))).toEqual({
      events: [
        { kind: 'state', facelets: SOLVED },
        { kind: 'battery', percent: 100 },
      ],
      send: [],
      valid: true,
    });
  });

  it('asking for the state, which brings the battery too', () => {
    const packets = open().request('state');
    expect(packets.map(withoutChecksum)).toEqual([bytesOf('fe 09 05 05 05 05 05')]);
    expect(open().request('battery')).toEqual(packets);
  });

  it('the state, not acknowledged', () => {
    const session = open();
    expect(session.receive(said(`fe 26 05 00 00 df cc ${SOLVED_BYTES} 00 5a XX XX`))).toEqual({
      events: [
        { kind: 'state', facelets: SOLVED },
        { kind: 'battery', percent: 90 },
      ],
      send: [],
      valid: true,
    });
  });

  it('the key: the acknowledgement as another AES-128 encrypts it', () => {
    // openssl enc -aes-128-ecb -nopad -K 57b1f9abcd5ae8a79cb98ce7578c5108
    const [acknowledgement] = open().receive(
      said(`fe 26 02 00 02 45 2c ${SOLVED_BYTES} 00 64 XX XX`),
    ).send;
    expect(acknowledgement).toEqual(bytesOf('49 0c e0 cd 85 3d 68 95 ce 6d 68 e5 25 aa 60 38'));
  });
});

describe('what the cube is', () => {
  it('says where it is found', () => {
    expect(qiyiProtocol).toMatchObject({ brand: 'qiyi', needsAddress: true });
    expect(qiyiProtocol.service).toBe('0000fff0-0000-1000-8000-00805f9b34fb');
    expect(qiyiProtocol.state).toBe('0000fff6-0000-1000-8000-00805f9b34fb');
    expect(qiyiProtocol.command).toBe(qiyiProtocol.state);
    expect([QIYI_CUBE_SERVICE, QIYI_CUBE_CHARACTERISTIC]).toEqual([
      qiyiProtocol.service,
      qiyiProtocol.state,
    ]);
  });

  it("doesn't open without the address", () => {
    expect(() => qiyiProtocol.open([], 'QY-QYSC-S-A0E6')).toThrow();
  });

  it('reads every sticker in its place', () => {
    // The lower half of a byte comes first; faces in the order white, red, green, yellow, orange, blue.
    const scrambled = applied(SOLVED, ['R', "U'", 'F', 'D', 'L', 'B', 'U', "R'", 'D']);
    const message = [0xfe, 38, 5, 0, 0, 0, 1, ...qiyiStateBytes(scrambled), 0, 100];
    const colors: Record<string, number> = { L: 0, R: 1, D: 2, U: 3, F: 4, B: 5 };
    const half = [...scrambled].map((letter) => colors[letter]!);
    expect(message[7]).toBe(half[0]! + half[1]! * 16);
    expect(message[33]).toBe(half[52]! + half[53]! * 16);
    expect(statesIn(open().receive(sealQiyi(message)).events)).toEqual([scrambled]);
  });

  it('reads a state written by hand', () => {
    // Right face turned a quarter clockwise: its column of white is green, of green is yellow,
    // of yellow is blue, of blue is white.
    // Written face by face and packed here, so nothing of it comes from the code under test.
    const faces = ['334334334', '111111111', '442442442', '225225225', '000000000', '355355355'];
    const colors = faces.join('');
    const packed = Array.from(
      { length: 27 },
      (_, index) => Number(colors[index * 2]) + Number(colors[index * 2 + 1]) * 16,
    );
    const received = open().receive(sealQiyi([0xfe, 38, 5, 0, 0, 0, 1, ...packed, 0, 100]));
    expect(statesIn(received.events)).toEqual([turned(SOLVED, 'R')]);
  });

  it.each([
    [1, "L'"],
    [2, 'L'],
    [3, "R'"],
    [4, 'R'],
    [5, "D'"],
    [6, 'D'],
    [7, "U'"],
    [8, 'U'],
    [9, "F'"],
    [10, 'F'],
    [11, "B'"],
    [12, 'B'],
  ] as const)('turn %i is %s', (code, move) => {
    const session = open();
    session.receive(sealQiyi(qiyiStateMessage(2, { ticks: 10, facelets: SOLVED, battery: 80 })));
    const state = qiyiStateBytes(turned(SOLVED, move));
    const message = [0xfe, 94, 3, 0, 0, 0, 26, ...state, code, 80, ...new Array(55).fill(255), 0];
    expect(session.receive(sealQiyi(message))).toEqual({
      events: [{ kind: 'move', move, cubeMs: 16.25 }],
      send: [],
      valid: true,
    });
  });

  it('asks and is answered', () => {
    const { cube, session, hear, tell } = connected({ facelets: turned(SOLVED, 'F'), battery: 55 });
    cube.battery = 54;
    expect(hear(...tell(session.request('state')))).toEqual([
      { kind: 'state', facelets: turned(SOLVED, 'F') },
      { kind: 'battery', percent: 54 },
    ]);
    expect(hear(...tell(session.request('battery')))).toContainEqual({
      kind: 'battery',
      percent: 54,
    });
  });

  it('becomes solved when told so', () => {
    const { cube, session, hear, tell } = connected({ facelets: turned(SOLVED, 'F') });
    expect(statesIn(hear(...tell(session.reset())))).toEqual([SOLVED]);
    expect(cube.facelets).toBe(SOLVED);
    expect(hear(cube.turn('R'))).toMatchObject([{ kind: 'move', move: 'R' }]);
  });

  it('turns after a confirmation that was lost start from the solved cube', () => {
    const { cube, session, hear, tell } = connected({ facelets: applied(SOLVED, ['F', 'R']) });
    hear(cube.turn('U'));
    tell(session.reset());
    const heard = hear(cube.turn('D'));
    expect(heard[0]).toEqual({ kind: 'state', facelets: SOLVED });
    expect(movesIn(heard)).toEqual(['D']);
  });

  it('still says the turn after a lost confirmation, even when it ends where the cube was', () => {
    const { cube, session, hear, tell } = connected({ facelets: turned(SOLVED, 'R') });
    tell(session.reset());
    const heard = hear(cube.turn('R'));
    expect(heard[0]).toEqual({ kind: 'state', facelets: SOLVED });
    expect(movesIn(heard)).toEqual(['R']);
  });

  it('says the battery with a turn only when it changes, and never above 100', () => {
    const { cube, hear } = connected({ battery: 70 });
    expect(hear(cube.turn('R')).map(({ kind }) => kind)).toEqual(['move']);
    cube.battery = 69;
    expect(hear(cube.turn('R'))).toContainEqual({ kind: 'battery', percent: 69 });
    cube.battery = 101;
    expect(hear(cube.turn('R')).map(({ kind }) => kind)).toEqual(['move']);
  });
});

describe('acknowledgements', () => {
  it('the hello always, also when it comes again', () => {
    const { cube, session } = connected();
    const [hello] = cube.write(session.start()[0]!);
    expect(session.receive(hello!).send).toHaveLength(1);
    expect(session.receive(hello!).send).toHaveLength(1);
  });

  it('a turn only when it asks, again each time it comes, with its own opcode and clock', () => {
    const { cube, session } = connected({ facelets: turned(SOLVED, 'R') });
    const aside = cube.turn('U');
    expect(session.receive(aside).send).toEqual([]);
    expect(session.receive(cube.turn("U'")).send).toEqual([]);
    const solving = cube.turn("R'");
    const expected = decryptQiyi(solving).slice(2, 7);
    for (let count = 0; count < 3; count++) {
      expect(session.receive(solving).send.map(withoutChecksum)).toEqual([[0xfe, 9, ...expected]]);
    }
  });

  it('only a 1 asks', () => {
    const session = open();
    session.receive(sealQiyi(qiyiStateMessage(2, { ticks: 10, facelets: SOLVED, battery: 80 })));
    const message = qiyiChangeMessage({
      ...{ move: 'R', ticks: 20, facelets: turned(SOLVED, 'R'), battery: 80, previous: [] },
      needsAnswer: false,
    });
    message[91] = 2;
    expect(session.receive(sealQiyi(message))).toMatchObject({ send: [], valid: true });
  });

  it('an unknown message with a right checksum is let pass, unanswered', () => {
    expect(open().receive(sealQiyi([0xfe, 12, 9, 0, 0, 0, 1, 7, 7, 7]))).toEqual(NOTHING);
  });
});

describe('asking for an answer means solved', () => {
  const others = QIYI_QUARTERS.filter((move) => !['L', 'R'].includes(faceOf(move)));

  for (const noted of [false, true]) {
    const name = noted ? 'the cube notes the turn it left unsaid' : 'the cube forgets it';

    it(`reports the turn that was left unsaid, once, when ${name}`, () => {
      for (const after of QIYI_QUARTERS) {
        const { cube, hear, events } = connected({ facelets: applied(SOLVED, ['L', "R'", 'U']) });
        hear(cube.turn("U'"));
        const heard = hear(cube.slice(["L'", 'R'], noted));
        expect(heard).toEqual([
          { kind: 'move', move: "L'", cubeMs: expect.any(Number) },
          { kind: 'move', move: 'R', cubeMs: null },
        ]);
        expect(cube.acknowledged.at(-1)![0]).toBe(3);
        expect(folded(events)).toBe(SOLVED);
        expect(movesIn(hear(cube.turn(after)))).toEqual([after]);
        expect(movesIn(hear(cube.turn('F')))).toEqual(['F']);
        expect(folded(events)).toBe(cube.facelets);
      }
    });

    it(`and also when the turns before it or after it are lost, and ${name}`, () => {
      const { cube, hear, events } = connected({
        facelets: applied(SOLVED, ['L', "R'", 'U', 'F']),
      });
      cube.turn("F'");
      cube.turn("U'");
      expect(movesIn(hear(cube.slice(["L'", 'R'], noted)))).toEqual(["F'", "U'", "L'", 'R']);
      cube.turn('D');
      cube.turn('R');
      expect(movesIn(hear(cube.turn('B')))).toEqual(['D', 'R', 'B']);
      expect(statesIn(events)).toHaveLength(1);
      expect(folded(events)).toBe(cube.facelets);
    });
  }

  it("doesn't take a turn made afterwards for the one left unsaid", () => {
    for (const after of [['R'], ["R'"], ['R', 'R'], ["R'", 'R'], ['R', "R'"]] as Move[][]) {
      for (const noted of [false, true]) {
        const { cube, hear, events } = connected({ facelets: applied(SOLVED, ['L', "R'"]) });
        hear(cube.slice(["L'", 'R'], noted));
        const packets = after.map((move) => cube.turn(move));
        // Only the last one arrives.
        expect(movesIn(hear(packets.at(-1)!))).toEqual(after);
        expect(folded(events)).toBe(cube.facelets);
      }
    }
  });

  const asked = (turn: QiyiTurn, facelets: Facelets, previous: QiyiTurn[] = []) =>
    sealQiyi(qiyiChangeMessage({ ...turn, facelets, battery: 90, previous, needsAnswer: true }));

  it('deduces one turn on each side of a slice', () => {
    for (const before of others) {
      const start = applied(SOLVED, ["L'", 'R', ...inverted([before])]);
      const { hear, events } = connected({ facelets: start });
      const heard = hear(asked({ move: before, ticks: 5000 }, turned(start, before)));
      expect(movesIn(heard)[0]).toBe(before);
      expect(movesIn(heard).slice(1).sort()).toEqual(['L', "R'"]);
      expect(folded(events)).toBe(SOLVED);
    }
  });

  it("says the solved state when the missing turns can't be known", () => {
    const start = applied(SOLVED, ['F', 'U', 'R', 'D']);
    const { hear } = connected({ facelets: start });
    expect(hear(asked({ move: 'B', ticks: 5000 }, turned(start, 'B')))).toEqual([
      { kind: 'move', move: 'B', cubeMs: 3125 },
      { kind: 'state', facelets: SOLVED },
      { kind: 'battery', percent: 90 },
    ]);
  });

  it('believes the same turn said again, now asking', () => {
    const { cube, hear, events } = connected({ facelets: applied(SOLVED, ['R']) });
    const second = turned(cube.facelets, 'L');
    const message = { move: 'L' as const, ticks: 5000 };
    hear(
      sealQiyi(
        qiyiChangeMessage({
          ...message,
          facelets: second,
          battery: 100,
          previous: [],
          needsAnswer: false,
        }),
      ),
    );
    expect(folded(events)).toBe(second);
    const heard = hear(asked(message, second));
    expect(movesIn(heard).sort()).toEqual(["L'", "R'"]);
    expect(folded(events)).toBe(SOLVED);
    expect(hear(asked(message, second))).toEqual([]);
  });

  it("doesn't go back to solved for an old request that comes again", () => {
    const { cube, hear, events } = connected({ facelets: turned(SOLVED, 'R') });
    const solving = cube.turn("R'");
    hear(solving);
    hear(cube.turn('F'));
    expect(hear(solving)).toEqual([]);
    expect(folded(events)).toBe(turned(SOLVED, 'F'));
  });

  it("doesn't go back to solved after the cube said otherwise", () => {
    const { cube, session, hear, tell, events } = connected({ facelets: turned(SOLVED, 'R') });
    const solving = cube.turn("R'");
    hear(solving);
    cube.turn('F');
    hear(...tell(session.request('state')));
    expect(hear(solving)).toEqual([]);
    expect(folded(events)).toBe(turned(SOLVED, 'F'));
  });

  const plain = (turn: QiyiTurn, facelets: Facelets, previous: QiyiTurn[]) =>
    sealQiyi(qiyiChangeMessage({ ...turn, facelets, battery: 100, previous, needsAnswer: false }));

  /** Solved by L' and an R that was never said. */
  function solvedUnsaid() {
    const start = applied(SOLVED, ['L', "R'"]);
    const { cube, hear, ...rest } = connected({ facelets: start });
    const said: QiyiTurn = { move: "L'", ticks: 2000 };
    expect(movesIn(hear(asked(said, turned(start, "L'"))))).toEqual(["L'", 'R']);
    return { cube, hear, said, ...rest };
  }

  it('the unsaid turn, said later by itself, is known already', () => {
    const { hear, said } = solvedUnsaid();
    const late: QiyiTurn = { move: 'R', ticks: 2016 };
    expect(movesIn(hear(asked(late, SOLVED, [said])))).toEqual([]);
    const next = hear(plain({ move: 'U', ticks: 3000 }, turned(SOLVED, 'U'), [said, late]));
    expect([movesIn(next), statesIn(next)]).toEqual([['U'], []]);
  });

  it('no other turn is taken for the unsaid one, nor the same one twice', () => {
    for (const moves of [['D'], ['R', 'R', 'U']] as Move[][]) {
      const { hear, said } = solvedUnsaid();
      const turns = moves.map((move, index) => ({ move, ticks: 3000 + index * 100 }));
      // As a cube that was made solved meanwhile would say.
      const facelets = moves.length === 1 ? SOLVED : turned(SOLVED, 'U');
      const heard = hear(plain(turns.at(-1)!, facelets, [said, ...turns.slice(0, -1)]));
      expect(movesIn(heard)).toEqual(moves);
      expect(folded(heard)).toBe(facelets);
    }
  });

  it('a turn like the unsaid one, much later, is a turn', () => {
    const { hear, said } = solvedUnsaid();
    const middle: QiyiTurn = { move: 'R', ticks: 3000 };
    hear(plain(middle, turned(SOLVED, 'R'), [said]));
    // Made solved without the answer arriving, and turned again to where it was.
    const heard = hear(plain({ move: 'R', ticks: 4000 }, turned(SOLVED, 'R'), [said, middle]));
    expect(movesIn(heard)).toEqual(['R']);
    expect(heard[0]).toEqual({ kind: 'state', facelets: SOLVED });
  });

  it('with turns missing, the end is told by the ones it has', () => {
    const moves: Move[] = ['R', 'U', 'F', 'D', 'L', 'B', "R'", "U'", 'F', 'F', 'D', 'L', 'B', 'B'];
    const { cube, hear } = connected({ facelets: applied(SOLVED, inverted(moves)) });
    const heard = hear(moves.map((move) => cube.turn(move)).at(-1)!);
    expect(heard[0]).toEqual({
      kind: 'state',
      facelets: applied(SOLVED, inverted(moves.slice(-12))),
    });
    expect(movesIn(heard)).toEqual(moves.slice(-12));
    expect(heard).toHaveLength(13);
  });

  it('is believed even with a state that makes no sense, and without a hello', () => {
    const message = qiyiChangeMessage({
      ...{ move: 'R', ticks: 20, facelets: SOLVED, battery: 80, previous: [], needsAnswer: true },
    });
    message.fill(0x99, 7, 34);
    expect(folded(open().receive(sealQiyi(message)).events)).toBe(SOLVED);
  });
});

describe('turns that are lost', () => {
  it('recovers eleven, with their times', () => {
    const { cube, hear, events } = connected();
    const moves: Move[] = ['R', 'U', "R'", "U'", 'F', 'F', 'D', "L'", 'B', "D'", 'L'];
    moves.forEach((move) => cube.turn(move, 16));
    const heard = hear(cube.turn("B'", 16));
    expect(movesIn(heard)).toEqual([...moves, "B'"]);
    expect(heard.map((event) => (event.kind === 'move' ? event.cubeMs : 0))).toEqual(
      moves.concat("B'").map((_, index) => 625 + (index + 1) * 10),
    );
    expect(statesIn(events)).toHaveLength(1);
  });

  it('with more, says the state before the ones it has, then them', () => {
    const { cube, hear, events } = connected();
    const moves: Move[] = ['R', 'U', "R'", "U'", 'F', 'F', 'D', "L'", 'B', "D'", 'L', 'U'];
    moves.forEach((move) => cube.turn(move));
    const heard = hear(cube.turn('F'));
    expect(heard[0]).toEqual({ kind: 'state', facelets: turned(SOLVED, 'R') });
    expect(movesIn(heard)).toEqual([...moves.slice(1), 'F']);
    expect(folded(events)).toBe(cube.facelets);
    expect(hear(cube.turn('R')).map(({ kind }) => kind)).toEqual(['move']);
  });

  it("doesn't report what was turned before the connection", () => {
    const cube = createSimulatedQiyiCube({ address: ADDRESS });
    QIYI_QUARTERS.forEach((move) => cube.turn(move));
    const session = open();
    const [hello] = cube.write(session.start()[0]!);
    expect(statesIn(session.receive(hello!).events)).toEqual([cube.facelets]);
    expect(movesIn(session.receive(cube.turn('R')).events)).toEqual(['R']);
  });

  it('works without the hello, from the first turn on', () => {
    const cube = createSimulatedQiyiCube({ address: ADDRESS });
    const session = open();
    const [hello] = cube.write(session.start()[0]!);
    cube.turn('F');
    const received = session.receive(cube.turn('R'));
    expect(received.events.slice(0, 2)).toEqual([
      { kind: 'state', facelets: turned(SOLVED, 'F') },
      { kind: 'move', move: 'R', cubeMs: expect.any(Number) },
    ]);
    // Late, it is still acknowledged, and takes nothing back.
    const late = session.receive(hello!);
    expect(late.events).toEqual([]);
    expect(late.send).toHaveLength(1);
    expect(movesIn(session.receive(cube.turn('U')).events)).toEqual(['U']);
  });

  it('a state that came first already has the turn that comes late', () => {
    const { cube, session, hear, tell, events } = connected();
    const first = cube.turn('R');
    const second = cube.turn('U');
    const state = tell(session.request('state'));
    expect(statesIn(hear(...state))).toEqual([cube.facelets]);
    expect(hear(second, first)).toEqual([]);
    expect(movesIn(hear(cube.turn('F')))).toEqual(['F']);
    expect(folded(events)).toBe(cube.facelets);
  });

  it('even if it comes alone, and what it says is older than the state', () => {
    const { cube, session, hear, tell, events } = connected();
    const first = cube.turn('R');
    cube.turn('U');
    hear(...tell(session.request('state')));
    expect(hear(first)).toEqual([]);
    expect(movesIn(hear(cube.turn('F')))).toEqual(['F']);
    expect(folded(events)).toBe(cube.facelets);
  });

  it('a turn of a gap that comes late is not reported, even if it would fit', () => {
    const { cube, hear, events } = connected();
    const late = cube.turn('R');
    cube.turn("R'");
    // All the way round three faces: the cube is as it was, so the gap can't be seen.
    const round: Move[] = ['U', 'U', 'U', 'U', 'F', 'F', 'F', 'F', 'D', 'D', 'D', 'D'];
    const packets = round.map((move) => cube.turn(move));
    expect(movesIn(hear(packets.at(-1)!))).toEqual(round);
    expect(hear(late)).toEqual([]);
    expect(folded(events)).toBe(cube.facelets);
  });

  it('two turns swapped by the clock after a confirmation that was lost', () => {
    const { cube, session, hear, tell, events } = connected({ facelets: turned(SOLVED, 'F') });
    hear(cube.turn('L'));
    tell(session.reset());
    expect(hear(cube.turn("R'", -1))[0]).toEqual({ kind: 'state', facelets: SOLVED });
    expect(folded(events)).toBe(cube.facelets);
  });

  it('an old state takes nothing back', () => {
    const { cube, session, hear, tell, events } = connected();
    const state = tell(session.request('state'));
    hear(cube.turn('R'));
    expect(hear(...state)).toEqual([]);
    expect(folded(events)).toBe(cube.facelets);
  });

  it('a turn noted before the state was, but not in it, is reported', () => {
    const session = open();
    session.receive(sealQiyi(qiyiStateMessage(2, { ticks: 1000, facelets: SOLVED, battery: 90 })));
    const turn = { move: 'R' as const, ticks: 999 };
    const message = qiyiChangeMessage({
      ...{ ...turn, facelets: turned(SOLVED, 'R'), battery: 90, previous: [], needsAnswer: false },
    });
    expect(movesIn(session.receive(sealQiyi(message)).events)).toEqual(['R']);
  });

  it('both turns of a slice with the same time, or with times swapped', () => {
    for (const later of [0, -1, -5]) {
      const { cube, hear, events } = connected();
      hear(cube.turn('U'));
      hear(cube.turn('L'));
      expect(movesIn(hear(cube.turn("R'", later)))).toEqual(["R'"]);
      expect(movesIn(hear(cube.turn('F')))).toEqual(['F']);
      expect(folded(events)).toBe(cube.facelets);
      const times = events.flatMap((event) => (event.kind === 'move' ? [event.cubeMs!] : []));
      expect(times).toEqual([...times].sort((first, second) => first - second));
    }
  });

  it('a turn and its undoing, both lost, are not taken for nothing', () => {
    const { cube, hear } = connected({ facelets: turned(SOLVED, 'D') });
    cube.turn('R');
    cube.turn("R'");
    expect(movesIn(hear(cube.turn('U')))).toEqual(['R', "R'", 'U']);
  });

  it('a turn and its undoing said again after being reported are not reported again', () => {
    const { cube, hear } = connected({ facelets: turned(SOLVED, 'D') });
    const packets = (['R', "R'", 'R', "R'"] as Move[]).map((move) => cube.turn(move));
    hear(packets[3]!);
    for (const packet of packets) expect(hear(packet)).toEqual([]);
  });

  it('a blank previous turn is known by its code, not by its time', () => {
    const session = open();
    const start = 0xfffffff0;
    session.receive(sealQiyi(qiyiStateMessage(2, { ticks: start, facelets: SOLVED, battery: 90 })));
    const message = qiyiChangeMessage({
      ...{ move: 'U', ticks: 4, facelets: applied(SOLVED, ['R', 'U']), battery: 90 },
      previous: [{ move: 'R', ticks: 0xffffffff }],
      needsAnswer: false,
    });
    expect(session.receive(sealQiyi(message)).events).toEqual([
      { kind: 'move', move: 'R', cubeMs: 0xffffffff * 0.625 },
      { kind: 'move', move: 'U', cubeMs: 0x100000004 * 0.625 },
    ]);
  });

  it('the clock going back to zero changes nothing', () => {
    for (let start = 0; start < 14; start++) {
      const ticks = 0x100000000 - start * 100 - 50;
      const { cube, hear, events } = connected({ ticks });
      const moves: Move[] = ['R', 'U', "R'", "U'", 'F', 'D', "L'", 'B', "D'", 'L'];
      const packets = moves.map((move) => cube.turn(move, 100));
      hear(packets[0]!, packets[4]!, packets[9]!, packets[3]!, packets[0]!);
      expect(movesIn(events)).toEqual(moves);
      const times = events.flatMap((event) => (event.kind === 'move' ? [event.cubeMs!] : []));
      expect(times).toEqual(moves.map((_, index) => (ticks + (index + 1) * 100) * 0.625));
      hear(cube.turn('F', 100));
      expect(folded(events)).toBe(cube.facelets);
    }
  });

  it('and goes back as many times as it has to', () => {
    const { cube, hear, events } = connected();
    for (let count = 0; count < 9; count++) hear(cube.turn('R', 0x60000000));
    const times = events.flatMap((event) => (event.kind === 'move' ? [event.cubeMs!] : []));
    expect(times).toEqual(times.map((_, index) => (1000 + (index + 1) * 0x60000000) * 0.625));
  });
});

describe('what makes no sense', () => {
  it('a wrong checksum is refused', () => {
    const { cube, session, hear } = connected();
    const message = decryptQiyi(cube.turn('R'));
    for (const offset of [92, 93]) {
      const broken = [...message];
      broken[offset]! ^= 1;
      expect(session.receive(encryptQiyi(broken.slice(0, 94)))).toEqual(REFUSED);
    }
    expect(movesIn(hear(encryptQiyi(message.slice(0, 94))))).toEqual(['R']);
  });

  it('every byte that changes is noticed', () => {
    const { cube, session } = connected();
    const packet = cube.turn('R');
    for (let offset = 0; offset < packet.length; offset++) {
      const broken = [...packet];
      broken[offset]! ^= 1 << (offset % 8);
      expect(session.receive(broken)).toEqual(REFUSED);
    }
    expect(movesIn(session.receive(packet).events)).toEqual(['R']);
  });

  it('checksum right, content impossible', () => {
    const good = qiyiChangeMessage({
      ...{ move: 'R', ticks: 20, facelets: turned(SOLVED, 'R'), battery: 80 },
      ...{ previous: [], needsAnswer: false },
    });
    const changes: ((message: number[]) => void)[] = [
      (message) => (message[34] = 0),
      (message) => (message[34] = 13),
      (message) => (message[34] = 0xff),
      // A color that doesn't exist; ten of one; a center somewhere else.
      (message) => (message[7] = 0x36),
      (message) => (message[7] = 0x23),
      (message) => message.splice(7, 27, ...qiyiStateBytes(swappedCenters())),
      (message) => (message[0] = 0xfd),
    ];
    for (const change of changes) {
      const message = [...good];
      change(message);
      expect(open().receive(sealQiyi(message))).toEqual(REFUSED);
    }
    expect(open().receive(sealQiyi(good)).valid).toBe(true);
    const state = [...qiyiStateMessage(5, { ticks: 1, facelets: SOLVED, battery: 1 })];
    state[7] = 0x66;
    expect(open().receive(sealQiyi(state))).toEqual(REFUSED);
  });

  it('a length that the opcode never has', () => {
    const long = [...qiyiStateMessage(5, { ticks: 1, facelets: SOLVED, battery: 1 }), 0, 0];
    long[1] = 40;
    expect(open().receive(sealQiyi(long))).toEqual(REFUSED);
    for (const opcode of [5, 9]) {
      expect(open().receive(sealQiyi([0xfe, 8, opcode, 0, 0, 0]))).toEqual(REFUSED);
    }
  });

  it('noise, nothing, and messages that are not encrypted', () => {
    const random = randomOf(7);
    const session = open();
    expect(session.receive([])).toEqual(REFUSED);
    for (let count = 0; count < 600; count++) {
      const noise = Array.from({ length: 1 + random.below(120) }, () => random.below(256));
      expect(session.receive(noise)).toEqual(REFUSED);
    }
    const bare = [...qiyiStateMessage(2, { ticks: 1, facelets: SOLVED, battery: 1 }), 0, 0];
    expect(session.receive(bare)).toEqual(REFUSED);
    const hello = sealQiyi(qiyiStateMessage(2, { ticks: 1, facelets: SOLVED, battery: 1 }));
    expect(session.receive(hello).events).toHaveLength(2);
  });

  function swappedCenters(): Facelets {
    const letters = [...SOLVED];
    letters[4] = 'D';
    letters[31] = 'U';
    expect(isFacelets(letters.join(''))).toBe(false);
    return letters.join('');
  }
});

describe('notifications that are split or joined', () => {
  it('a message split anywhere', () => {
    for (let cut = 1; cut < 96; cut++) {
      const { cube, session } = connected();
      const packet = cube.turn('R');
      expect(session.receive(packet.slice(0, cut)).events).toEqual([]);
      const rest = session.receive(packet.slice(cut));
      expect(movesIn(rest.events)).toEqual(['R']);
      expect(rest.valid).toBe(true);
      expect(movesIn(session.receive(cube.turn('U')).events)).toEqual(['U']);
    }
  });

  it('in pieces of any size', () => {
    for (let size = 1; size < 96; size++) {
      const { cube, session } = connected();
      const bytes = [...cube.turn('R'), ...cube.turn('U'), ...cube.turn('F')];
      const events: SmartCubeEvent[] = [];
      for (let offset = 0; offset < bytes.length; offset += size) {
        events.push(...session.receive(bytes.slice(offset, offset + size)).events);
      }
      expect(movesIn(events)).toEqual(['R', 'U', 'F']);
    }
  });

  it('a piece is worth waiting for, and says nothing by itself', () => {
    const { cube, session } = connected();
    expect(session.receive(cube.turn('R').slice(0, 20))).toEqual(NOTHING);
  });

  it('several in one notification, also of other kinds', () => {
    const { cube, session, tell } = connected({ facelets: turned(SOLVED, 'R') });
    const packets = [cube.turn('U'), cube.turn("U'"), cube.turn("R'")];
    const bytes = [...packets.flat(), ...tell(session.request('state')).flat()];
    const received = session.receive(bytes);
    expect(received.events.map(({ kind }) => kind)).toEqual([
      ...['move', 'move', 'move', 'state', 'battery'],
    ]);
    expect(received.send).toHaveLength(1);
  });

  it('a broken one among good ones takes nothing with it', () => {
    const { cube, session } = connected();
    const packets = (['R', 'U', 'F'] as Move[]).map((move) => cube.turn(move));
    packets[1]![50]! ^= 4;
    const received = session.receive(packets.flat());
    expect(movesIn(received.events)).toEqual(['R', 'U', 'F']);
    expect(received.valid).toBe(true);
    const broken = cube.turn('D');
    broken[3]! ^= 1;
    expect(movesIn(session.receive([...broken, ...cube.turn('B')]).events)).toEqual(['D', 'B']);
  });

  it("a message whose end never comes doesn't take the next one with it", () => {
    for (let cut = 1; cut < 96; cut++) {
      const { cube, session } = connected();
      session.receive(cube.turn('R').slice(0, cut));
      expect(movesIn(session.receive(cube.turn('U')).events)).toEqual(['R', 'U']);
    }
  });

  it('what waited before a message that came whole is forgotten', () => {
    const { cube, session, tell } = connected();
    const [state] = tell(session.request('state'));
    expect(session.receive(cube.turn('R').slice(0, 16)).valid).toBe(true);
    expect(session.receive(state!).events).toHaveLength(2);
    expect(session.receive(new Array(16).fill(7))).toEqual(REFUSED);
  });

  it("a message whose beginning never came doesn't either", () => {
    for (let cut = 1; cut < 96; cut++) {
      const { cube, session } = connected();
      session.receive(cube.turn('R').slice(cut));
      expect(movesIn(session.receive(cube.turn('U')).events)).toEqual(['R', 'U']);
    }
  });
});

describe('hundreds of solves over a link that fails', () => {
  type Truth = { turns: QiyiTurn[]; after: Facelets[] };

  /** Random turns; two of a slice come with the same time now and then. */
  function turnsOf(
    cube: ReturnType<typeof createSimulatedQiyiCube>,
    random: ReturnType<typeof randomOf>,
    count: number,
    startTicks: number,
  ) {
    const truth: Truth = { turns: [], after: [] };
    const packets: number[][] = [];
    let ticks = startTicks;
    let last: Move | null = null;
    for (let index = 0; index < count; index++) {
      const move: Move = random.pick(QIYI_QUARTERS);
      const isSlice: boolean = last !== null && faceOf(move) === OPPOSITE[faceOf(last)];
      const later: number = isSlice && random.next() < 0.5 ? 0 : 1 + random.below(1500);
      packets.push(cube.turn(move, later));
      ticks += later;
      truth.turns.push({ move, ticks });
      truth.after.push(cube.facelets);
      // Not three at once: a face can't turn twice in one instant.
      last = later === 0 ? null : move;
    }
    return { truth, packets };
  }

  /** Follows what a session says against what really happened. */
  function createWitness(truth: Truth, start: Facelets) {
    let cube = start;
    let next = 0;
    let jumps = 0;
    let skipped = 0;
    return {
      get cube() {
        return cube;
      },
      get next() {
        return next;
      },
      get jumps() {
        return jumps;
      },
      get skipped() {
        return skipped;
      },
      hear(events: readonly SmartCubeEvent[]) {
        for (const event of events) {
          if (event.kind === 'state') {
            cube = event.facelets;
            jumps++;
          }
          if (event.kind !== 'move') continue;
          const index = truth.turns.findIndex(
            ({ move, ticks }, position) =>
              position >= next && move === event.move && ticks * 0.625 === event.cubeMs,
          );
          // Found at or after the place of the last one: in order, and never twice.
          expect(index).toBeGreaterThanOrEqual(next);
          skipped += index - next;
          next = index + 1;
          cube = turned(cube, event.move);
          expect(cube).toBe(truth.after[index]);
        }
      },
    };
  }

  type Link = { drop: number; repeat: number; delay: number; corrupt: number };

  function send(
    session: CubeSession,
    packets: readonly number[][],
    random: ReturnType<typeof randomOf>,
    link: Link,
    heard: (events: SmartCubeEvent[], index: number) => void,
  ) {
    let queue: { packet: number[]; index: number; due: number }[] = [];
    const flush = (now: number) => {
      const ready = queue.filter(({ due }) => due <= now);
      queue = queue.filter(({ due }) => due > now);
      for (const { packet, index } of ready) heard(session.receive(packet).events, index);
    };
    packets.forEach((packet, index) => {
      if (random.next() < link.corrupt) {
        const broken = [...packet];
        broken[random.below(broken.length)]! ^= 1 + random.below(255);
        expect(session.receive(broken)).toEqual(REFUSED);
      }
      if (random.next() >= link.drop) {
        const copies = random.next() < link.repeat ? 2 : 1;
        for (let copy = 0; copy < copies; copy++) {
          const isDelayed = random.next() < link.delay;
          queue.push({ packet, index, due: index + (isDelayed ? 1 + random.below(6) : 0) });
        }
      }
      flush(index);
    });
    flush(Infinity);
  }

  const links: [string, Link][] = [
    ['nothing fails', { drop: 0, repeat: 0, delay: 0, corrupt: 0 }],
    ['some are lost', { drop: 0.3, repeat: 0, delay: 0, corrupt: 0 }],
    ['many are repeated and swapped', { drop: 0, repeat: 0.5, delay: 0.5, corrupt: 0 }],
    ['everything fails', { drop: 0.35, repeat: 0.4, delay: 0.3, corrupt: 0.3 }],
    ['most are lost', { drop: 0.85, repeat: 0.3, delay: 0.3, corrupt: 0.3 }],
  ];

  it.each(links)('%s', (_, link) => {
    let recovered = 0;
    let gaps = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const random = randomOf(seed * 7919);
      // A third of them cross the end of the clock.
      const ticks = seed % 3 === 0 ? 0x100000000 - 1 - random.below(40_000) : random.below(1e9);
      const start = applied(SOLVED, [random.pick(QIYI_QUARTERS), random.pick(QIYI_QUARTERS)]);
      const { cube, session } = connected({ ticks, facelets: start });
      const { truth, packets } = turnsOf(cube, random, 60, ticks);
      const witness = createWitness(truth, start);
      let newest = -1;
      let isWhole = true;
      send(session, packets, random, link, (events, index) => {
        const isNews = index > newest;
        if (index - newest > 12) {
          isWhole = false;
          gaps++;
        }
        newest = Math.max(newest, index);
        if (!isNews) expect(events).toEqual([]);
        witness.hear(events);
        if (newest >= 0) expect(witness.cube).toBe(truth.after[newest]);
        // Everything up to the newest that came, and nothing else.
        expect(witness.next).toBe(newest + 1);
        if (isWhole) expect([witness.jumps, witness.skipped]).toEqual([0, 0]);
      });
      if (isWhole) recovered++;
    }
    expect(recovered).toBeGreaterThan(0);
    if (link.drop < 0.5) expect(gaps).toBe(0);
    if (link.drop > 0.8) expect(gaps).toBeGreaterThan(20);
  });

  it('with states asked for in between, and pieces of any size', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const random = randomOf(seed * 104_729);
      const { cube, session, tell } = connected({ ticks: 0xffffff00 - random.below(30_000) });
      let believed = cube.facelets;
      let lastMs = -Infinity;
      const pass = (bytes: readonly number[]) => {
        const events: SmartCubeEvent[] = [];
        let offset = 0;
        while (offset < bytes.length) {
          const size = random.next() < 0.5 ? bytes.length : 1 + random.below(bytes.length);
          events.push(...session.receive(bytes.slice(offset, offset + size)).events);
          offset += size;
        }
        believed = folded(events, believed);
        for (const event of events) {
          if (event.kind !== 'move') continue;
          expect(event.cubeMs!).toBeGreaterThan(lastMs);
          lastMs = event.cubeMs!;
        }
      };
      for (let count = 0; count < 50; count++) {
        const packet = cube.turn(random.pick(QIYI_QUARTERS), 1 + random.below(900));
        if (random.next() < 0.6) {
          pass(packet);
          expect(believed).toBe(cube.facelets);
        }
        if (random.next() < 0.15) {
          pass(tell(session.request('state')).flat());
          expect(believed).toBe(cube.facelets);
        }
      }
    }
  });

  it('solved by a slice too fast to be said, with turns lost around it', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const random = randomOf(seed * 15_485_863);
      const slice = random.pick([
        ['L', "R'"],
        ["L'", 'R'],
        ['U', "D'"],
        ["U'", 'D'],
        ['F', "B'"],
        ["F'", 'B'],
        ["B'", 'F'],
        ["R'", 'L'],
      ] as [Move, Move][]);
      const moves = Array.from({ length: 6 }, () => random.pick(QIYI_QUARTERS));
      const start = applied(SOLVED, inverted([...moves, ...slice]));
      const { cube, hear, events } = connected({ facelets: start });
      for (const move of moves) {
        const packet = cube.turn(move, 1 + random.below(400));
        if (random.next() < 0.6) hear(packet);
      }
      const solving = cube.slice(slice, random.next() < 0.5, 1 + random.below(400));
      hear(solving);
      expect(movesIn(events)).toEqual([...moves, ...slice]);
      expect(folded(events)).toBe(SOLVED);
      if (random.next() < 0.5) expect(hear(solving)).toEqual([]);
      const after = Array.from({ length: 5 }, () => random.pick(QIYI_QUARTERS));
      after.forEach((move, index) => {
        const packet = cube.turn(move, 20 + random.below(400));
        if (index === 4 || random.next() < 0.5) hear(packet);
      });
      expect(movesIn(events)).toEqual([...moves, ...slice, ...after]);
      expect(statesIn(events)).toHaveLength(1);
      expect(folded(events)).toBe(cube.facelets);
    }
  });
});

describe('names', () => {
  it.each([
    'QY-QYSC-S-A0E6',
    'XMD-TornadoV4-i-034C',
    'QY-QYSC-A-2513',
    'QY-MProV3-i-1B8C',
    'QY-MProV3-I-1B8C',
    'QY-QYSC-S-A0E6\0\0',
    'QY-QYSC-S-A0E6  ',
    ' QY-QYSC-S-A0E6\r\n',
    'XMD-TornadoV4-i-034C\u0000�',
    'xmd-tornadov4-i-034c',
  ])('%j is a cube', (name) => expect(isQiyiCubeName(name)).toBe(true));

  it.each([
    '',
    'QY-QYSC-S',
    'QY-QYSC-S-A0E',
    'QY-QYSC-S-A0E6F',
    'QY-QYSC-S-A0G6',
    'QY-QYSC-S-A0E6-',
    'QY-Timer-A0E6',
    'QY-Timer-V2-08A8',
    'QY-Adapter-A0E6',
    'QY-A0E6',
    'XMD-A0E6',
    'My QY-QYSC-S-A0E6',
    'GAN-A0E6',
    'GAN12uiFP-A0E6',
  ])('%j is not', (name) => expect(isQiyiCubeName(name)).toBe(false));
});

describe('the address', () => {
  it('ends as the name does', () => {
    expect(qiyiAddress('QY-QYSC-S-A0E6')).toEqual([0xcc, 0xa3, 0, 0, 0xa0, 0xe6]);
    expect(qiyiAddress(' XMD-TornadoV4-i-034C  ')).toEqual([0xcc, 0xa3, 0, 0, 0x03, 0x4c]);
    expect(qiyiAddress('QY-QYSC-S-a0e6\0\0')).toEqual([0xcc, 0xa3, 0, 0, 0xa0, 0xe6]);
  });

  it('isn’t guessed for anything else', () => {
    for (const name of ['QY-Timer-1234', 'GAN-A0E6', '', 'QY-QYSC-S-A0E', 'XMD-034C']) {
      expect(qiyiAddress(name)).toBeNull();
    }
  });
});
