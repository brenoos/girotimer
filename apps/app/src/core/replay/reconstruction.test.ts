import { describe, expect, it } from 'vitest';

import { caseFacelets, CASES, HOLDS } from '../cube/cases';
import { FACES, NORMALS, type Face, type Vector } from '../cube/state';
import { DIAGRAM_SIDE, diagramOf } from './diagram';
import { figuresOf, movesOf, rateOf, reconstructionText } from './reconstruction';
import { SAMPLE_SCRAMBLE, sampleSolve, sampleTurns, solveFrom } from './sample';
import { replayOf } from './timeline';

const replay = replayOf(sampleSolve(), SAMPLE_SCRAMBLE)!;

describe('the figures of a solve', () => {
  it('are the turns, how fast, and how long it stood still', () => {
    const { turns, rate, pauses, pausePercentage } = figuresOf(replay);
    expect(turns).toBe(55);
    expect(rate!.toFixed(2)).toBe('5.25');
    expect(pauses).toBe(2860);
    expect(pausePercentage).toBe(27);
  });

  it('don’t tell pauses without steps, nor speed without time', () => {
    const single = replayOf(solveFrom([{ move: 'R', at: 0 }], "R'"), "R'")!;
    expect(figuresOf(single)).toEqual({
      turns: 1,
      rate: null,
      pauses: null,
      pausePercentage: null,
    });
    expect(rateOf(8, 830)!.toFixed(1)).toBe('9.6');
    expect(rateOf(1, 0)).toBeNull();
    const instant = replay.steps.map((step) => ({ ...step, recognition: 0, execution: 0 }));
    expect(figuresOf({ ...replay, steps: instant, duration: 0 }).pausePercentage).toBeNull();
  });
});

describe('the turns of a step', () => {
  it('are the hands’', () => {
    expect(movesOf(replay, replay.steps[5]!).join(' ')).toBe("R U R' U' R' F R F'");
    expect(movesOf(replay, replay.steps[0]!).join(' ')).toBe("F' U' B2 R D F'");
  });

  it('have half turns in one, as they are read', () => {
    const turns = sampleTurns().flatMap(({ move, at }) =>
      move.endsWith('2')
        ? [
            { move: move[0] as Face, at: Math.max(0, at - 1) },
            { move: move[0] as Face, at },
          ]
        : [{ move, at }],
    );
    const quarters = replayOf(solveFrom(turns, SAMPLE_SCRAMBLE), SAMPLE_SCRAMBLE)!;
    expect(quarters.moves.length).toBeGreaterThan(55);
    expect(movesOf(quarters, quarters.steps[0]!).join(' ')).toBe("F' U' B2 R D F'");
    expect(figuresOf(quarters).turns).toBe(55);
  });
});

