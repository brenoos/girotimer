import { create } from 'zustand';

import { useZen } from './zen';

/** What happened: a best was set, something is done, a smart timer connected. */
export type NoticeKind = 'record' | 'done' | 'bluetooth';

export type Notice = {
  id: number;
  kind: NoticeKind;
  text: string;
  /** The number the notice is about, in the session's color. */
  value?: string;
};

type NoticeStore = {
  notice: Notice | null;
  /** Shows a short notice at the top; a newer one takes its place. In zen mode, none is shown. */
  show: (kind: NoticeKind, text: string, value?: string) => void;
  dismiss: (id?: number) => void;
};

let nextId = 1;

export const useNotice = create<NoticeStore>((set, get) => ({
  notice: null,
  show: (kind, text, value) => {
    if (useZen.getState().active) return;
    set({ notice: { id: nextId++, kind, text, value } });
  },
  dismiss: (id) => {
    if (id === undefined || get().notice?.id === id) set({ notice: null });
  },
}));
