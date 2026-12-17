/** What can be trained, with any cube. */
export type DrillKind = 'cross' | 'f2l' | 'f2lFull' | 'oll' | 'pll';

export const DRILL_KINDS: readonly DrillKind[] = ['cross', 'f2l', 'f2lFull', 'oll', 'pll'];

/** One timed try. It never counts in a session's times. */
export type Drill = {
  id: string;
  kind: DrillKind;
  /** "F2L 9", "OLL 33", "PLL Aa"; null for the cross and the whole F2L. */
  case: string | null;
  scramble: string;
  timeMs: number;
  /** Only with a smart cube: looking, before the first turn. */
  recognitionMs: number | null;
  /** Only with a smart cube: how many turns it took. */
  turns: number | null;
  /** Cross only: how many turns the shortest way takes. */
  shortest: number | null;
  createdAt: number;
  updatedAt: number;
};
