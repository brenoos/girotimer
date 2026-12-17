import { create } from 'zustand';

/**
 * Focus mode: while the timer is held or running, everything but the number
 * leaves the screen, including the tab dock (which lives outside the timer
 * screen, hence a store). Changes twice per solve, never per frame.
 */
export const useFocusMode = create<{ active: boolean; setActive: (active: boolean) => void }>(
  (set) => ({
    active: false,
    setActive: (active) => set({ active }),
  }),
);
