import { create } from 'zustand';

type UndoNotice = {
  id: number;
  /**
   * The bar it is drawn in. Work that takes the place of a notice on screen
   * (Undo on many solves) keeps that bar and says the new thing in it: a bar
   * coming in only shows once its animation starts, and on web the page may
   * stand still before that.
   */
  bar: number;
  message: string;
  undo: () => void;
  /**
   * The action's name; "Undo" when not given. Only for what would otherwise
   * be lost (a solve that wasn't saved): zen mode still shows those.
   */
  actionLabel?: string;
  /** Work under way (see `whileWorking`): no action, and it stays until the work ends. */
  working?: boolean;
};

type UndoStore = {
  notice: UndoNotice | null;
  /** Shows a notice with an Undo action (or `actionLabel`); a newer one replaces it. */
  show: (message: string, undo: () => void, actionLabel?: string) => void;
  /** Says what is being done in the same bar, until `dismiss` with the id it gives. */
  work: (message: string) => number;
  dismiss: (id?: number) => void;
};

let nextId = 1;

export const useUndo = create<UndoStore>((set, get) => ({
  notice: null,
  show: (message, undo, actionLabel) => {
    const id = nextId++;
    set({ notice: { id, bar: id, message, undo, actionLabel } });
  },
  work: (message) => {
    const id = nextId++;
    const bar = get().notice?.bar ?? id;
    set({ notice: { id, bar, message, undo: () => {}, working: true } });
    return id;
  },
  dismiss: (id) => {
    if (id === undefined || get().notice?.id === id) set({ notice: null });
  },
}));
