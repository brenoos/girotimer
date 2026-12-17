import { merged, type Face, type Move } from '../cube/state';
import { isSkipped, type Replay, type ReplayStep } from './timeline';

/** Turns per second; null when they took no time. */
export function rateOf(turns: number, ms: number): number | null {
  return ms > 0 ? turns / (ms / 1000) : null;
}

/** The turns of a step as the hands make them, half turns in one. */
export function movesOf({ moves }: Replay, { from, to }: Pick<ReplayStep, 'from' | 'to'>): Move[] {
  return merged(moves.slice(from, to));
}

/** The figures of the whole solve. Without steps, what is a pause isn't known. */
export function figuresOf({ turns, duration, steps }: Replay) {
  const pauses =
    steps.length === 0 ? null : steps.reduce((sum, { recognition }) => sum + recognition, 0);
  return {
    turns,
    rate: rateOf(turns, duration),
    pauses,
    /** Of the whole time, in whole percentage points. */
    pausePercentage:
      pauses === null || duration <= 0 ? null : Math.round((pauses / duration) * 100),
  };
}

/** The turn of the whole cube, from white up and green in front, that puts the cross at the bottom. */
const INTO_HANDS: Record<Face, string> = { D: '', U: 'z2', F: "x'", B: 'x', R: 'z', L: "z'" };

/**
 * The reconstruction as people write it: the title, the scramble and a line
 * for each step, its turns and then what it was. `noteOf` words a step;
 * `held`, how the cube is held.
 */
export function reconstructionText(
  replay: Replay,
  parts: { title: string; scramble: string; held: string; noteOf: (step: ReplayStep) => string },
): string {
  const { title, scramble, held, noteOf } = parts;
  const line = (turns: string, note: string) => [turns, `// ${note}`].filter(Boolean).join(' ');
  const steps = replay.steps
    .filter((step) => !isSkipped(step))
    .map((step) => line(movesOf(replay, step).join(' '), noteOf(step)));
  const body =
    steps.length > 0
      ? [line(INTO_HANDS[replay.cross ?? 'D'], held), ...steps]
      : [movesOf(replay, { from: 0, to: replay.moves.length }).join(' ')];
  return [title, scramble, '', ...body].join('\n');
}
