import type { ComponentRef } from 'react';
import type { View } from 'react-native';
import { create } from 'zustand';

/**
 * The opening ends on the mark and the name at the top of the shelf, when
 * there is one. The shelf says where they are, and hides them until the ones
 * of the opening land there.
 */
export const useOpening = create<{
  /** The mark at the top of the shelf, while the shelf is on screen. */
  seat: ComponentRef<typeof View> | null;
  setSeat: (seat: ComponentRef<typeof View> | null) => void;
  /** The opening's mark and name are on their way to the seat. */
  flying: boolean;
  setFlying: (flying: boolean) => void;
  /** Its animation is under way: what takes long may run now without holding it. */
  started: boolean;
  setStarted: () => void;
  /** It is on screen: nothing under it takes a touch or a key. */
  showing: boolean;
  setShowing: (showing: boolean) => void;
  /** The opening is over and gone (web: a new version found before this is taken at once). */
  ended: boolean;
  setEnded: () => void;
}>((set) => ({
  seat: null,
  setSeat: (seat) => set({ seat }),
  flying: false,
  setFlying: (flying) => set({ flying }),
  started: false,
  setStarted: () => set({ started: true }),
  showing: false,
  setShowing: (showing) => set({ showing }),
  ended: false,
  setEnded: () => set({ ended: true }),
}));
