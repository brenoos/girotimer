import { describe, expect, it } from 'vitest';

import { analyze, ANALYSIS_VERSION, countTurns } from './analysis';
import {
  caseFacelets,
  casesOf,
  HOLDS,
  recognizeOll,
  recognizePair,
  recognizePll,
  SLOTS,
  type CaseKind,
} from './cases';
import {
  applied,
  faceOf,
  FACES,
  inverted,
  merged,
  moveOf,
  OPPOSITE,
  parseMoves,
  quartersOf,
  SOLVED,
  turned,
  type Face,
  type Facelets,
  type Move,
} from './state';
import { STEP_IDS, type Analysis, type Step, type StepId, type TimedMove } from './types';

const moves = (text: string): Move[] => parseMoves(text)!;

let seed = 1;
function random(limit: number): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return Math.floor((seed / 4294967296) * limit);
}
const oneOf = <Item>(items: readonly Item[]): Item => items[random(items.length)]!;

/**
 * The items in a random order. Not with `sort` and a random comparison: how
 * often it compares changes with the JavaScript engine, and so would every
 * draw after it (Node 22 on CI and 26 here drew different solves).
 */
function shuffled<Item>(items: readonly Item[]): Item[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = random(index + 1);
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}
const chance = (percent: number) => random(100) < percent;

/** Turns one after the other, a fifth of a second apart. */
const timed = (sequence: readonly Move[]): TimedMove[] =>
  sequence.map((move, index) => ({ move, at: index * 200 }));

/** The cube that `sequence` solves. */
const before = (sequence: readonly Move[]): Facelets => applied(SOLVED, inverted(sequence));

const analyzed = (sequence: readonly Move[], durationMs?: number): Analysis =>
  analyze(before(sequence), timed(sequence), durationMs);

const endsOf = ({ steps }: Analysis) => steps.map(({ to }) => to);
const casesIn = ({ steps }: Analysis) => steps.map((step) => step.case);

/** What must be so whatever the solve. */
function checkSums(analysis: Analysis, sequence: readonly TimedMove[]): string[] {
  const problems: string[] = [];
  const check = (holds: boolean, problem: string) => {
    if (!holds) problems.push(problem);
  };
  const { steps, cross, duration } = analysis;
  check(analysis.version === ANALYSIS_VERSION, 'version');
  check(analysis.turns === countTurns(sequence.map(({ move }) => move)), 'turns');
  if (cross === null) {
    check(steps.length === 0, 'steps of nothing');
    return problems;
  }
  check(steps.map(({ id }) => id).join() === STEP_IDS.join(), 'ids');
  let from = 0;
  let total = 0;
  for (const step of steps) {
    check(step.from === from && step.to >= step.from, `${step.id} follows`);
    const values = [step.recognition, step.execution, step.turns];
    check(
      values.every((value) => Number.isInteger(value) && value >= 0),
      `${step.id} whole`,
    );
    if (step.from === step.to) {
      check(values.every((value) => value === 0) && step.case === null, `${step.id} skipped`);
    }
    from = step.to;
    total += step.recognition + step.execution;
  }
  check(from === sequence.length, 'all the turns');
  check(total === duration, 'sum');
  return problems;
}

// Solves are written for hands that hold the cross at the bottom, then told as the
// cube would: for a cross on any face.

const AROUND: Record<Face, Face> = { F: 'R', R: 'B', B: 'L', L: 'F', U: 'U', D: 'D' };

const renamed = (sequence: readonly Move[], name: (face: Face) => Face): Move[] =>
  sequence.map((move) => moveOf(name(faceOf(move)), quartersOf(move))!);

/** The same algorithm for another slot, or from another side: 0 to 3 quarters around. */
function fromSide(sequence: readonly Move[], quarters: number): Move[] {
  if (quarters === 0) return [...sequence];
  return fromSide(
    renamed(sequence, (face) => AROUND[face]),
    quarters - 1,
  );
}

const fromHands = (sequence: readonly Move[], cross: Face): Move[] =>
  renamed(sequence, (face) => FACES.find((each) => HOLDS[cross][each] === face)!);

/** Stickers of the pairs' slots with the cross on D: front right, back right, back left, front left. */
const PAIRS = [
  [29, 26, 15, 23, 12],
  [35, 17, 51, 14, 48],
  [33, 42, 53, 39, 50],
  [27, 24, 44, 21, 41],
];
const CROSS = [28, 25, 32, 16, 34, 52, 30, 43];
const whole = (facelets: Facelets, stickers: readonly number[]) =>
  stickers.every((index) => facelets[index] === SOLVED[index]);
