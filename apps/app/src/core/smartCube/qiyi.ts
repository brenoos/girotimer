/**
 * QiYi and XMD smart cubes. One characteristic carries both ways. Before
 * encryption a message is
 *
 *   FE  length  content  checksum(2, little endian)  zeros up to a multiple of 16
 *
 * where `length` counts everything but the zeros and the checksum is
 * CRC-16/MODBUS of all that comes before it. Each block of 16 bytes is then
 * encrypted on its own with AES-128 and a key that is the same in every cube.
 *
 * What the cube says begins with an opcode and the cube's clock (4 bytes, big
 * endian):
 *
 *   02  hello         clock  state(27)  ?  battery
 *   03  turn          clock  state(27)  turn  battery  previous turns(11 × 5)  needs an answer
 *   04  synchronized  clock  state(27)  ?  battery
 *   05  state         clock  state(27)  ?  battery
 *
 * A previous turn is its clock and its code, oldest first; FF where there is
 * none. The state is 54 colors of 4 bits, the lower half of each byte first,
 * face by face in our own order.
 *
 * What is said to the cube: hello with its address backwards (before it the
 * cube answers nothing), "set your state", "say your state" and the
 * acknowledgement, which repeats the opcode and the clock of what it answers.
 * The hello is always acknowledged; a turn only when it asks, which it does
 * when the cube became solved.
 *
 * Independent implementation, written only from the public description of the
 * protocol by Flying-Toast: codeberg.org/Flying-Toast/qiyi_smartcube_protocol
 */
import { createAes128 } from '../bluetooth/aes';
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

import type { CubeProtocol, CubeSession, Packet, Received, SmartCubeEvent } from './types';

export const QIYI_CUBE_SERVICE = '0000fff0-0000-1000-8000-00805f9b34fb';
export const QIYI_CUBE_CHARACTERISTIC = '0000fff6-0000-1000-8000-00805f9b34fb';

const KEY = [87, 177, 249, 171, 205, 90, 232, 167, 156, 185, 140, 231, 87, 140, 81, 8];
const BLOCK = 16;
const START = 0xfe;

/**
 * The description says the clock is "in units of 1.6 milliseconds" and, right
 * after, to divide it by 1.6 to have milliseconds. Both can't be: a unit of
 * 1.6 ms would be multiplied. Its one example with more than one turn has L'
 * and L 1064 units apart, then U' and U 1082 apart. Dividing makes each pair
 * 665 and 676 ms, a turn and its undoing at ease; multiplying, 1702 and
 * 1731 ms. Dividing is also the only instruction given, and makes the unit
 * 0.625 ms, the tick Bluetooth radios count in. So it is 1.6 units in a
 * millisecond, not 1.6 milliseconds in a unit.
 */
const MS_PER_TICK = 0.625;

const HELLO = 0x02;
const TURN = 0x03;
const SYNCHRONIZED = 0x04;
const STATE = 0x05;

/** How long each message of the cube is, without the zeros at its end. */
const LENGTHS: ReadonlyMap<number, number> = new Map([
  [HELLO, 38],
  [TURN, 94],
  [SYNCHRONIZED, 38],
  [STATE, 38],
]);

/** The least a message of the cube can have: start, length, opcode, clock and checksum. */
const SHORTEST = 9;

const CLOCK_AT = 3;
const STATE_AT = 7;
const STATE_SIZE = 27;
const TURN_AT = 34;
const BATTERY_AT = 35;
const PREVIOUS_AT = 36;
const PREVIOUS_SIZE = 5;
const PREVIOUS_COUNT = 11;
const NEEDS_ANSWER_AT = 91;

/** The face of each color's number: orange, red, yellow, white, green, blue. */
const COLORS = 'LRDUFB';

/** The turn of each code, from 1 on. */
const TURNS: readonly Move[] = ["L'", 'L', "R'", 'R', "D'", 'D', "U'", 'U', "F'", 'F', "B'", 'B'];

