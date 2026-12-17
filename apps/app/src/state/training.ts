import { create } from 'zustand';

import { caseNamed, type CaseKind } from '@/core/cube/cases';
import type { CrossLength } from '@/core/cube/solver/training';
import { CASE_ORDERS, type CaseOrder } from '@/core/drills/records';

import { preferencesStorage } from './storage';

/** What is trained or listed: the tabs of the cases. */
export type CasesTab = 'cross' | CaseKind;

/** The cross is made on white, or on whichever face. */
export type CrossColor = 'white' | 'any';
/** With a smart cube connected, it times the tries; or the hand does. */
export type DrillTiming = 'cube' | 'hand';

type Persisted = {
  crossColor: CrossColor;
  crossLength: CrossLength;
  timing: DrillTiming;
  /** The cases chosen one by one, of each kind. */
  picked: Record<CaseKind, readonly string[]>;
  /** How each kind's cases are listed, once the person chose it. */
  order: Partial<Record<CaseKind, CaseOrder>>;
};

type TrainingStore = Persisted & {
  /** The tab open in the cases, until the app closes. */
  tab: CasesTab;
  setTab: (tab: CasesTab) => void;
  setCrossColor: (crossColor: CrossColor) => void;
  setCrossLength: (crossLength: CrossLength) => void;
  setTiming: (timing: DrillTiming) => void;
  setPicked: (kind: CaseKind, names: readonly string[]) => void;
  setOrder: (kind: CaseKind, order: CaseOrder) => void;
};

const KEY = 'training';

export const CROSS_LENGTHS: readonly CrossLength[] = ['any', 'upTo5', 6, 'from7'];

function read(): Partial<Record<keyof Persisted, unknown>> {
  try {
    const raw = preferencesStorage.get(KEY);
    return (raw ? (JSON.parse(raw) as object | null) : null) ?? {};
  } catch {
    return {};
  }
}

function load(): Persisted {
  const { crossColor, crossLength, timing, picked, order } = read();
  const names = (kind: CaseKind): string[] => {
    const list = (picked as Record<string, unknown> | undefined)?.[kind];
    return Array.isArray(list)
      ? list.filter((name) => typeof name === 'string' && caseNamed(name)?.kind === kind)
      : [];
  };
  return {
    crossColor: crossColor === 'any' ? 'any' : 'white',
    crossLength: CROSS_LENGTHS.find((length) => length === crossLength) ?? 'any',
    timing: timing === 'hand' ? 'hand' : 'cube',
    picked: { f2l: names('f2l'), oll: names('oll'), pll: names('pll') },
    order: Object.fromEntries(
      (['f2l', 'oll', 'pll'] as const).flatMap((kind) => {
        const chosen = (order as Record<string, unknown> | undefined)?.[kind];
        const known = CASE_ORDERS.find((each) => each === chosen);
        return known ? [[kind, known]] : [];
      }),
    ),
  };
}

/** Choices of the training, kept on this device. */
export const useTrainingChoices = create<TrainingStore>((set, get) => {
  const persist = (patch: Partial<Persisted>) => {
    set(patch);
    const { crossColor, crossLength, timing, picked, order } = get();
    try {
      preferencesStorage.set(
        KEY,
        JSON.stringify({ crossColor, crossLength, timing, picked, order }),
      );
    } catch {
      // They are a convenience; the training works with the defaults.
    }
  };
  return {
    ...load(),
    tab: 'oll',
    setTab: (tab) => set({ tab }),
    setCrossColor: (crossColor) => persist({ crossColor }),
    setCrossLength: (crossLength) => persist({ crossLength }),
    setTiming: (timing) => persist({ timing }),
    setPicked: (kind, names) => persist({ picked: { ...get().picked, [kind]: names } }),
    setOrder: (kind, order) => persist({ order: { ...get().order, [kind]: order } }),
  };
});