const crossDone = (facelets: Facelets) => whole(facelets, CROSS);

const aroundTop = (): Move[] => {
  const move = moveOf('U', random(4));
  return move ? [move] : [];
};

type Part = { id: StepId; moves: Move[]; name: string | null; side?: number };

function casePart(id: StepId, kind: CaseKind, side: number): Part {
  const { name, algorithm } = oneOf(casesOf(kind));
  return { id, name, side, moves: [...aroundTop(), ...fromSide(algorithm, side)] };
}

function randomMoves(count: number, faces: readonly Face[] = FACES): Move[] {
  const result: Move[] = [];
  while (result.length < count) {
    result.push(moveOf(oneOf(faces), 1 + random(3))!);
    if (merged(result).length < result.length) result.pop();
  }
  return result;
}

/**
 * A sequence that ends at `goal` and, on the way there, satisfies `avoided` at
 * no moment but the last.
 */
function leadingTo(
  goal: Facelets,
  count: number,
  avoided: (facelets: Facelets) => boolean,
  faces: readonly Face[] = FACES,
): Move[] {
  for (;;) {
    const undone = randomMoves(count, faces);
    let facelets = goal;
    const fits = undone.every((move) => {
      facelets = turned(facelets, move);
      return !avoided(facelets);
    });
    if (fits) return inverted(undone);
  }
}

type Skips = { xcross?: boolean; oll?: boolean; pll?: boolean; lastTurn?: boolean };

/** A whole CFOP solve, in parts. */
function cfop({ xcross, oll, pll, lastTurn = true }: Skips = {}): Part[] {
  const slots = shuffled([0, 1, 2, 3]);
  const parts: Part[] = slots.map((slot, index) => casePart(STEP_IDS[index + 1]!, 'f2l', slot));
  if (xcross) parts[0] = { id: 'pair1', moves: [], name: null };
  parts.push(oll ? { id: 'oll', moves: [], name: null } : casePart('oll', 'oll', random(4)));
  const last: Part = pll ? { id: 'pll', moves: [], name: null } : casePart('pll', 'pll', random(4));
  parts.push({ ...last, moves: merged([...last.moves, ...(lastTurn ? aroundTop() : [])]) });
  const goal = before(parts.flatMap((part) => part.moves));
  // Nothing done before the last turn of the cross, but for the pairs it may come with.
  const cross = leadingTo(goal, 5 + random(6), crossDone);
  return [{ id: 'cross', moves: cross, name: null }, ...parts];
}

/** How far the cube is, with the cross on D: 1 with the cross, then one more for each pair and the OLL. */
function progressOf(facelets: Facelets): number {
  if (!crossDone(facelets)) return 0;
  const pairs = PAIRS.filter((stickers) => whole(facelets, stickers)).length;
  return pairs === 4 && whole(facelets, [0, 1, 2, 3, 5, 6, 7, 8]) ? 6 : 1 + pairs;
}

/** No part gets to what it's for before its last turn: what was put in it doesn't, by chance. */
function inOrder(parts: readonly Part[]): boolean {
  const sequence = parts.flatMap((part) => part.moves);
  const states = [before(sequence)];
  for (const move of sequence) states.push(turned(states[states.length - 1]!, move));
  let from = 0;
  return parts.every((part) => {
    const to = from + part.moves.length;
    const start = progressOf(states[from]!);
    const early = states.slice(from, to).some((facelets) => progressOf(facelets) > start);
    from = to;
    return part.id === 'pll' || part.moves.length === 0 || !early;
  });
}

function byHand(parts: readonly Part[]): Part[] {
  for (;;) {
    const made = parts.map(humanized);
    if (inOrder(made)) return made;
  }
}

