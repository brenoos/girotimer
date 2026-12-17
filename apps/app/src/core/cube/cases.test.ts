import { describe, expect, it } from 'vitest';

import {
  caseFacelets,
  caseNamed,
  CASES,
  casesOf,
  HOLDS,
  recognizeOll,
  recognizePair,
  recognizePll,
  seenFrom,
  setupOf,
  SLOTS,
  type Case,
} from './cases';
import {
  applied,
  faceOf,
  FACES,
  inverseOf,
  inverted,
  isFacelets,
  isMove,
  merged,
  moveOf,
  OPPOSITE,
  quartersOf,
  SOLVED,
  type Face,
  type Facelets,
  type Move,
} from './state';

/** The last layer turned each way. */
const TURNS: readonly (readonly Move[])[] = [[], ['U'], ['U2'], ["U'"]];

/** Each piece's stickers: its sticker of the top or bottom first, then clockwise (edges: the side). */
const CORNERS = { UFR: [8, 9, 20], UFL: [6, 18, 38], UBL: [0, 36, 47], UBR: [2, 45, 11] };
const EDGES = { UR: [5, 10], UF: [7, 19], UL: [3, 37], UB: [1, 46] };
const SLOT_CORNER = [29, 26, 15];
const SLOT_EDGE = [23, 12];
const LAST_LAYER = [...Object.values(CORNERS), ...Object.values(EDGES)].flat();
/** The slots' own stickers: front right, back right, back left, front left. */
const PAIR_STICKERS = [
  [...SLOT_CORNER, ...SLOT_EDGE],
  [35, 17, 51, 14, 48],
  [33, 42, 53, 39, 50],
  [27, 24, 44, 21, 41],
];
const CROSS_STICKERS = [28, 25, 32, 16, 34, 52, 30, 43];

const whole = (facelets: Facelets, stickers: readonly number[]) =>
  stickers.every((index) => facelets[index] === SOLVED[index]);

/** Puts the piece that is at `home` at `target`, its stickers moved on by `twist`, and the other back. */
function moved(
  facelets: Facelets,
  home: readonly number[],
  target: readonly number[],
  twist: number,
): Facelets {
  const letters = [...facelets];
  if (home !== target) target.forEach((index, order) => (letters[home[order]!] = facelets[index]!));
  home.forEach(
    (index, order) => (letters[target[(order + twist) % home.length]!] = facelets[index]!),
  );
  return letters.join('');
}

function permutationsOf<Item>(items: readonly Item[]): Item[][] {
  if (items.length === 0) return [[]];
  return items.flatMap((first) =>
    permutationsOf(items.filter((item) => item !== first)).map((rest) => [first, ...rest]),
  );
}

/** The sequence with wide, slice and whole-cube turns as turns of single faces. */
function spelled(text: string): Move[] {
  const cycles = { x: 'UBDF', y: 'FLBR', z: 'URDL' };
  const wide: Record<string, [Face, 'x' | 'y' | 'z', number]> = {
    r: ['L', 'x', 1],
    l: ['R', 'x', 3],
    u: ['D', 'y', 1],
    d: ['U', 'y', 3],
    f: ['B', 'z', 1],
    b: ['F', 'z', 3],
  };
  let frame: Record<Face, Face> = { ...HOLDS.D };
  const turnAround = (axis: 'x' | 'y' | 'z', quarters: number) => {
    for (let quarter = quarters % 4; quarter > 0; quarter--) {
      const before = { ...frame };
      const cycle = [...cycles[axis]] as Face[];
      cycle.forEach((face, index) => (frame[cycle[(index + 1) % 4]!] = before[face]));
    }
  };
  const result: Move[] = [];
  for (const word of text.split(' ')) {
    const letter = word[0]!;
    const quarters = word.endsWith('2') ? 2 : word.endsWith("'") ? 3 : 1;
    if (letter in cycles) turnAround(letter as 'x' | 'y' | 'z', quarters);
    else if (letter in wide) {
      const [face, axis, sign] = wide[letter]!;
      result.push(moveOf(frame[face], quarters)!);
      turnAround(axis, sign * quarters);
    } else if (letter === 'M') {
      result.push(moveOf(frame.R, quarters)!, moveOf(frame.L, 4 - quarters)!);
      turnAround('x', 3 * quarters);
    } else if (letter === 'S') {
      result.push(moveOf(frame.F, 4 - quarters)!, moveOf(frame.B, quarters)!);
      turnAround('z', quarters);
    } else result.push(moveOf(frame[letter as Face], quarters)!);
  }
  return merged(result);
}

