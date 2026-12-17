import { describe, expect, it } from 'vitest';

import { caseFacelets, caseNamed, casesOf } from './cases';
import { groupsOf } from './groups';

const facelets = (name: string) => caseFacelets(caseNamed(name)!);

/** The edges of the top face that already show its color. */
const EDGES = [1, 3, 5, 7];
const CORNERS = [0, 2, 6, 8];
const up = (name: string, places: readonly number[]) =>
  places.filter((index) => facelets(name)[index] === 'U');

/** The top row of each side, front, right, back and left: corner, edge, corner. */
const SIDES = [
  [18, 19, 20],
  [9, 10, 11],
  [45, 46, 47],
  [36, 37, 38],
];
/** Sides whose two corners match: the "headlights" PLLs are told by. */
const headlights = (name: string) =>
  SIDES.filter(([left, , right]) => facelets(name)[left!] === facelets(name)[right!]).length;

describe('groupsOf', () => {
  it('puts each OLL and each PLL in one group, in the order of the tables', () => {
    for (const kind of ['oll', 'pll'] as const) {
      const names = groupsOf(kind).flatMap((group) => group.names);
      expect([...names].sort()).toEqual(
        casesOf(kind)
          .map(({ name }) => name)
          .sort(),
      );
      for (const { names: inGroup } of groupsOf(kind)) {
        const order = casesOf(kind).map(({ name }) => name);
        expect(inGroup).toEqual(order.filter((name) => inGroup.includes(name)));
      }
    }
  });

  it('has none for the pairs', () => {
    expect(groupsOf('f2l')).toEqual([]);
  });

  it('groups the OLLs by the edges already up', () => {
    for (const { id, names } of groupsOf('oll')) {
      for (const name of names) {
        const edges = up(name, EDGES);
        if (id === 'dot') expect(edges, name).toEqual([]);
        else if (id === 'cross') expect(edges, name).toHaveLength(4);
        else expect(edges, name).toHaveLength(2);
        // Across from each other: 1 and 7, or 3 and 5.
        if (id === 'line') expect(edges[0]! + edges[1]!, name).toBe(8);
        if (id === 'corners') expect(up(name, CORNERS), name).toHaveLength(4);
      }
    }
  });

  it('groups the PLLs by their headlights', () => {
    const expected: Record<string, number> = { edges: 4, adjacent: 1, diagonal: 0 };
    for (const { id, names } of groupsOf('pll')) {
      for (const name of names) expect(headlights(name), name).toBe(expected[id]);
    }
  });
});