/** What hands really do: half turns in two quarters, regrips, mistakes undone. */
function humanized(part: Part): Part {
  if (part.moves.length < 2) return part;
  const cut = 1 + random(part.moves.length - 1);
  const start = part.moves.slice(0, cut);
  const rest = part.moves.slice(cut);
  const extra: Move[] = [];
  // Between two turns of other faces, so that nothing of the part happens in it.
  const around = [start[start.length - 1]!, rest[0]!].map(faceOf);
  const away = FACES.filter((face) =>
    around.every((other) => other !== face && OPPOSITE[other] !== face),
  );
  if (chance(20) && away.length > 0) {
    const face = oneOf(away);
    extra.push(face, moveOf(face, 3)!);
  } else if (chance(20) && away.length > 0) {
    const mistake = randomMoves(2, away);
    extra.push(...mistake, ...inverted(mistake));
  }
  const split = [...start, ...extra, ...rest].flatMap((move): Move[] => {
    if (quartersOf(move) !== 2 || chance(30)) return [move];
    const face = faceOf(move);
    return chance(50) ? [face, face] : [moveOf(face, 3)!, moveOf(face, 3)!];
  });
  return { ...part, moves: split };
}

/** The same order, in any: turns with their times, and what each step should be. */
function played(parts: readonly Part[], cross: Face) {
  let at = 0;
  let first = true;
  const solve: TimedMove[] = [];
  const expected: Step[] = [];
  for (const part of parts) {
    const from = solve.length;
    const began = at;
    let start = at;
    part.moves.forEach((move, index) => {
      const wait = index === 0 ? 100 + random(1500) : 30 + random(250);
      at = first ? 0 : at + wait;
      first = false;
      if (index === 0) start = at;
      solve.push({ move, at });
    });
    expected.push({
      id: part.id,
      recognition: start - began,
      execution: at - start,
      from,
      to: solve.length,
      turns: countTurns(part.moves),
      case: part.name,
    });
  }
  const turns = fromHands(
    solve.map(({ move }) => move),
    cross,
  );
  return {
    scrambled: before(turns),
    solve: solve.map(({ at: time }, index): TimedMove => ({ move: turns[index]!, at: time })),
    expected,
  };
}

/** The right analysis of these parts, with the first problem found or null. */
function problemWith(parts: readonly Part[], cross: Face): string | null {
  const { scrambled, solve, expected } = played(parts, cross);
  const analysis = analyze(scrambled, solve);
  const text = () =>
    `${JSON.stringify(analysis)} for ${JSON.stringify(parts)} with the cross on ${cross}`;
  const sums = checkSums(analysis, solve);
  if (sums.length > 0) return `${sums.join(', ')} in ${text()}`;
  if (analysis.cross !== cross) return `cross of ${text()}`;
  const same = JSON.stringify(analysis.steps) === JSON.stringify(expected);
  return same ? null : `${JSON.stringify(expected)} expected in ${text()}`;
}

/** Many random solves, with the problems found. */
function tried(count: number, start: number, make: () => Part[]): string[] {
  seed = start;
  const problems: string[] = [];
  for (let round = 0; round < count; round++) {
    const problem = problemWith(make(), FACES[round % 6]!);
    if (problem) problems.push(problem);
  }
  return problems;
}