/** The case that a sequence solves. */
function solvedBy(kind: Case['kind'], algorithm: readonly Move[]): string | null {
  const facelets = applied(SOLVED, inverted(algorithm));
  if (kind === 'oll') return recognizeOll(facelets, 'D');
  if (kind === 'pll') return recognizePll(facelets, 'D');
  return recognizePair(facelets, 'D', 'FR');
}

/** The sequence seen in a mirror that swaps these faces. */
function mirrored(algorithm: readonly Move[], swaps: Partial<Record<Face, Face>>): Move[] {
  return algorithm.map((move) => {
    const face = faceOf(move);
    return inverseOf(moveOf(swaps[face] ?? face, quartersOf(move))!);
  });
}

describe('the tables', () => {
  it('have the 41 pairs, 57 OLLs and 21 PLLs, by their names', () => {
    const numbered = (name: string, count: number) =>
      Array.from({ length: count }, (_, index) => `${name} ${index + 1}`);
    const permutations = 'Aa Ab E F Ga Gb Gc Gd H Ja Jb Na Nb Ra Rb T Ua Ub V Y Z'.split(' ');
    const names = (kind: Case['kind']) => casesOf(kind).map(({ name }) => name);
    expect(names('f2l')).toEqual(numbered('F2L', 41));
    expect(names('oll')).toEqual(numbered('OLL', 57));
    expect(names('pll')).toEqual(permutations.map((letter) => `PLL ${letter}`));
    expect(CASES).toHaveLength(119);
    for (const item of CASES) expect(caseNamed(item.name)).toBe(item);
    for (const name of ['OLL 58', 'PLL', '', 'toString']) expect(caseNamed(name)).toBeNull();
  });

  it('only use turns of single faces, with none wasted', () => {
    for (const { name, algorithm } of CASES) {
      expect(algorithm.length, name).toBeGreaterThan(2);
      expect(algorithm.length, name).toBeLessThan(22);
      expect(algorithm.every(isMove), name).toBe(true);
      expect(merged(algorithm), name).toEqual(algorithm);
    }
  });

  it('are solved by their algorithms', () => {
    for (const item of CASES) {
      expect(applied(caseFacelets(item), item.algorithm), item.name).toBe(SOLVED);
      expect(applied(SOLVED, setupOf(item)), item.name).toBe(caseFacelets(item));
      expect(isFacelets(caseFacelets(item)), item.name).toBe(true);
    }
  });

  it('of pairs keep the cross and the other three, and bring theirs in', () => {
    for (const item of casesOf('f2l')) {
      const facelets = caseFacelets(item);
      expect(whole(facelets, CROSS_STICKERS), item.name).toBe(true);
      expect(
        PAIR_STICKERS.map((stickers) => whole(facelets, stickers)),
        item.name,
      ).toEqual([false, true, true, true]);
    }
  });

  it('of OLL keep the first two layers and orient the last; of PLL, they permute it', () => {
    const layers = [...SOLVED].map((_, index) => index).filter((at) => !LAST_LAYER.includes(at));
    const top = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    for (const item of [...casesOf('oll'), ...casesOf('pll')]) {
      expect(whole(caseFacelets(item), layers), item.name).toBe(true);
      expect(whole(caseFacelets(item), top), item.name).toBe(item.kind === 'pll');
    }
  });

  it('are numbered as usual: other well known algorithms solve the same cases', () => {
    const others: Record<string, string> = {
      'F2L 9': "U' R U' R' U F' U' F",
      'F2L 10': "U F' U F U' R U R'",
      'F2L 12': "R' U2 R2 U R2 U R",
      'F2L 13': "y' U R' U R U' R' U' R",
      'F2L 15': "R' D' R U' R' D R U R U' R'",
      'F2L 21': "U2 R U R' U R U' R'",
      'F2L 22': "U2 F' U' F U' F' U F",
      'F2L 23': "U R U' R' U' R U' R' U R U' R'",
      'F2L 25': "R' F' R U R U' R' F",
      'F2L 29': "R' F R F' U R U' R'",
      'F2L 31': "R U' R' U F' U F",
      'F2L 37': "R U' R' U F' U2 F U2 F' U F",
      'F2L 38': "R U R' U' R U2 R' U' R U R'",
      'F2L 39': "R U R' U2 R U' R' U R U R'",
      'F2L 40': "R U' R' F R U R' U' F' R U' R'",
      'F2L 41': "R U R' U' R U' R' U2 F' U' F",
      'OLL 2': "r U r' U2 r U2 R' U2 R U' r'",
      'OLL 3': "r' R2 U R' U r U2 r' U M'",
      'OLL 4': "M U' r U2 r' U' R U' R' M'",
      'OLL 5': "l' U2 L U L' U l",
      'OLL 8': "l' U' L U' L' U2 l",
      'OLL 11': "F' L' U' L U F y F R U R' U' F'",
      'OLL 12': "M' R' U' R U' R' U2 R U' R r'",
      'OLL 13': "r U' r' U' r U r' F' U F",
      'OLL 15': "l' U' l L' U' L U l' U l",
      'OLL 17': "F R' F' R2 r' U R U' R' U' M'",
      'OLL 19': "r' R U R U R' U' M' R' F R F'",
      'OLL 20': "r U R' U' M2 U R U' R' U' M'",
      'OLL 21': "R U R' U R U' R' U R U2 R'",
      'OLL 23': "R2 D R' U2 R D' R' U2 R'",
      'OLL 29': "M U R U R' U' R' F R F' M'",
      'OLL 30': "M U' L' U' L U L F' L' F M'",
      'OLL 32': "S R U R' U' R' F R f'",
      'OLL 34': "R U R' U' B' R' F R F' B",
      'OLL 36': "R' U' R U' R' U R U l U' R' U x",
      'OLL 37': "F R U' R' U' R U R' F'",
      'OLL 43': "f' L' U' L U f",
      'OLL 44': "f R U R' U' f'",
      'OLL 47': "R' U' R' F R F' R' F R F' U R",
      'OLL 51': "f R U R' U' R U R' U' f'",
      'OLL 52': "R' F' U' F U' R U R' U R",
      'OLL 53': "l' U2 L U L' U' L U L' U l",
      'OLL 54': "r U R' U R U' R' U R U2 r'",
      'OLL 55': "R' F R U R U' R2 F' R2 U' R' U R U R'",
      'OLL 56': "F R U R' U' R F' r U R' U' r'",
      'OLL 57': "R U R' U' M' U R U' r'",
      'PLL Aa': "x L2 D2 L' U' L D2 L' U L' x'",
      'PLL Ab': "x' L2 D2 L U L' D2 L U' L x",
      'PLL E': "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
      'PLL Gb': "F' U' F R2 u R' U R U' R u' R2",
      'PLL Gc': "R2 F2 R U2 R U2 R' F R U R' U' R' F R2",
      'PLL H': 'M2 U M2 U2 M2 U M2',
      'PLL Ja': "x R2 F R F' R U2 r' U r U2 x'",
      'PLL Na': "L U' R U2 L' U R' L U' R U2 L' U R'",
      'PLL Nb': "r' D' F r U' r' F' D r2 U r' U' r' F r F'",
      'PLL Ra': "R U R' F' R U2 R' U2 R' F R U R U2 R'",
      'PLL Rb': "R2 F R U R U' R' F' R U2 R' U2 R",
      'PLL Ua': "M2 U M U2 M' U M2",
      'PLL Ub': "M2 U' M U2 M' U' M2",
      'PLL V': "R' U R' U' y R' F' R2 U' R' U R' F R F",
      'PLL Z': "M2 U M2 U M' U2 M2 U2 M'",
    };
    for (const [name, text] of Object.entries(others)) {
      expect(solvedBy(caseNamed(name)!.kind, spelled(text)), text).toBe(name);
    }
  });

  it('are numbered as usual: mirrors and inverses have the names they should', () => {
    const pairs = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 33, 35, 38, 40];
    const orientations = [3, 5, 7, 9, 11, 13, 15, 26, 29, 31, 41, 43, 47, 49, 53];
    const twins = new Map<string, string>([
      ['OLL 36', 'OLL 38'],
      ['OLL 39', 'OLL 40'],
      ['PLL Ga', 'PLL Gc'],
      ['PLL Gb', 'PLL Gd'],
    ]);
    for (const number of pairs) twins.set(`F2L ${number}`, `F2L ${number + 1}`);
    for (const number of orientations) twins.set(`OLL ${number}`, `OLL ${number + 1}`);
    for (const letter of 'AJNRU') twins.set(`PLL ${letter}a`, `PLL ${letter}b`);
    for (const [first, second] of [...twins]) twins.set(second, first);
    for (const { name, kind, algorithm } of CASES) {
      const swaps: Partial<Record<Face, Face>> =
        kind === 'f2l' ? { F: 'R', R: 'F', B: 'L', L: 'B' } : { R: 'L', L: 'R' };
      expect(solvedBy(kind, mirrored(algorithm, swaps)), name).toBe(twins.get(name) ?? name);
    }
    const undoes: Record<string, string> = {
      Aa: 'Ab',
      Ga: 'Gb',
      Gc: 'Gd',
      Ua: 'Ub',
      F: 'F',
      V: 'V',
    };
    for (const [letter, other] of Object.entries(undoes)) {
      const undone = inverted(caseNamed(`PLL ${letter}`)!.algorithm);
      expect(solvedBy('pll', undone), letter).toBe(`PLL ${other}`);
    }
  });

  it('are numbered as usual: the OLLs of each shape', () => {
    const shape = (item: Case) => {
      const facelets = caseFacelets(item);
      const edges = Object.values(EDGES).map(([top]) => facelets[top!] === 'U');
      const corners = Object.values(CORNERS).filter(([top]) => facelets[top!] === 'U').length;
      const line = (edges[0] && edges[2]) || (edges[1] && edges[3]);
      const count = edges.filter(Boolean).length;
      return `${count === 2 ? (line ? 'line' : 'angle') : count} ${corners}`;
    };
    const shapes: Record<string, number[]> = {
      '0 0': [1, 2],
      '0 1': [3, 4],
      '0 2': [17, 18, 19],
      '0 4': [20],
      'angle 0': [47, 48, 49, 50, 53, 54],
      'angle 1': [5, 6, 7, 8, 9, 10, 11, 12],
      'angle 2': [29, 30, 31, 32, 35, 36, 37, 38, 41, 42, 43, 44],
      'angle 4': [28],
      'line 0': [51, 52, 55, 56],
      'line 1': [13, 14, 15, 16],
      'line 2': [33, 34, 39, 40, 45, 46],
      'line 4': [57],
      '4 0': [21, 22],
      '4 1': [26, 27],
      '4 2': [23, 24, 25],
    };
    for (const [name, numbers] of Object.entries(shapes)) {
      const found = casesOf('oll').filter((item) => shape(item) === name);
      expect(
        found.map((item) => Number(item.name.slice(4))),
        name,
      ).toEqual(numbers);
    }
  });

  it('are numbered as usual: the pairs by where their pieces are', () => {
    for (const [index, item] of casesOf('f2l').entries()) {
      const facelets = caseFacelets(item);
      const inSlot = (stickers: readonly number[], letters: string) =>
        stickers
          .map((at) => facelets[at])
          .sort()
          .join('') === letters;
      const corner = inSlot(SLOT_CORNER, 'DFR');
      const edge = inSlot(SLOT_EDGE, 'FR');
      const expected =
        index < 24 ? '' : index < 30 ? 'corner' : index < 36 ? 'edge' : 'corner edge';
      expect([corner && 'corner', edge && 'edge'].filter(Boolean).join(' '), item.name).toBe(
        expected,
      );
    }
  });
});

