import { create } from 'zustand';

export type Question = {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
};

type Confirmation = {
  /** The last question asked: kept while its sheet closes, so its text doesn't vanish. */
  question: Question | null;
  open: boolean;
  ask: (question: Question) => Promise<boolean>;
  answer: (sure: boolean) => void;
};

let pending: ((sure: boolean) => void) | null = null;

/**
 * The question `confirm` asks on Android, drawn by `ConfirmHost` in the app's
 * own sheet. One at a time: a new one answers the one before with no.
 */
export const useConfirmation = create<Confirmation>((set) => ({
  question: null,
  open: false,
  ask: (question) => {
    pending?.(false);
    set({ question, open: true });
    return new Promise((resolve) => {
      pending = resolve;
    });
  },
  answer: (sure) => {
    const resolve = pending;
    pending = null;
    set({ open: false });
    resolve?.(sure);
  },
}));