/** What the description's example has where it doesn't know the meaning (any bytes do, it says). */
const HELLO_UNKNOWN = [0x00, 0x6b, 0x01, 0x00, 0x00, 0x22, 0x06, 0x00, 0x02, 0x08, 0x00];
const SYNCHRONIZE_UNKNOWN = [0x04, 0x17, 0x88, 0x8b, 0x31];

const cipher = createAes128(KEY);

/** Puts start, length, checksum and zeros around `content`, and encrypts it. */
function packetOf(content: readonly number[]): Packet {
  const message = [START, content.length + 4, ...content];
  const checksum = crc16Modbus(message);
  message.push(checksum & 0xff, checksum >> 8);
  while (message.length % BLOCK !== 0) message.push(0);
  const packet: Packet = [];
  for (let offset = 0; offset < message.length; offset += BLOCK) {
    packet.push(...cipher.encryptBlock(message.slice(offset, offset + BLOCK)));
  }
  return packet;
}

function writtenFacelets(facelets: Facelets): number[] {
  return Array.from(
    { length: STATE_SIZE },
    (_, index) =>
      COLORS.indexOf(facelets[index * 2]!) | (COLORS.indexOf(facelets[index * 2 + 1]!) << 4),
  );
}

function readFacelets(message: readonly number[]): Facelets | null {
  let facelets = '';
  for (let index = 0; index < STATE_SIZE; index++) {
    const pair = message[STATE_AT + index]!;
    facelets += (COLORS[pair & 0x0f] ?? '?') + (COLORS[pair >> 4] ?? '?');
  }
  return isFacelets(facelets) ? facelets : null;
}

function readClock(message: readonly number[], offset: number): number {
  return message.slice(offset, offset + 4).reduce((clock, byte) => clock * 256 + byte, 0);
}

/** Decrypts `length` bytes of a message that begins at `offset`. */
function decrypted(bytes: readonly number[], offset: number, length: number): number[] {
  const message: number[] = [];
  for (let block = offset; message.length < length; block += BLOCK) {
    message.push(...cipher.decryptBlock(bytes.slice(block, block + BLOCK)));
  }
  return message.slice(0, length);
}

type Reading =
  | { kind: 'message'; message: number[]; size: number }
  /** A message begins here, and the rest of it hasn't come. */
  | { kind: 'incomplete' }
  /** Too few bytes to tell. */
  | { kind: 'unknown' }
  | { kind: 'nonsense' };

function readAt(bytes: readonly number[], offset: number): Reading {
  const available = bytes.length - offset;
  if (available < BLOCK) return { kind: 'unknown' };
  const [start, length, opcode] = decrypted(bytes, offset, 3) as [number, number, number];
  const expected = LENGTHS.get(opcode);
  if (start !== START || length < SHORTEST || length !== (expected ?? length)) {
    return { kind: 'nonsense' };
  }
  const size = Math.ceil(length / BLOCK) * BLOCK;
  if (available < size) return { kind: expected === undefined ? 'nonsense' : 'incomplete' };
  const message = decrypted(bytes, offset, length);
  const checksum = message[length - 2]! | (message[length - 1]! << 8);
  if (crc16Modbus(message.slice(0, length - 2)) !== checksum) return { kind: 'nonsense' };
  return { kind: 'message', message, size };
}

/**
 * Takes messages out of notifications. The description doesn't speak of
 * splitting (a message seems to fit a notification), but nothing is lost if a
 * link splits one or joins several: a message may begin where a notification
 * does, at any whole block of it, or where another message ended, and it is
 * the checksum that says whether it did.
 */