describe('CFOP solves', () => {
  it('are read step by step, on the six faces', () => {
    expect(tried(600, 11, () => cfop())).toEqual([]);
  });

  it('are read as hands make them', () => {
    expect(tried(900, 12, () => byHand(cfop()))).toEqual([]);
  });

  it('may come with a pair in the cross', () => {
    expect(tried(300, 13, () => byHand(cfop({ xcross: true })))).toEqual([]);
  });

  it('may skip OLL, PLL or both', () => {
    for (const lastTurn of [true, false]) {
      expect(tried(150, 14, () => byHand(cfop({ oll: true, lastTurn })))).toEqual([]);
      expect(tried(150, 15, () => byHand(cfop({ pll: true, lastTurn })))).toEqual([]);
      expect(tried(100, 16, () => cfop({ oll: true, pll: true, lastTurn }))).toEqual([]);
    }
  });

  it('may bring two pairs in with the same turn', () => {
    seed = 17;
    for (let round = 0; round < 120; round++) {
      const side = random(4);
      const cross = FACES[round % 6]!;
      const [front, back] = [PAIRS[side]!, PAIRS[(side + 1) % 4]!];
      const others = [2, 3].map((slot) => casePart('pair1', 'f2l', (slot + side) % 4));
      const early = random(3);
      const later = [...others.slice(early), casePart('oll', 'oll', 0), casePart('pll', 'pll', 0)];
      const goal = before(later.flatMap((part) => part.moves));
      // Only with the right hand, so it's the two slots on that side that change.
      let together: Move[] | null = null;
      while (together === null) {
        const undone = fromSide(randomMoves(5 + random(5), ['R', 'U']), side);
        const states = undone.map((_, index) => applied(goal, undone.slice(0, index + 1)));
        const apart = states.every(
          (facelets) => !crossDone(facelets) || !(whole(facelets, front) || whole(facelets, back)),
        );
        if (apart && crossDone(states[states.length - 1]!)) together = inverted(undone);
      }
      const parts: Part[] = [
        ...others.slice(0, early),
        { id: 'pair1', name: null, moves: together },
        ...later,
      ];
      const start = before(parts.flatMap((part) => part.moves));
      parts.unshift({ id: 'cross', name: null, moves: leadingTo(start, 8, crossDone) });
      const { scrambled, solve } = played(parts, cross);
      const analysis = analyze(scrambled, solve);
      expect(checkSums(analysis, solve)).toEqual([]);
      expect(analysis.cross).toBe(cross);
      let moment = 0;
      const moments = parts.map((part) => (moment += part.moves.length));
      moments.splice(early + 1, 0, moments[early + 1]!);
      expect(endsOf(analysis)).toEqual(moments);
      expect(analysis.steps[early + 2]).toMatchObject({ recognition: 0, execution: 0, turns: 0 });
    }
  });

  it('may take two algorithms for OLL or PLL: still one step each', () => {
    const make = (): Part[] => {
      const parts = cfop().slice(1);
      for (const kind of ['oll', 'pll'] as const) {
        const part = parts.find(({ id }) => id === kind)!;
        const after = parts.slice(parts.indexOf(part) + 1);
        const rest = after.flatMap(({ moves: each }) => each);
        const recognize = kind === 'oll' ? recognizeOll : recognizePll;
        for (;;) {
          const wrong = casePart(kind, kind, random(4)).moves;
          const name = recognize(before([...wrong, ...part.moves, ...rest]), 'D');
          // Wrong and right may cancel, and then there would be nothing to do.
          if (name === null) continue;
          part.name = name;
          part.moves = [...wrong, ...part.moves];
          break;
        }
      }
      const goal = before(parts.flatMap((part) => part.moves));
      return [{ id: 'cross', moves: leadingTo(goal, 7, crossDone), name: null }, ...parts];
    };
    expect(tried(150, 18, make)).toEqual([]);
  });

  it('take a turn of the last layer alone as the PLL', () => {
    const parts = cfop({ pll: true, lastTurn: false });
    parts[6] = { id: 'pll', moves: ['U'], name: null };
    const goal = before(parts.slice(1).flatMap((part) => part.moves));
    parts[0]!.moves = leadingTo(goal, 7, crossDone);
    expect(problemWith(parts, 'R')).toBeNull();
    expect(analyzed(parts.flatMap((part) => part.moves)).steps[6]).toMatchObject({
      turns: 1,
      case: null,
    });
  });

  it('tell nothing of a pair that is stuck in another slot, though another could be told', () => {
    let found = 0;
    seed = 19;
    for (let round = 0; round < 300; round++) {
      const [cross, first, ...rest] = cfop();
      const start = before([...first!.moves, ...rest.flatMap((part) => part.moves)]);
      // Another way in: through the slot of a later pair, where its pieces are left.
      const through = fromSide(moves("R U R' U' R U R'"), random(4));
      const begun = applied(start, inverted(through));
      const telling = SLOTS.map((slot) => recognizePair(begun, 'D', slot));
      if (whole(begun, PAIRS[first!.side!]!)) continue;
      if (telling[first!.side!] !== null || !telling.some((name) => name !== null)) continue;
      const pair = [...through, ...first!.moves];
      const made: Part[] = [cross!, { ...first!, moves: pair, name: null }, ...rest];
      made[0]!.moves = leadingTo(begun, 7, crossDone);
      if (!inOrder(made)) continue;
      found++;
      expect(problemWith(made, FACES[round % 6]!)).toBeNull();
    }
    expect(found).toBeGreaterThan(10);
  });
});

/** A last layer: OLL 27, PLL T and a turn. */
const LAST = moves("R U R' U R U2 R' U R U R' U' R' F R2 U' R' U' R U R' F' U'");
/** Each brings in the pair of a slot: front right, back right, back left, front left. */
const IN = [0, 1, 2, 3].map((side) => fromSide(moves("U R U' R'"), side));