describe('the reconstruction as text', () => {
  const textOf = (shown = replay) =>
    reconstructionText(shown, {
      title: '10.48 (3x3)',
      scramble: SAMPLE_SCRAMBLE,
      held: 'white at the bottom',
      noteOf: ({ id, case: name }) => name ?? id,
    });

  it('has the scramble, how to hold it and a line for each step', () => {
    expect(textOf().split('\n')).toEqual([
      '10.48 (3x3)',
      SAMPLE_SCRAMBLE,
      '',
      'z2 // white at the bottom',
      "F' U' B2 R D F' // cross",
      "B' U2 B U' B' U' B // F2L 33",
      "F' U' F L' U' L R U R' // pair2",
      expect.stringMatching(/^F U F' B U2 B' L' U2 L \/\/ /),
      expect.stringMatching(/^R' U2 R U2 R' U' R \/\/ /),
      "R U R' U' R' F R F' // OLL 33",
      "R' F R' B2 R F' R' B2 R2 // PLL Aa",
    ]);
  });

  it('leaves out what was skipped, and a hold that takes no turning', () => {
    const steps = replay.steps.map((step) =>
      step.id === 'oll' ? { ...step, to: step.from } : step,
    );
    const text = textOf({ ...replay, steps, cross: 'D' });
    expect(text).not.toContain('OLL');
    expect(text).toContain('\n// white at the bottom\n');
  });

  it('has only the turns when there are no steps', () => {
    const single = replayOf(solveFrom([{ move: 'R', at: 0 }], "R'"), "R'")!;
    expect(textOf(single).split('\n').slice(2)).toEqual(['', 'R']);
  });

  it('turns the cube to where the hands have it', () => {
    /** x goes with R, y with U and z with F. */
    const turnOf: Record<string, (vector: Vector) => Vector> = {
      x: ([x, y, z]) => [x, z, -y + 0],
      z: ([x, y, z]) => [y, -x + 0, z],
    };
    const faceOf = (vector: Vector) =>
      FACES.find((face) => NORMALS[face].join() === vector.map((part) => part + 0).join())!;
    for (const cross of FACES) {
      const line = textOf({ ...replay, cross }).split('\n')[3]!;
      const turn = line.split('//')[0]!.trim();
      const count = turn === '' ? 0 : turn.endsWith('2') ? 2 : turn.endsWith("'") ? 3 : 1;
      for (const face of FACES) {
        let vector = NORMALS[face];
        for (let quarter = 0; quarter < count; quarter++) vector = turnOf[turn[0]!]!(vector);
        expect(faceOf(vector)).toBe(HOLDS[cross][face]);
      }
    }
  });
});

describe('the drawing of a case', () => {
  const cellsOf = (name: string) => diagramOf(name)!;
  const topOf = (name: string) =>
    cellsOf(name)
      .slice(0, 9)
      .map(({ face }) => face ?? '.')
      .join('');

  it('is seen from above with white at the bottom: the last layer is yellow', () => {
    for (const { name, kind } of CASES) {
      if (kind === 'pll') expect(topOf(name)).toBe('DDDDDDDDD');
    }
  });

  it('shows an OLL by where the yellow is', () => {
    expect(topOf('OLL 33')).toBe('..DDDD..D');
    const strips = cellsOf('OLL 33').slice(9);
    expect(strips).toHaveLength(4);
    expect(strips.every(({ face }) => face === 'D')).toBe(true);
    // Every yellow of the last layer is drawn: on top or around.
    for (const { name, kind } of CASES) {
      if (kind !== 'oll') continue;
      expect(cellsOf(name).filter(({ face }) => face === 'D')).toHaveLength(9);
    }
  });

  it('has each side’s strip where the sticker is', () => {
    const find = (name: string, x: number, y: number) =>
      cellsOf(name).find(
        (cell) => x > cell.x && x < cell.x + cell.width && y > cell.y && y < cell.y + cell.height,
      )?.face;
    // The sides by their letters, in the colors of white at the bottom.
    const color: Record<string, Face> = { F: 'F', B: 'B', R: 'L', L: 'R', U: 'D', D: 'U' };
    const middle = [25.7, 50, 74.3];
    for (const item of CASES.filter(({ kind }) => kind === 'pll')) {
      const seen = caseFacelets(item);
      middle.forEach((along, index) => {
        expect(find(item.name, along, 94.5)).toBe(color[seen[18 + index]!]);
        expect(find(item.name, along, 5.5)).toBe(color[seen[45 + 2 - index]!]);
        expect(find(item.name, 5.5, along)).toBe(color[seen[36 + index]!]);
        expect(find(item.name, 94.5, along)).toBe(color[seen[9 + 2 - index]!]);
      });
    }
  });

  it('stays inside the drawing', () => {
    for (const { name } of CASES) {
      for (const { x, y, width, height } of diagramOf(name) ?? []) {
        expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
        expect(Math.max(x + width, y + height)).toBeLessThanOrEqual(DIAGRAM_SIDE);
      }
    }
  });

  it('is only for the last layer', () => {
    expect(diagramOf('F2L 9')).toBeNull();
    expect(diagramOf('nothing')).toBeNull();
  });
});
