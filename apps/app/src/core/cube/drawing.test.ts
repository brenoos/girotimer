import { describe, expect, it } from 'vitest';

import { barMoment, barPosition, layoutBar, stagePercentages } from './bar';
import { axesOf, between, composed, IDENTITY, normalized, tilted, undone, type Pose } from './pose';
import { masked } from './mask';
import { applied, FACES, NORMALS, parseMoves, PIECES, READING, SOLVED, turned } from './state';
import type { StepId } from './types';
import { BLOCK_PATHS, cubePaths, turnAngle, UNKNOWN } from './view';

const resting = axesOf(tilted(-0.62, 0.5));

/** The points of each square of a path: four for the body's, sixteen for a rounded sticker. */
function squares(path: string): [number, number][][] {
  return path
    .split('Z')
    .filter(Boolean)
    .map((square) => {
      const numbers = square.match(/-?\d+(\.\d+)?/g)!.map(Number);
      return Array.from(
        { length: numbers.length / 2 },
        (_, index) => [numbers[index * 2]!, numbers[index * 2 + 1]!] as [number, number],
      );
    });
}
/** The middle of the box around it, whichever point it starts from. */
const middleOf = (points: [number, number][]) =>
  ([0, 1] as const).map((axis) => {
    const values = points.map((point) => point[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  }) as [number, number];

describe('the pose', () => {
  it('turns and turns back', () => {
    const pose = tilted(0.7, -0.4);
    const back = composed(undone(pose), pose);
    back.forEach((value, index) => expect(value).toBeCloseTo(IDENTITY[index]!, 10));
  });

  it('points the axes where the turn sends them', () => {
    // A quarter turn to the left around the vertical axis: red goes away from the eye.
    const axes = axesOf(tilted(Math.PI / 2, 0));
    [0, 0, -1, 0, 1, 0, 1, 0, 0].forEach((value, index) =>
      expect(axes[index]).toBeCloseTo(value, 10),
    );
    // Tipped towards the eye, white shows.
    expect(axesOf(tilted(0, 0.5))[5]).toBeGreaterThan(0.4);
  });

  it('turns the axes as one turn after the other does', () => {
    const first: Pose = normalized([0.3, 0.5, -0.4, 0.7]);
    const second: Pose = normalized([-0.2, 0.1, 0.8, 0.4]);
    const one = axesOf(first);
    const other = axesOf(second);
    const both = axesOf(composed(second, first));
    for (let axis = 0; axis < 3; axis++) {
      for (let part = 0; part < 3; part++) {
        const expected = [0, 1, 2].reduce(
          (sum, middle) => sum + one[axis * 3 + middle]! * other[middle * 3 + part]!,
          0,
        );
        expect(both[axis * 3 + part]).toBeCloseTo(expected, 10);
      }
    }
  });

  it('goes part of the way, the short way round', () => {
    const from = tilted(0, 0);
    const to = tilted(1, 0);
    between(from, to, 0.5).forEach((value, index) =>
      expect(value).toBeCloseTo(tilted(0.5, 0)[index]!, 6),
    );
    const opposite = to.map((value) => -value) as unknown as Pose;
    between(from, opposite, 0.5).forEach((value, index) =>
      expect(value).toBeCloseTo(tilted(0.5, 0)[index]!, 6),
    );
    between(from, to, 0).forEach((value, index) => expect(value).toBeCloseTo(from[index]!, 6));
  });

  it('never divides by nothing', () => {
    expect(normalized([0, 0, 0, 0])).toEqual([1, 0, 0, 0]);
    expect(normalized([Number.NaN, 0, 0, 0])).toEqual([1, 0, 0, 0]);
  });
});

describe('the cube in volume', () => {
  it('reads each face as the state does', () => {
    // Each face alone, looked at straight: its first sticker is top left.
    FACES.forEach((face, faceIndex) => {
      const { right, down } = READING[face];
      const normal = NORMALS[face];
      const axes = [0, 1, 2].flatMap((axis) => [right[axis]!, -down[axis]!, normal[axis]!]);
      const marked = [...'.'.repeat(54)];
      marked[faceIndex * 9] = 'R';
      marked[faceIndex * 9 + 5] = 'F';
      const paths = cubePaths(marked.join(''), axes, 100, -1, 0);
      const [x, y] = middleOf(squares(paths[BLOCK_PATHS + 2]!)[0]!);
      expect(x).toBeLessThan(40);
      expect(y).toBeLessThan(40);
      const other = middleOf(squares(paths[BLOCK_PATHS + 3]!)[0]!);
      expect(other[0]).toBeGreaterThan(60);
      expect(other[1]).toBeCloseTo(50, 3);
    });
  });

  it('shows three faces at rest, in one block', () => {
    const paths = cubePaths(SOLVED, resting, 200, -1, 0);
    expect(paths).toHaveLength(2 * BLOCK_PATHS);
    expect(paths.slice(0, BLOCK_PATHS).every((path) => path === '')).toBe(true);
    const counts = paths.slice(BLOCK_PATHS).map((path) => squares(path).length);
    expect(counts).toEqual([27, 9, 9, 9, 0, 0, 0, 0]);
  });

  it('stays inside its square however it is turned', () => {
    for (let yaw = -3; yaw <= 3; yaw += 1) {
      for (let pitch = -1.5; pitch <= 1.5; pitch += 0.75) {
        for (const face of [-1, 0, 1, 2, 3, 4, 5]) {
          const paths = cubePaths(SOLVED, axesOf(tilted(yaw, pitch)), 100, face, 0.6);
          const reach = paths.flatMap((path) => squares(path).flat(2));
          expect(Math.min(...reach)).toBeGreaterThan(-1);
          expect(Math.max(...reach)).toBeLessThan(101);
        }
      }
    }
  });

  const colored = (paths: string[]) =>
    FACES.map((_, index) => [
      ...squares(paths[1 + index]!),
      ...squares(paths[BLOCK_PATHS + 1 + index]!),
    ])
      .map((list) => list.map(middleOf).map(([x, y]) => `${Math.round(x)},${Math.round(y)}`))
      .map((list) => list.sort().join(' '));

  it('ends a turn exactly where the turned cube begins', () => {
    let cube = SOLVED;
    for (const move of ['R', "U'", 'F2', 'L', "D'", 'B'] as const) {
      const face = FACES.indexOf(move[0] as (typeof FACES)[number]);
      const quarters = move.endsWith('2') ? 2 : move.endsWith("'") ? 3 : 1;
      const end = cubePaths(cube, resting, 300, face, turnAngle(quarters, 1));
      const next = cubePaths(turned(cube, move), resting, 300, -1, 0);
      expect(colored(end)).toEqual(colored(next));
      cube = turned(cube, move);
    }
  });

  it('starts a turn exactly where the cube is', () => {
    FACES.forEach((_, face) => {
      const start = cubePaths(SOLVED, resting, 300, face, 0);
      expect(colored(start)).toEqual(colored(cubePaths(SOLVED, resting, 300, -1, 0)));
    });
  });

  it('draws the layer in front when it is on the near side, and behind otherwise', () => {
    const halfway = turnAngle(1, 0.5);
    // Up is in sight: its layer is the near block, with the top's nine stickers.
    const up = cubePaths(SOLVED, resting, 300, 0, halfway);
    expect(squares(up[BLOCK_PATHS + 1]!)).toHaveLength(9);
    // Down is out of sight: its layer goes first, behind the rest.
    const down = cubePaths(SOLVED, resting, 300, 3, halfway);
    expect(squares(down[BLOCK_PATHS + 1]!)).toHaveLength(9);
    expect(squares(down[0]!).length).toBeGreaterThan(0);
    expect(squares(down[1]!)).toHaveLength(0);
  });

  it('shows the dark inside of the cut while a layer turns', () => {
    const paths = cubePaths(SOLVED, resting, 300, 0, turnAngle(1, 0.5));
    // The rest's top, under the turning layer: nine dark squares with no stickers.
    const stickers = paths
      .slice(1, BLOCK_PATHS)
      .reduce((sum, path) => sum + squares(path).length, 0);
    expect(squares(paths[0]!).length).toBe(stickers + 9);
  });

  it('cuts the cube between the layer and the rest', () => {
    // From straight above, only tops are in sight: the layer's is at 1.5, the cut at 0.5.
    const above = axesOf(tilted(0, Math.PI / 2));
    const paths = cubePaths(SOLVED, above, 100, 0, turnAngle(1, 0.5));
    const reach = Math.max(
      ...squares(paths[0]!)
        .flat()
        .map(([x]) => x),
    );
    expect(reach).toBeCloseTo(50 + 1.44 * (13 / 12.5) * 17.2, 1);
    // From below, the bottom layer is the near one and the rest shows nothing of the cut.
    const below = axesOf(tilted(0, -Math.PI / 2));
    const bottom = cubePaths(SOLVED, below, 100, 3, turnAngle(1, 0.5));
    expect(squares(bottom[BLOCK_PATHS + 4]!)).toHaveLength(9);
    // With the bottom layer turning, its own top (at −0.5) is seen from above through the rest.
    const under = cubePaths(SOLVED, above, 100, 3, turnAngle(1, 0.5));
    const layerReach = Math.max(
      ...squares(under[0]!)
        .flat()
        .map(([x]) => x),
    );
    const diagonal = 1.44 * Math.SQRT2;
    expect(layerReach).toBeCloseTo(50 + diagonal * (13 / 13.5) * 17.2, 1);
  });

  it('turns back a quarter instead of three forward', () => {
    expect(turnAngle(1, 1)).toBeCloseTo(Math.PI / 2);
    expect(turnAngle(2, 0.5)).toBeCloseTo(Math.PI / 2);
    expect(turnAngle(3, 1)).toBeCloseTo(-Math.PI / 2);
  });

  it('leaves what has no color to the body', () => {
    const paths = cubePaths('.'.repeat(54), resting, 100, -1, 0);
    expect(squares(paths[BLOCK_PATHS]!)).toHaveLength(27);
    expect(paths.slice(BLOCK_PATHS + 1).every((path) => path === '')).toBe(true);
  });
});

describe('masks', () => {
  const scrambled = applied(SOLVED, parseMoves("U R B' D' L2 D U2 F2 D2 U R2 B2 U' L D2")!);

  it('keeps what a stage is about', () => {
    const count = (text: string) => [...text].filter((letter) => letter !== UNKNOWN).length;
    // Four edges and six centers.
    expect(count(masked(scrambled, 'cross', 'D'))).toBe(4 * 2 + 6);
    expect(count(masked(scrambled, 'cross', 'U'))).toBe(4 * 2 + 6);
    // Everything without the last face's color: 4 corners, 8 edges, 6 centers.
    expect(count(masked(scrambled, 'f2l', 'D'))).toBe(4 * 3 + 8 * 2 + 6);
    expect(masked(scrambled, 'all', 'D')).toBe(scrambled);
  });

  it('hides whole pieces, wherever they are', () => {
    for (const cross of FACES) {
      const hidden = masked(scrambled, 'cross', cross);
      for (const stickers of PIECES.values()) {
        const letters = stickers.map((index) => hidden[index]);
        expect(new Set(letters.map((letter) => letter === UNKNOWN)).size).toBe(1);
        if (stickers.length === 2 && letters[0] !== UNKNOWN) expect(letters).toContain(cross);
      }
    }
  });
});

describe('the bar of a solve', () => {
  const step = (id: StepId, recognition: number, execution: number) => ({
    id,
    recognition,
    execution,
  });
  const steps = [
    step('cross', 0, 1120),
    step('pair1', 380, 940),
    step('pair2', 310, 1210),
    step('pair3', 420, 1180),
    step('pair4', 290, 860),
    step('oll', 520, 830),
    step('pll', 940, 1480),
  ];

  it('fills its width, in proportion to the time', () => {
    const bar = layoutBar(steps, 342);
    const last = bar.marks[bar.marks.length - 1]!;
    expect(last.x + last.width).toBeCloseTo(342, 6);
    expect(bar.duration).toBe(10_480);
    const [cross] = bar.marks;
    const pll = last;
    expect(cross!.width / pll.width).toBeCloseTo(1120 / 1480, 6);
    expect(bar.marks).toHaveLength(13);
  });

  it('gives each stage its time', () => {
    const { stages } = layoutBar(steps, 342);
    expect(stages.map(({ stage, time }) => [stage, time])).toEqual([
      ['cross', 1120],
      ['f2l', 5590],
      ['oll', 1350],
      ['pll', 2420],
    ]);
  });

  it('never lets two labels touch, nor go past the end', () => {
    for (const width of [184, 220, 342, 504]) {
      const { stages } = layoutBar(steps, width, () => 46);
      stages.forEach((stage, index) => {
        expect(stage.x).toBeGreaterThanOrEqual(0);
        expect(stage.x + 46).toBeLessThanOrEqual(width + 1e-9);
        const next = stages[index + 1];
        if (next) expect(stage.x + 46).toBeLessThanOrEqual(next.x + 1e-9);
      });
    }
  });

  it('leaves out what was skipped', () => {
    const bar = layoutBar([steps[0]!, step('pair1', 0, 0), step('pll', 300, 900)], 200);
    expect(bar.marks.map(({ step: id }) => id)).toEqual(['cross', 'pll', 'pll']);
    expect(bar.stages.map(({ stage }) => stage)).toEqual(['cross', 'pll']);
    expect(layoutBar([], 200)).toMatchObject({ marks: [], stages: [], duration: 0 });
  });

  it('finds moments and places, and back', () => {
    const bar = layoutBar(steps, 342);
    expect(barPosition(bar, 0)).toBe(0);
    expect(barPosition(bar, 10_480)).toBeCloseTo(342, 6);
    expect(barMoment(bar, -5)).toBe(0);
    expect(barMoment(bar, 400)).toBe(10_480);
    for (let at = 0; at <= 10_480; at += 37) {
      expect(Math.abs(barMoment(bar, barPosition(bar, at)) - at)).toBeLessThanOrEqual(1);
    }
    // In the gap after the cross: the next step's beginning.
    const cross = bar.marks[0]!;
    expect(barMoment(bar, cross.x + cross.width + 3)).toBe(1120);
  });

  it('rounds percentages so they add up to 100', () => {
    expect(stagePercentages({ cross: 1120, f2l: 5590, oll: 1350, pll: 2420 })).toEqual({
      cross: 11,
      f2l: 53,
      oll: 13,
      pll: 23,
    });
    expect(stagePercentages({ cross: 1, f2l: 1, oll: 1, pll: 0 })).toEqual({
      cross: 34,
      f2l: 33,
      oll: 33,
      pll: 0,
    });
    expect(stagePercentages({ cross: 0, f2l: 0, oll: 0, pll: 0 })).toEqual({
      cross: 0,
      f2l: 0,
      oll: 0,
      pll: 0,
    });
  });
});