/** The pairs in place, as "0" to "3" in the order of `PAIRS`; null without the cross. */
const pairsIn = (facelets: Facelets): string | null =>
  crossDone(facelets)
    ? PAIRS.map((stickers, slot) => (whole(facelets, stickers) ? String(slot) : '')).join('')
    : null;

/** The ends of each piece of a solve, and the pairs in place at them. */
function followed(pieces: readonly (readonly Move[])[]) {
  const sequence = pieces.flat();
  let moment = 0;
  const ends = pieces.map((piece) => (moment += piece.length));
  const start = before(sequence);
  return {
    sequence,
    ends,
    pairs: ends.map((end) => pairsIn(applied(start, sequence.slice(0, end)))),
  };
}

/** With a cross of 7 turns before. */
const crossed = (pieces: readonly (readonly Move[])[]): Move[][] => {
  seed = 23;
  return [leadingTo(before(pieces.flat()), 7, crossDone), ...pieces.map((piece) => [...piece])];
};

/** All the sequences of `count` quarter turns of these faces. */
function sequencesOf(faces: readonly Face[], count: number): Move[][] {
  if (count === 0) return [[]];
  return sequencesOf(faces, count - 1).flatMap((sequence) =>
    faces.flatMap((face): Move[][] => [
      [...sequence, face],
      [...sequence, `${face}'`],
    ]),
  );
}

describe('what completes a pair', () => {
  /**
   * The front right pair goes in, comes out, the back right one goes in with
   * `count` turns, and the front right goes back.
   */
  const aside = (count: number) => {
    for (const middle of sequencesOf(['U', 'B'], count)) {
      for (const out of ["R U R'", "R U' R'"]) {
        for (const back of ["R U R'", "R U' R'"]) {
          const pieces = [IN[0]!, moves(out), middle, moves(back), IN[2]!, IN[3]!, LAST];
          const { pairs } = followed(pieces);
          if (pairs.slice(0, 4).join() === '0,,1,01') return pieces;
        }
      }
    }
    throw new Error('There is always one');
  };

  it('is the first moment it is in place, though it comes out while the next one goes in', () => {
    const { sequence, ends, pairs } = followed(crossed(aside(4)));
    expect(pairs.slice(0, 5)).toEqual(['', '0', '', '1', '01']);
    // Out for 10 turns: the first step is the front right's, the second all the rest.
    expect(endsOf(analyzed(sequence)).slice(0, 5)).toEqual([
      ends[0],
      ends[1],
      ends[4],
      ends[5],
      ends[6],
    ]);
  });

  it('is its last stay, when it was lost: out for long, with another made meanwhile', () => {
    // One turn more than that, as R is made of two, and the front right's had been a mistake.
    const [first, out, ...rest] = aside(4);
    const longer: Move[] = ['R2', "R'", ...out!.slice(1)];
    expect(out![0]).toBe('R');
    const { sequence, ends, pairs } = followed(crossed([first!, longer, ...rest]));
    expect(pairs.slice(0, 5)).toEqual(['', '0', '', '1', '01']);
    expect(endsOf(analyzed(sequence)).slice(0, 5)).toEqual([
      ends[0],
      ends[3],
      ends[4],
      ends[5],
      ends[6],
    ]);
  });

  it('is in its last stay, though it was in place before it', () => {
    // The front right goes in and is lost, as the back right is made; that one is undone, and
    // they go in again, in the same order.
    const [first, out, middle, back, ...rest] = aside(4);
    const again = [inverted(middle!), inverted(out!)];
    const pieces = crossed([first!, out!, middle!, ...again, out!, middle!, back!, ...rest]);
    const { sequence, ends, pairs } = followed(pieces);
    expect(pairs.slice(0, 9)).toEqual(['', '0', '', '1', '', '0', '', '1', '01']);
    expect(endsOf(analyzed(sequence)).slice(0, 3)).toEqual([ends[0], ends[5], ends[8]]);
  });

  it('is still the first, when it was out for long and nothing else was made', () => {
    const mistake = moves("R D' L U2 F' R2 B");
    const undone = followed(crossed([IN[0]!, mistake, inverted(mistake), ...IN.slice(1), LAST]));
    expect(endsOf(analyzed(undone.sequence))[1]).toBe(undone.ends[1]);
    expect(endsOf(analyzed(undone.sequence))[2]).toBe(undone.ends[4]);

    // The back right was in place already, and stays: it isn't in its stead.
    const lost = moves("F' U F");
    const waste = moves("D D' D D' D D'");
    const pieces = [IN[0]!, IN[1]!, lost, waste, inverted(lost), IN[2]!, IN[3]!, LAST];
    const { sequence, ends, pairs } = followed(crossed(pieces));
    expect(pairs.slice(0, 6)).toEqual(['', '0', '01', '1', '1', '01']);
    expect(endsOf(analyzed(sequence)).slice(0, 4)).toEqual([ends[0], ends[1], ends[2], ends[6]]);
  });

  it('leaves a mistake in the step where it was made', () => {
    // The first two layers are broken in the OLL, and the OLL in the PLL.
    const mistake = moves("R U2 F' D");
    const orient = LAST.slice(0, 7);
    const permute = LAST.slice(7);
    const pieces = crossed([...IN, mistake, inverted(mistake), orient, permute.slice(0, 1)]);
    const { sequence, ends } = followed([...pieces, mistake, inverted(mistake), permute.slice(1)]);
    expect(endsOf(analyzed(sequence)).slice(4)).toEqual([ends[4], ends[7], ends[11]]);
    expect(casesIn(analyzed(sequence)).slice(5)).toEqual(['OLL 27', 'PLL T']);
  });
});

