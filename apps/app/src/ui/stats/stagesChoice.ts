import { create } from 'zustand';

import type { Range } from '@/core/stats/stages';
import type { Stage } from '@/core/cube/types';

export type StatsTab = 'averages' | 'stages';

/**
 * What was chosen in the statistics: kept while the app is open, in memory
 * only, so the desk's ledger and the tabs come back to it.
 */
export const useStagesChoice = create<{
  tab: StatsTab;
  range: Range;
  /** The stage in focus: ink on the bar, and the one whose evolution is drawn. */
  focus: Stage;
  setTab: (tab: StatsTab) => void;
  setRange: (range: Range) => void;
  setFocus: (focus: Stage) => void;
}>((set) => ({
  tab: 'averages',
  range: 50,
  focus: 'f2l',
  setTab: (tab) => set({ tab }),
  setRange: (range) => set({ range }),
  setFocus: (focus) => set({ focus }),
}));
