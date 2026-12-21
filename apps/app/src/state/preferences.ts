import { getLocales } from 'expo-localization';
import { create } from 'zustand';

import type { FoundDevice } from '@/bluetooth/types';
import type { DeviceKind } from '@/core/devices/identify';
import type { Precision } from '@/core/format/time';
import { startingLanguage, type Language } from '@/core/language';

import { preferencesStorage } from './storage';

export type ThemePreference = 'system' | 'light' | 'dark';
/** How long the screen must be held before release starts the timer. */
export type HoldMs = 0 | 300 | 550;
/** Times are measured by the timer, or typed in by hand. */
export type TimeEntry = 'timer' | 'typing';

/** With a smart cube, the time starts at its first turn, or by hand. */
export type CubeStart = 'turn' | 'hold';
/** Where the cube is while it is scrambled. */
export type CubePlace = 'stage' | 'corner';

type Persisted = {
  theme: ThemePreference;
  /** The device's the first time the app opens; from then on, the one chosen. */
  language: Language;
  activeSessionId: string | null;
  holdMs: HoldMs;
  precision: Precision;
  timeEntry: TimeEntry;
  /** While a solve runs, a word takes the place of the time. */
  hideRunningTime: boolean;
  /** WCA inspection (15 s) before each solve. */
  inspection: boolean;
  /** Speak the 8 s and 12 s warnings during inspection. */
  inspectionVoice: boolean;
  /** Also show ao50 and ao1000. */
  longAverages: boolean;
  /** The smart timer connected last, if one ever was. */
  smartTimer: FoundDevice | null;
  /** The smart cube connected last. Its address never leaves this device. */
  smartCube: FoundDevice | null;
  /** Which of the two to reconnect to: one at a time. */
  lastDevice: DeviceKind | null;
  cubeStart: CubeStart;
  cubePlace: CubePlace;
  /** The cube is on the screen while it is solved. */
  cubeWhileSolving: boolean;
  /** Turning a face of the solved cube there and back brings another scramble. */
  cubeSkips: boolean;
  /** The cube on the screen follows the hand, when the cube has a gyroscope. */
  cubeGyroscope: boolean;
  /** Web, on a computer: single keys act on the screen (src/core/shortcuts.ts). */
  keyboardShortcuts: boolean;
  /** Desk (wide web): the sessions column on the left is folded away. */
  shelfCollapsed: boolean;
  /** Desk: the times and stats column on the right is folded away. */
  ledgerCollapsed: boolean;
  /** Training: "Not now" on what a smart cube would add. */
  smartCubeHintDismissed: boolean;
  /** Web: the notice that the browser may clear the times was given once. */
  browserDataNoticed: boolean;
  /** Stats: the trend was read once, so it no longer says how. */
  trendRead: boolean;
  /** When the system's review dialog was asked for, in ms: once, ever (src/core/review.ts). */
  reviewAskedAt: number | null;
  /** Which of the changes in `load` these preferences already went through. */
  version: number;
};

type Preferences = Persisted & {
  setTheme: (theme: ThemePreference) => void;
  setLanguage: (language: Language) => void;
  setActiveSessionId: (id: string) => void;
  setHoldMs: (holdMs: HoldMs) => void;
  setPrecision: (precision: Precision) => void;
  setTimeEntry: (timeEntry: TimeEntry) => void;
  setHideRunningTime: (hideRunningTime: boolean) => void;
  setInspection: (inspection: boolean) => void;
  setInspectionVoice: (inspectionVoice: boolean) => void;
  setLongAverages: (longAverages: boolean) => void;
  setSmartTimer: (smartTimer: FoundDevice | null) => void;
  setSmartCube: (smartCube: FoundDevice | null) => void;
  setLastDevice: (lastDevice: DeviceKind | null) => void;
  setCubeStart: (cubeStart: CubeStart) => void;
  setCubePlace: (cubePlace: CubePlace) => void;
  setCubeWhileSolving: (cubeWhileSolving: boolean) => void;
  setCubeSkips: (cubeSkips: boolean) => void;
  setCubeGyroscope: (cubeGyroscope: boolean) => void;
  setKeyboardShortcuts: (keyboardShortcuts: boolean) => void;
  setShelfCollapsed: (shelfCollapsed: boolean) => void;
  setLedgerCollapsed: (ledgerCollapsed: boolean) => void;
  setSmartCubeHintDismissed: (smartCubeHintDismissed: boolean) => void;
  setBrowserDataNoticed: (browserDataNoticed: boolean) => void;
  setTrendRead: (trendRead: boolean) => void;
  setReviewAskedAt: (reviewAskedAt: number | null) => void;
};