/** Turns of the middle and of two layers, as a cube reports them: the centers stay. */
function spelled(words: readonly string[]): Move[] {
  let frame: readonly Face[] = ['U', 'B', 'D', 'F'];
  const result: Move[] = [];
  for (const word of words) {
    const quarters = word.endsWith('2') ? 2 : word.endsWith("'") ? 3 : 1;
    const letter = word[0]!;
    const shown = 'UBDF'.indexOf(letter);
    if (letter === 'r') result.push(moveOf('L', quarters)!);
    else if (letter === 'M') result.push(moveOf('R', quarters)!, moveOf('L', 4 - quarters)!);
    else result.push(moveOf(shown < 0 ? (letter as Face) : frame[shown]!, quarters)!);
    const around = letter === 'r' ? quarters : letter === 'M' ? 4 - quarters : 0;
    for (let quarter = 0; quarter < around; quarter++) frame = [frame[3]!, ...frame.slice(0, 3)];
  }
  return result;
}

const words = (letters: string, count: number): string[] =>
  Array.from({ length: count }, () => oneOf([...letters]) + oneOf(['', "'", '2']));

describe('the cross', () => {
  it('may bring up to two pairs, and no more', () => {
    for (const count of [1, 2, 3]) {
      const pieces = crossed([...IN.slice(count), LAST]);
      const { pairs, sequence, ends } = followed(pieces);
      expect(pairs[0]).toHaveLength(count);
      const analysis = analyzed(sequence);
      expect(analysis.cross).toBe(count < 3 ? 'D' : null);
      if (count < 3) {
        expect(endsOf(analysis).slice(0, count + 1)).toEqual(Array(count + 1).fill(ends[0]));
      }
    }
  });

  it('is of the face that was built first, not of one the last layer completes', () => {
    // The edges are permuted before the corners, so two other faces have a cross and pairs of
    // their own, two at a time.
    const edges = moves("R U' R U R U R U' R' U' R2");
    const corners = moves("R' F R' B2 R F' R' B2 R2");
    for (const turn of [[], ['U'], ['U2'], ["U'"]] as Move[][]) {
      const { sequence } = followed(crossed([...IN, [...edges, ...turn, ...corners]]));
      expect(analyzed(sequence).cross).toBe('D');
    }
  });

  it('is of no face when most of the rest was skipped', () => {
    const pieces = (skips: number) =>
      [
        crossed([...IN, LAST.slice(0, 7), LAST.slice(7)]),
        crossed([...IN, LAST.slice(7)]),
        crossed([...IN]),
        crossed([...IN.slice(1)]),
        crossed([...IN.slice(2)]),
      ][skips]!;
    for (const skips of [0, 1, 2, 3, 4]) {
      const { sequence } = followed(pieces(skips));
      expect(analyzed(sequence).cross, `${skips}`).toBe(skips < 4 ? 'D' : null);
      // The last turn of the last layer alone is still a PLL skipped; in two quarters too.
      for (const last of [['U'], ['U', 'U']] as Move[][]) {
        const turnedLast = followed(crossed([...pieces(skips).slice(1), last]));
        if (skips < 2) continue;
        expect(analyzed(turnedLast.sequence).cross, `${skips}`).toBe(skips < 4 ? 'D' : null);
      }
    }
  });

  it('may bring two pairs with OLL skipped, if there is a PLL', () => {
    const { sequence } = followed(crossed([...IN.slice(2), LAST.slice(7)]));
    expect(analyzed(sequence).cross).toBe('D');
    expect(analyzed(sequence).steps.filter(({ from, to }) => from === to)).toHaveLength(3);
  });

  it('is of no face in a Roux solve', () => {
    seed = 31;
    for (let round = 0; round < 400; round++) {
      const whole = [
        ...randomMoves(9),
        ...spelled([
          ...words('URrM', 14),
          ..."R U R' U R U2 R'".split(' '),
          ...words('M', 1),
          ...Array.from({ length: 6 }, () => [...words('U', 1), ...words('M', 1)]).flat(),
        ]),
      ];
      const sequence = whole.flatMap((move): Move[] =>
        quartersOf(move) === 2 && chance(50) ? [faceOf(move), faceOf(move)] : [move],
      );
      const analysis = analyzed(fromHands(sequence, FACES[round % 6]!));
      expect(analysis.cross, sequence.join(' ')).toBeNull();
      expect(analysis.steps).toEqual([]);
      expect(analysis.turns).toBe(countTurns(sequence));
      expect(analysis.duration).toBe((sequence.length - 1) * 200);
    }
  });

  it('is of no face in a Petrus solve', () => {
    seed = 32;
    for (let round = 0; round < 100; round++) {
      // Two blocks, then the right of the first two layers: the cross's last edge comes with a pair.
      const end = [...IN[0]!, ...LAST];
      const blocks = leadingTo(before(end), 8, crossDone, ['R', 'U']);
      const blocksToCome = before([...blocks, ...end]);
      const sequence = [...leadingTo(blocksToCome, 16, crossDone), ...blocks, ...end];
      const analysis = analyzed(fromHands(sequence, FACES[round % 6]!));
      expect(analysis).toMatchObject({ cross: null, steps: [] });
    }
  });

  it('is of no face when the turns just lead to the solved cube', () => {
    seed = 33;
    for (let round = 0; round < 500; round++) {
      const analysis = analyzed(randomMoves(15 + random(50)));
      expect(analysis).toMatchObject({ cross: null, steps: [] });
    }
  });

  it('is of no face when the cube ends unsolved, and there is still a time', () => {
    const { sequence } = followed(crossed([...IN, LAST]));
    expect(analyzed(sequence).steps).toHaveLength(7);
    const unfinished = analyze(before(sequence), timed(sequence.slice(0, -1)));
    expect(unfinished).toEqual({
      version: ANALYSIS_VERSION,
      cross: null,
      steps: [],
      turns: countTurns(sequence.slice(0, -1)),
      duration: (sequence.length - 2) * 200,
    });
    // Solved on the way, and then not.
    const undone = [...timed(sequence), { move: 'R', at: 20_000 } as const];
    expect(analyze(before(sequence), undone)).toMatchObject({ cross: null, steps: [] });
    const nothing = { version: ANALYSIS_VERSION, cross: null, steps: [], turns: 0, duration: 0 };
    expect(analyze(SOLVED, [])).toEqual(nothing);
    expect(analyze(caseFacelets(casesOf('oll')[0]!), [])).toEqual(nothing);
  });
});

