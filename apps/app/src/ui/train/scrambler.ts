import { getRandomBytes } from 'expo-crypto';

import type { Random } from '@/core/cube/solver/cubies';
import { createSolver } from '@/core/cube/solver/solver';
import { createScrambler, type Scrambler } from '@/core/drills/scrambler';
import { useFocusMode } from '@/state/focus';

/** The most that can be asked for: a few take as long. */
const BYTES = 1024;

function bufferedRandom(): Random {
  let values = new Uint32Array(0);
  let next = 0;
  return () => {
    if (next >= values.length) {
      // A copy, as what comes may not begin where whole numbers can.
      values = new Uint32Array(new Uint8Array(getRandomBytes(BYTES)).buffer);
      next = 0;
    }
    return values[next++]! / 2 ** 32;
  };
}

export const random = bufferedRandom();

let made: Scrambler | null = null;

/** The app's only one: its tables take 1.4 MB and a while to make, once. */
export function scrambler(): Scrambler {
  made ??= createScrambler({
    solver: createSolver(),
    random,
    later: (task, waitMs) => void setTimeout(task, waitMs),
    isTiming: () => useFocusMode.getState().active,
  });
  return made;
}