function createReader() {
  let pending: readonly number[] = [];
  /** Where in `pending` a message may have begun. */
  let starts: number[] = [];

  return (bytes: readonly number[]): { messages: number[][]; valid: boolean } => {
    const from = pending.length;
    const all = [...pending, ...bytes];
    const open = [...starts];
    if (bytes.length > 0) open.push(from);
    for (let start = from + BLOCK; start + BLOCK <= all.length; start += BLOCK) open.push(start);

    const messages: number[][] = [];
    let waiting: { start: number; kind: 'incomplete' | 'unknown' }[] = [];
    while (open.length > 0) {
      const start = open.shift()!;
      const reading = readAt(all, start);
      if (reading.kind === 'message') {
        messages.push(reading.message);
        const end = start + reading.size;
        // What was waiting before it will never be completed.
        waiting = [];
        while (open.length > 0 && open[0]! <= end) open.shift();
        if (end < all.length) open.unshift(end);
      } else if (reading.kind !== 'nonsense') {
        waiting.push({ start, kind: reading.kind });
      }
    }

    const first = waiting[0]?.start ?? all.length;
    pending = all.slice(first);
    starts = waiting.map(({ start }) => start - first);
    const valid = messages.length > 0 || waiting.some(({ kind }) => kind === 'incomplete');
    return { messages, valid };
  };
}

/** A turn as the cube noted it. `ticks` doesn't go back to zero as the cube's own clock does. */
type Turn = { move: Move; ticks: number };

type Change = {
  ticks: number;
  move: Move;
  /** Oldest first, only the ones there are. */
  previous: Turn[];
  facelets: Facelets;
  /** The cube asks for an answer, which means it is solved. */
  solved: boolean;
};

const before = (facelets: Facelets, turns: readonly Turn[]) =>
  applied(facelets, inverted(turns.map(({ move }) => move)));

/**
 * The turns that end in a solved cube: none, one, or one on each side of a
 * slice (their order is lost, and doesn't matter). Null when it takes others.
 */
function finishing(facelets: Facelets): Move[] | null {
  if (facelets === SOLVED) return [];
  const last = TURNS.find((move) => turned(facelets, move) === SOLVED);
  if (last) return [last];
  for (const first of TURNS) {
    const opposite = OPPOSITE[faceOf(first)];
    const second = TURNS.find(
      (move) => faceOf(move) === opposite && applied(facelets, [first, move]) === SOLVED,
    );
    if (second) return [first, second];
  }
  return null;
}

/** Reported turns kept to know the ones that come again. */
const REMEMBERED = 64;

/**
 * Follows the cube: from each turn and the ones before it, finds which are new.
 * The clock proposes and the state confirms: new turns are the ones that lead
 * from the cube as it was known to the cube as it says it is. When none do
 * (more turns were lost than a message repeats, or the cube was synchronized
 * meanwhile), it says the state right before the turns it has, then the turns.
 */