const KEY = 'preferences';

const defaults: Omit<Persisted, 'language'> = {
  theme: 'system',
  activeSessionId: null,
  holdMs: 300,
  precision: 2,
  timeEntry: 'timer',
  hideRunningTime: false,
  inspection: false,
  inspectionVoice: true,
  longAverages: false,
  smartTimer: null,
  smartCube: null,
  lastDevice: null,
  cubeStart: 'turn',
  cubePlace: 'stage',
  cubeWhileSolving: true,
  cubeSkips: false,
  cubeGyroscope: true,
  keyboardShortcuts: true,
  shelfCollapsed: false,
  ledgerCollapsed: false,
  smartCubeHintDismissed: false,
  browserDataNoticed: false,
  trendRead: false,
  reviewAskedAt: null,
  version: 1,
};

function read(): Partial<Persisted> {
  try {
    const raw = preferencesStorage.get(KEY);
    return (raw ? (JSON.parse(raw) as Partial<Persisted> | null) : null) ?? {};
  } catch {
    return {};
  }
}

function load(): Persisted {
  const saved = read();
  const language = startingLanguage(saved.language, getLocales()[0]?.languageCode);
  const state = { ...defaults, ...saved, language };
  // Saved before there were cubes: the timer was the only device there was.
  if (saved.lastDevice === undefined && saved.smartTimer) state.lastDevice = 'timer';
  // Before version 1 the cube was hidden during a solve, and every save wrote that down, chosen
  // or not: it shows now, once for everyone, as it does on a new install.
  if ((saved.version ?? 0) < 1) state.cubeWhileSolving = true;
  if (saved.language !== language || saved.version !== defaults.version) save(state);
  return state;
}

function save(state: Persisted) {
  try {
    const keys = ['language', ...(Object.keys(defaults) as (keyof typeof defaults)[])] as const;
    preferencesStorage.set(
      KEY,
      JSON.stringify(Object.fromEntries(keys.map((key) => [key, state[key]]))),
    );
  } catch {
    // Preferences are a convenience; the app works with defaults.
  }
}

/**
 * Small UI preferences, read synchronously at startup so the first frame
 * already has the right theme and language.
 */
export const usePreferences = create<Preferences>((set, get) => {
  const persist = (patch: Partial<Persisted>) => {
    set(patch);
    const state = get();
    save(state);
  };
  return {
    ...load(),
    setTheme: (theme) => persist({ theme }),
    setLanguage: (language) => persist({ language }),
    setActiveSessionId: (activeSessionId) => persist({ activeSessionId }),
    setHoldMs: (holdMs) => persist({ holdMs }),
    setPrecision: (precision) => persist({ precision }),
    setTimeEntry: (timeEntry) => persist({ timeEntry }),
    setHideRunningTime: (hideRunningTime) => persist({ hideRunningTime }),
    setInspection: (inspection) => persist({ inspection }),
    setInspectionVoice: (inspectionVoice) => persist({ inspectionVoice }),
    setLongAverages: (longAverages) => persist({ longAverages }),
    setSmartTimer: (smartTimer) => persist({ smartTimer }),
    setSmartCube: (smartCube) => persist({ smartCube }),
    setLastDevice: (lastDevice) => persist({ lastDevice }),
    setCubeStart: (cubeStart) => persist({ cubeStart }),
    setCubePlace: (cubePlace) => persist({ cubePlace }),
    setCubeWhileSolving: (cubeWhileSolving) => persist({ cubeWhileSolving }),
    setCubeSkips: (cubeSkips) => persist({ cubeSkips }),
    setCubeGyroscope: (cubeGyroscope) => persist({ cubeGyroscope }),
    setKeyboardShortcuts: (keyboardShortcuts) => persist({ keyboardShortcuts }),
    setShelfCollapsed: (shelfCollapsed) => persist({ shelfCollapsed }),
    setLedgerCollapsed: (ledgerCollapsed) => persist({ ledgerCollapsed }),
    setSmartCubeHintDismissed: (smartCubeHintDismissed) => persist({ smartCubeHintDismissed }),
    setBrowserDataNoticed: (browserDataNoticed) => persist({ browserDataNoticed }),
    setTrendRead: (trendRead) => persist({ trendRead }),
    setReviewAskedAt: (reviewAskedAt) => persist({ reviewAskedAt }),
  };
});