describe('recognizing', () => {
  /** Names found, and how many states each has. */
  const tally = (names: readonly (string | null)[]) => {
    const counts = new Map<string | null, number>();
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
    return counts;
  };

  it('tells all 216 orientations of the last layer', () => {
    const found: (string | null)[] = [];
    for (let state = 0; state < 216; state++) {
      let facelets = SOLVED;
      let total = 0;
      Object.values(CORNERS).forEach((stickers, order) => {
        const twist = order < 3 ? Math.floor(state / 3 ** order) % 3 : (3 - (total % 3)) % 3;
        total += twist;
        facelets = moved(facelets, stickers, stickers, twist);
      });
      let flips = 0;
      Object.values(EDGES).forEach((stickers, order) => {
        const flip = order < 3 ? (Math.floor(state / 27) >> order) & 1 : flips % 2;
        flips += flip;
        facelets = moved(facelets, stickers, stickers, flip);
      });
      const name = recognizeOll(facelets, 'D');
      found.push(name);
      for (const turn of TURNS) expect(recognizeOll(applied(facelets, turn), 'D')).toBe(name);
    }
    const counts = tally(found);
    expect(counts.get(null)).toBe(1);
    expect(counts.size).toBe(58);
    // Each looks the same from one, two or four sides: 4, 2 or 1 states.
    for (const [name, count] of counts) if (name) expect([1, 2, 4], name).toContain(count);
  });

  it('tells all 288 permutations of the last layer', () => {
    const found: (string | null)[] = [];
    const sign = (order: readonly number[]) =>
      order.reduce(
        (sum, value, index) => sum + order.slice(index + 1).filter((next) => next < value).length,
        0,
      ) % 2;
    const corners = Object.values(CORNERS);
    const edges = Object.values(EDGES);
    for (const cornerOrder of permutationsOf([0, 1, 2, 3])) {
      for (const edgeOrder of permutationsOf([0, 1, 2, 3])) {
        if (sign(cornerOrder) !== sign(edgeOrder)) continue;
        const letters = [...SOLVED];
        const put = (pieces: number[][], order: number[]) =>
          pieces.forEach((stickers, index) =>
            stickers.forEach((at, part) => (letters[at] = SOLVED[pieces[order[index]!]![part]!]!)),
          );
        put(corners, cornerOrder);
        put(edges, edgeOrder);
        const facelets = letters.join('');
        const name = recognizePll(facelets, 'D');
        found.push(name);
        for (const turn of TURNS) expect(recognizePll(applied(facelets, turn), 'D')).toBe(name);
      }
    }
    expect(found).toHaveLength(288);
    const counts = tally(found);
    expect(counts.get(null)).toBe(4);
    expect(counts.size).toBe(22);
    for (const [name, count] of counts) if (name) expect([4, 8, 16], name).toContain(count);
  });

  it('tells the 149 places of a free pair, and none that is stuck', () => {
    const found: (string | null)[] = [];
    for (const corner of [...Object.values(CORNERS), SLOT_CORNER]) {
      for (const edge of [...Object.values(EDGES), SLOT_EDGE]) {
        for (let twist = 0; twist < 3; twist++) {
          for (let flip = 0; flip < 2; flip++) {
            const facelets = moved(
              moved(SOLVED, SLOT_CORNER, corner, twist),
              SLOT_EDGE,
              edge,
              flip,
            );
            const name = recognizePair(facelets, 'D', 'FR');
            found.push(name);
            if (corner === SLOT_CORNER && edge === SLOT_EDGE) continue;
            for (const turn of TURNS) {
              expect(recognizePair(applied(facelets, turn), 'D', 'FR')).toBe(name);
            }
          }
        }
      }
    }
    expect(found).toHaveLength(150);
    const counts = tally(found);
    expect(counts.get(null)).toBe(1);
    expect(counts.size).toBe(42);

    const stuck = [
      moved(SOLVED, SLOT_CORNER, [35, 17, 51], 0),
      moved(SOLVED, SLOT_EDGE, [48, 14], 0),
    ];
    for (const facelets of stuck) expect(recognizePair(facelets, 'D', 'FR')).toBeNull();
  });

  it('works on the six faces, the four slots and the four turns of the last layer', () => {
    for (const cross of FACES) {
      const back = (face: Face) => FACES.find((each) => HOLDS[cross][each] === face)!;
      const around: Record<Face, Face> = { F: 'R', R: 'B', B: 'L', L: 'F', U: 'U', D: 'D' };
      for (const item of CASES) {
        SLOTS.forEach((slot, quarters) => {
          let moves = [...setupOf(item), ...TURNS[quarters]!];
          for (let quarter = 0; quarter < quarters; quarter++) {
            moves = moves.map((move) => moveOf(around[faceOf(move)], quartersOf(move))!);
          }
          const facelets = applied(
            SOLVED,
            moves.map((move) => moveOf(back(faceOf(move)), quartersOf(move))!),
          );
          if (item.kind === 'oll') expect(recognizeOll(facelets, cross)).toBe(item.name);
          if (item.kind === 'pll') expect(recognizePll(facelets, cross)).toBe(item.name);
          if (item.kind === 'f2l') {
            expect(recognizePair(facelets, cross, slot)).toBe(item.name);
            const other = SLOTS[(quarters + 1) % 4]!;
            expect(recognizePair(facelets, cross, other)).toBeNull();
          }
        });
      }
    }
  });

  it('takes a PLL with any turn still to make at the end', () => {
    for (const item of casesOf('pll')) {
      for (const turn of TURNS) {
        const facelets = applied(applied(SOLVED, turn), setupOf(item));
        expect(recognizePll(facelets, 'D')).toBe(item.name);
        expect(recognizePll(facelets, 'U')).toBeNull();
      }
    }
    for (const turn of TURNS) expect(recognizePll(applied(SOLVED, turn), 'D')).toBeNull();
  });

  it('finds nothing when what comes before is not done', () => {
    const broken: Move[] = ['R', 'U', "R'"];
    const oriented = caseFacelets(caseNamed('OLL 27')!);
    const permuted = caseFacelets(caseNamed('PLL T')!);
    expect(recognizeOll(applied(oriented, broken), 'D')).toBeNull();
    expect(recognizeOll(applied(oriented, ['D']), 'D')).toBeNull();
    expect(recognizePll(applied(permuted, ['D']), 'D')).toBeNull();
    expect(recognizePll(oriented, 'D')).toBeNull();
    expect(recognizePair(SOLVED, 'D', 'FR')).toBeNull();
    // Without the cross there is no pair to tell.
    const pair = caseFacelets(caseNamed('F2L 4')!);
    expect(recognizePair(pair, 'D', 'FR')).toBe('F2L 4');
    expect(recognizePair(applied(pair, ['D']), 'D', 'FR')).toBeNull();
    expect(recognizePair(moved(pair, [28, 25], [30, 43], 0), 'D', 'FR')).toBeNull();
  });

  it('holds the cube with the cross at the bottom', () => {
    for (const cross of FACES) {
      expect(HOLDS[cross][cross]).toBe('D');
      expect(HOLDS[cross][OPPOSITE[cross]]).toBe('U');
      expect(new Set(Object.values(HOLDS[cross])).size).toBe(6);
      for (const slot of SLOTS) {
        expect(seenFrom(SOLVED, cross, slot)).toBe(SOLVED);
        // A real turn of the cube, not its mirror: pieces stay pieces.
        const turnedOnce = seenFrom(applied(SOLVED, [cross]), cross, slot);
        expect(turnedOnce).toBe(applied(SOLVED, ['D']));
      }
    }
  });
});
