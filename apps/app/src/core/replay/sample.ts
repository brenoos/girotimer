import { analyze } from '../cube/analysis';
import { applied, parseMoves, SOLVED, type Move } from '../cube/state';
import type { SolveMoves, TimedMove } from '../cube/types';

/** Only for tests: a whole solve, made up but true, with white at the bottom. */

export const movesFrom = (text: string): Move[] => parseMoves(text)!;

export const SAMPLE_SCRAMBLE = "U R B' D' L2 D U2 F2 D2 U R2 B2 U' L D2 B R B' F2 R'";

/** Recognition, execution and turns (as the cube reports them) of each of its seven steps. */
const STEPS: readonly (readonly [recognition: number, execution: number, moves: string])[] = [
  [0, 1120, "F' D' B2 L U F'"],
  [380, 940, "B' D2 B D' B' D' B"],
  [310, 1210, "F' D' F R' D' R L D L'"],
  [420, 1180, "F D F' B D2 B' R' D2 R"],
  [290, 860, "L' D2 L D2 L' D' L"],
  [520, 830, "L D L' D' L' F L F'"],
  [940, 1480, "L' F L' B2 L F' L' B2 L2"],
];

/** Its turns, evenly spaced within each step: 55 in 10.48 s. */
export function sampleTurns(): TimedMove[] {
  let at = 0;
  return STEPS.flatMap(([recognition, execution, text]) => {
    const list = movesFrom(text);
    const start = at + recognition;
    at = start + execution;
    return list.map((move, index) => ({
      move,
      at: Math.round(start + (execution * index) / (list.length - 1)),
    }));
  });
}

export function solveFrom(
  turns: readonly TimedMove[],
  scramble: string,
  durationMs?: number,
): SolveMoves {
  return {
    version: 1,
    device: 'gan',
    moves: [...turns],
    analysis: analyze(applied(SOLVED, movesFrom(scramble)), turns, durationMs),
  };
}

export const sampleSolve = () => solveFrom(sampleTurns(), SAMPLE_SCRAMBLE);
