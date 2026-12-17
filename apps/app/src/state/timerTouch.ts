import { makeMutable } from 'react-native-reanimated';

/**
 * The timer's phase as touches need it, written on the UI thread the moment
 * it changes. `useFocusMode` and `useTimerSurface` tell React the same, but
 * React hears it late when it is busy (saving the solve that just ended), and
 * until then the first tap on the header or the dock was lost. What fades
 * away reads these in its animated style (`reach` in `src/ui/fade.ts`).
 */
export const timerTouch = {
  /** Held or running: everything but the number is out of reach (focus mode). */
  timing: makeMutable(false),
  /** From the first touch until the last finger leaves: the surface takes every touch. */
  underWay: makeMutable(false),
};