describe('the last face', () => {
  it('is only done with the first two layers whole', () => {
    // Its color is all there one turn before the cross is back.
    const orient: Move[] = ['D', ...LAST.slice(0, 7), "D'"];
    const { sequence, ends } = followed(crossed([...IN, orient, LAST.slice(7)]));
    expect(endsOf(analyzed(sequence)).slice(4)).toEqual([ends[4], ends[5], ends[6]]);
    expect(casesIn(analyzed(sequence)).slice(5)).toEqual(['OLL 27', 'PLL T']);
  });
});

describe('times', () => {
  const { sequence, ends } = followed(crossed([...IN, LAST.slice(0, 7), LAST.slice(7)]));
  /** Half a second before each step, a tenth between turns. */
  const solve = sequence.map((move, index): TimedMove => {
    const steps = ends.filter((end) => end <= index).length;
    return { move, at: index * 100 + steps * 400 };
  });
  const scrambled = before(sequence);
  const last = solve[solve.length - 1]!.at;

  it('are recognition until the first turn and execution from there', () => {
    const { steps, duration } = analyze(scrambled, solve);
    expect(steps.map(({ recognition }) => recognition)).toEqual([0, 500, 500, 500, 500, 500, 500]);
    expect(steps.map(({ execution }) => execution)).toEqual([600, 300, 300, 300, 300, 600, 1500]);
    expect(duration).toBe(last);
    expect(steps.map(({ turns }) => turns)).toEqual([7, 4, 4, 4, 4, 7, 16]);
    expect(casesIn(analyze(scrambled, solve))).toEqual([
      null,
      'F2L 1',
      'F2L 1',
      'F2L 1',
      'F2L 1',
      'OLL 27',
      'PLL T',
    ]);
  });

  it('start at zero with the first turn, even when it says otherwise', () => {
    const late = solve.map(({ move, at }) => ({ move, at: at + 70 }));
    const { steps, duration } = analyze(scrambled, late);
    expect(steps[0]).toMatchObject({ recognition: 0, execution: 670 });
    expect(duration).toBe(last + 70);
  });

  it('start with the pair when the cross was already made', () => {
    const { steps } = analyze(applied(scrambled, sequence.slice(0, 7)), solve.slice(7));
    expect(steps[0]).toMatchObject({ from: 0, to: 0, recognition: 0, execution: 0, turns: 0 });
    expect(steps[1]).toMatchObject({ from: 0, to: 4, recognition: 0, execution: 1100 + 300 });
  });

  it('are whole and never go back, whatever the turns say', () => {
    const strange = solve.map(({ move, at }, index) => ({
      move,
      at: at / 3 - (index % 5 === 0 ? 400 : 0),
    }));
    const analysis = analyze(scrambled, strange);
    expect(checkSums(analysis, strange)).toEqual([]);
    const early = solve.map(({ move }) => ({ move, at: -5 }));
    expect(analyze(scrambled, early)).toMatchObject({ duration: 0 });
    expect(checkSums(analyze(scrambled, early), early)).toEqual([]);
  });

  it('end at the duration given, with the difference in the last turn', () => {
    const plain = analyze(scrambled, solve);
    for (const difference of [-3, 0, 12, -1500]) {
      const { steps, duration } = analyze(scrambled, solve, last + difference);
      expect(duration).toBe(last + difference);
      expect(steps.slice(0, 6)).toEqual(plain.steps.slice(0, 6));
      expect(steps[6]!.execution).toBe(1500 + difference);
    }
    const short = analyze(scrambled, solve, 1500);
    expect(short.duration).toBe(1500);
    expect(checkSums(short, solve)).toEqual([]);
    expect(short.steps.slice(0, 3)).toMatchObject([
      { recognition: 0, execution: 600 },
      { recognition: 500, execution: 300 },
      { recognition: 100, execution: 0 },
    ]);
    const rounded = analyze(scrambled, solve, last + 0.4);
    expect(rounded.duration).toBe(last);
    for (const wrong of [NaN, Infinity, -1, undefined]) {
      expect(analyze(scrambled, solve, wrong)).toEqual(plain);
    }
  });
});

describe('turns', () => {
  const count = (text: string) => countTurns(moves(text));

  it('count quarters of the same face once', () => {
    expect(count('')).toBe(0);
    expect(count('R R U F F F')).toBe(3);
    expect(count("R U U' R")).toBe(1);
    expect(count("U U'")).toBe(0);
    expect(count('R2 R2 U')).toBe(1);
  });

  it('count them once with only the opposite face in between', () => {
    expect(count('R L R')).toBe(2);
    expect(count("L' R L' R")).toBe(2);
    expect(count("R L R'")).toBe(1);
    expect(count("U R L' R' L U")).toBe(1);
    expect(count("R' L")).toBe(2);
    expect(count('R U R')).toBe(3);
    expect(count('U R D')).toBe(3);
  });

  it('agree with merged when no opposite faces meet', () => {
    seed = 41;
    for (let round = 0; round < 300; round++) {
      const sequence = Array.from({ length: random(30) }, () =>
        moveOf(oneOf(['U', 'R', 'F'] as const), 1 + random(3)),
      ).filter((move) => move !== null);
      expect(countTurns(sequence)).toBe(merged(sequence).length);
    }
  });
});
