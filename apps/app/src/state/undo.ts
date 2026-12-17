import { create } from 'zustand';

type UndoNotice = {
  id: number;
  message: string;
  undo: () => void;
  /**
   * The action's name; "Undo" when not given. Only for what would otherwise
   * be lost (a solve that wasn't saved): zen mode still shows those.
   */
  actionLabel?: string;
};

type UndoStore = {
  notice: UndoNotice | null;
  /** Shows a notice with an Undo action (or `actionLabel`); a newer one replaces it. */
  show: (message: string, undo: () => void, actionLabel?: string) => void;
  dismiss: (id?: number) => void;
};

let nextId = 1;

export const useUndo = create<UndoStore>((set, get) => ({
  notice: null,
  show: (message, undo, actionLabel) =>
    set({ notice: { id: nextId++, message, undo, actionLabel } }),
  dismiss: (id) => {
    if (id === undefined || get().notice?.id === id) set({ notice: null });
  },
}));