function createFollower() {
  let known: Facelets | null = null;
  let clock: number | null = null;
  /** When the last state that was not a turn's was said. */
  let stateTicks = -Infinity;
  /** When the newest turn was made. */
  let turnTicks = -Infinity;
  let reported: Turn[] = [];
  /** Turns the cube never said, deduced from its being solved. */
  let supposed: Move[] = [];
  /** Whether what came last was a state, not a turn. */
  let toldState = false;
  let cubeMs = -Infinity;

  const isReported = (turn: Turn) =>
    reported.some(({ move, ticks }) => move === turn.move && ticks === turn.ticks);

  function advance(ticks: number) {
    clock = Math.max(clock ?? ticks, ticks);
  }

  function moved({ move, ticks }: Turn): SmartCubeEvent {
    cubeMs = Math.max(cubeMs, ticks * MS_PER_TICK);
    return { kind: 'move', move, cubeMs };
  }

  /** Takes note of `turns` as seen. */
  function note(turns: readonly Turn[], facelets: Facelets) {
    reported = [...reported, ...turns].slice(-REMEMBERED);
    for (const { ticks } of turns) {
      turnTicks = Math.max(turnTicks, ticks);
      advance(ticks);
    }
    known = facelets;
    supposed = [];
    toldState = false;
  }

  /** The cube is solved, and `turns` don't take it there: it left some unsaid. */
  function solvedBy(turns: readonly Turn[]): SmartCubeEvent[] {
    const missing = finishing(
      applied(
        known!,
        turns.map(({ move }) => move),
      ),
    );
    const events = turns.map(moved);
    note(turns, SOLVED);
    if (!missing) return [...events, { kind: 'state', facelets: SOLVED }];
    supposed = missing;
    return [
      ...events,
      ...missing.map((move): SmartCubeEvent => ({ kind: 'move', move, cubeMs: null })),
    ];
  }

  /** The state as the cube says it; null when it is older than what is known. */
  function tell(facelets: Facelets, cubeTicks: number): SmartCubeEvent[] | null {
    const ticks = unwrapped(cubeTicks, cubeTicks);
    if (ticks < Math.max(stateTicks, turnTicks)) return null;
    known = facelets;
    stateTicks = ticks;
    advance(ticks);
    supposed = [];
    toldState = true;
    return [{ kind: 'state', facelets }];
  }

  /** The cube's clock goes back to zero at 32 bits; the nearest reading to the last one is right. */
  function unwrapped(cubeTicks: number, reference: number): number {
    const nearby = clock ?? reference;
    return nearby + ((cubeTicks - nearby) | 0);
  }

  /** The events of a turn; null when it is older than what is known. */
  function change({ ticks, move, previous, facelets, solved }: Change): SmartCubeEvent[] | null {
    const current: Turn = { move, ticks: unwrapped(ticks, ticks) };
    const all: Turn[] = [
      ...previous.map((turn) => ({ move: turn.move, ticks: unwrapped(turn.ticks, ticks) })),
      current,
    ];

    if (known === null) {
      note(all, facelets);
      return [{ kind: 'state', facelets: before(facelets, [current]) }, moved(current)];
    }

    const last = all.findLastIndex(isReported);
    const newest = reported.at(-1);
    const follows =
      last >= 0 && newest?.move === all[last]!.move && newest.ticks === all[last]!.ticks;
    const unseen = all.slice(last + 1);

    if (unseen.length === 0) {
      // The turn is known. It may be said again only to say the cube is solved.
      return solved && follows && !toldState && known !== SOLVED ? solvedBy([]) : null;
    }

    // Older than the newest turn, and not right after it: the turn of a gap, too late to matter.
    // (Right after it, the cube's clock swapped the two, as it may in a slice.)
    if (current.ticks < turnTicks && !follows) return null;

    const older = unseen.findLastIndex((turn) => turn.ticks <= stateTicks) + 1;
    const fresh = unseen.slice(older);
    // First the ones the clock says. Then also the ones it says the state had, if it hadn't.
    const choices = Array.from({ length: older + 1 }, (_, count) => unseen.slice(older - count));
    // And last without the ones that were deduced, if the cube noted them after all.
    for (let count = 1; count <= supposed.length && count <= fresh.length; count++) {
      if (!supposed.includes(fresh[count - 1]!.move)) break;
      choices.push(fresh.slice(count));
    }
    const found = choices.find((turns) => before(facelets, turns) === known);
    if (found) {
      note(unseen, facelets);
      return found.map(moved);
    }

    if (fresh.length === 0) return null;
    const isWhole =
      fresh.length < all.length || (reported.length === 0 && previous.length < PREVIOUS_COUNT);
    if (solved && isWhole) return solvedBy(fresh);
    note(unseen, facelets);
    return [{ kind: 'state', facelets: before(facelets, fresh) }, ...fresh.map(moved)];
  }

  return { tell, change };
}

function readChange(message: readonly number[]): Change | null {
  const move = TURNS[message[TURN_AT]! - 1];
  const solved = message[NEEDS_ANSWER_AT] === 1;
  // Solved by slices fast enough, the cube asks for the answer with the state
  // of a moment before. Asking is what tells the truth.
  const facelets = solved ? SOLVED : readFacelets(message);
  if (!move || !facelets) return null;
  const previous: Turn[] = [];
  for (let index = PREVIOUS_COUNT - 1; index >= 0; index--) {
    const offset = PREVIOUS_AT + index * PREVIOUS_SIZE;
    // Told by the code alone: FF FF FF FF is a time like any other.
    const previousMove = TURNS[message[offset + 4]! - 1];
    if (!previousMove) break;
    previous.unshift({ move: previousMove, ticks: readClock(message, offset) });
  }
  return { ticks: readClock(message, CLOCK_AT), move, previous, facelets, solved };
}

