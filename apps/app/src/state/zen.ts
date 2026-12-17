import { create } from 'zustand';

/**
 * Zen mode: only the number and the scramble, until the person comes back.
 * Unlike focus mode (a solve being timed), it's a choice, and it isn't
 * remembered: the app always opens with everything on screen. A tablet lying
 * down chooses it by itself (`lieDown`), and gives it back standing up.
 */
export const useZen = create<{
  active: boolean;
  /** It came with the tablet lying down, not from the person. */
  fromTurn: boolean;
  enter: () => void;
  leave: () => void;
  toggle: () => void;
  /** The tablet lay down: zen mode, unless it was already on. */
  lieDown: () => void;
  /** The tablet stood up: what lying down brought leaves with it. */
  standUp: () => void;
}>((set) => ({
  active: false,
  fromTurn: false,
  enter: () => set({ active: true, fromTurn: false }),
  leave: () => set({ active: false, fromTurn: false }),
  toggle: () => set(({ active }) => ({ active: !active, fromTurn: false })),
  lieDown: () => set(({ active }) => (active ? {} : { active: true, fromTurn: true })),
  standUp: () => set(({ fromTurn }) => (fromTurn ? { active: false, fromTurn: false } : {})),
}));
