import { casesOf, type CaseKind } from './cases';

/** A family of cases that look alike, learned and trained together. */
export type CaseGroup = { id: string; names: readonly string[] };

const oll = (...numbers: number[]) => numbers.map((number) => `OLL ${number}`);
const pll = (...letters: string[]) => letters.map((letter) => `PLL ${letter}`);

/**
 * The OLLs by the shape on top, in the order they are usually learned: the
 * cross first (every edge already up), the dots last.
 */
const OLL_GROUPS: readonly CaseGroup[] = [
  { id: 'cross', names: oll(21, 22, 23, 24, 25, 26, 27) },
  { id: 't', names: oll(33, 45) },
  { id: 'square', names: oll(5, 6) },
  { id: 'c', names: oll(34, 46) },
  { id: 'w', names: oll(36, 38) },
  { id: 'corners', names: oll(28, 57) },
  { id: 'p', names: oll(31, 32, 43, 44) },
  { id: 'line', names: oll(51, 52, 55, 56) },
  { id: 'fish', names: oll(9, 10, 35, 37) },
  { id: 'knight', names: oll(13, 14, 15, 16) },
  { id: 'awkward', names: oll(29, 30, 41, 42) },
  { id: 'l', names: oll(47, 48, 49, 50, 53, 54) },
  { id: 'lightning', names: oll(7, 8, 11, 12, 39, 40) },
  { id: 'dot', names: oll(1, 2, 3, 4, 17, 18, 19, 20) },
];

/** The PLLs by their corners: in place, two side by side swapped, or two across. */
const PLL_GROUPS: readonly CaseGroup[] = [
  { id: 'edges', names: pll('Ua', 'Ub', 'H', 'Z') },
  {
    id: 'adjacent',
    names: pll('Aa', 'Ab', 'F', 'Ga', 'Gb', 'Gc', 'Gd', 'Ja', 'Jb', 'Ra', 'Rb', 'T'),
  },
  { id: 'diagonal', names: pll('E', 'Na', 'Nb', 'V', 'Y') },
];

/**
 * The groups of a kind, each case in one, in the order of the tables within
 * it. The pairs of the F2L have none.
 */
export function groupsOf(kind: CaseKind): readonly CaseGroup[] {
  const groups = kind === 'oll' ? OLL_GROUPS : kind === 'pll' ? PLL_GROUPS : [];
  const order = new Map(casesOf(kind).map(({ name }, index) => [name, index]));
  return groups.map(({ id, names }) => ({
    id,
    names: [...names].sort((first, second) => order.get(first)! - order.get(second)!),
  }));
}