function openSession(address: readonly number[]): CubeSession {
  if (address.length !== 6) throw new Error('A QiYi cube needs its six-byte address');
  const read = createReader();
  const follower = createFollower();
  let battery: number | null = null;

  /** Said whenever the cube was asked something, and with turns only when it changes. */
  function batteryOf(message: readonly number[], always: boolean): SmartCubeEvent[] {
    const percent = message[BATTERY_AT]!;
    if (percent > 100 || (percent === battery && !always)) return [];
    battery = percent;
    return [{ kind: 'battery', percent }];
  }

  function understand(message: readonly number[]): Received {
    const opcode = message[2]!;
    // Opcode and clock, as they came.
    const acknowledgement = () => packetOf(message.slice(2, STATE_AT));
    if (!LENGTHS.has(opcode)) return { events: [], send: [], valid: true };

    if (opcode === TURN) {
      const change = readChange(message);
      if (!change) return { events: [], send: [], valid: false };
      const turns = follower.change(change);
      return {
        events: turns ? [...turns, ...batteryOf(message, false)] : [],
        send: change.solved ? [acknowledgement()] : [],
        valid: true,
      };
    }

    const facelets = readFacelets(message);
    if (!facelets) return { events: [], send: [], valid: false };
    const state = follower.tell(facelets, readClock(message, CLOCK_AT));
    return {
      events: state ? [...state, ...batteryOf(message, true)] : [],
      send: opcode === HELLO ? [acknowledgement()] : [],
      valid: true,
    };
  }

  return {
    start: () => [packetOf([...HELLO_UNKNOWN, ...[...address].reverse()])],
    receive: (bytes) => {
      const { messages, valid } = read(bytes);
      const understood = messages.map(understand);
      return {
        events: understood.flatMap(({ events }) => events),
        send: understood.flatMap(({ send }) => send),
        valid: valid && (messages.length === 0 || understood.some((received) => received.valid)),
      };
    },
    // One message answers both: the battery comes with the state.
    request: () => [packetOf([0x05, 0x05, 0x05, 0x05, 0x05])],
    reset: () => [packetOf([...SYNCHRONIZE_UNKNOWN, ...writtenFacelets(SOLVED), 0x00, 0x00])],
    // Each packet tells the last turns again.
    afterTurns: () => [],
  };
}

export const qiyiProtocol: CubeProtocol = {
  brand: 'qiyi',
  service: QIYI_CUBE_SERVICE,
  state: QIYI_CUBE_CHARACTERISTIC,
  command: QIYI_CUBE_CHARACTERISTIC,
  piece: BLOCK,
  needsAddress: true,
  open: openSession,
};

/**
 * Whether a device announced by this name is a cube of this protocol. The
 * description says nothing about names; the ones seen are "QY-QYSC-S-A0E6",
 * "QY-MProV3-i-1B8C" and "XMD-TornadoV4-i-034C": the maker, the model, and the
 * end of the address. So any model of QiYi's is taken, but its timers
 * ("QY-Timer…", "QY-Adapter…"), and the services say whether it is a cube.
 * Anything may follow the name, if it can't be part of it.
 */
export function isQiyiCubeName(name: string): boolean {
  return /^(QY-(?!Timer|Adapter)[A-Z0-9]+(-[A-Z0-9]+)*|XMD(-[A-Z0-9]+)+)-[0-9A-F]{4}(?![A-Z0-9-])/i.test(
    name.trimStart(),
  );
}

/**
 * The address of a cube, most significant byte first, from its name: these
 * cubes end their names with the last two bytes of it, and the first four are
 * the same in all of them.
 */
export function qiyiAddress(name: string): number[] | null {
  if (!isQiyiCubeName(name)) return null;
  const digits = /-([0-9A-F]{2})([0-9A-F]{2})(?![A-Z0-9-])/i.exec(name)!;
  return [0xcc, 0xa3, 0x00, 0x00, parseInt(digits[1]!, 16), parseInt(digits[2]!, 16)];
}
