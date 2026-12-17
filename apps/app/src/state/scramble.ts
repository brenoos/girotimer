import { randomUUID } from 'expo-crypto';
import { create } from 'zustand';

import { generateScramble, seedScrambler, type PuzzleId } from '@/core/scramble';
import { readSavedScramble, writeSavedScramble } from '@/core/scramble/saved';

import { useOpening } from './opening';
import { preferencesStorage } from './storage';

type ScrambleQueue = {
  puzzle: PuzzleId | null;
  /** The scramble shown now; null while the first one is being generated. */
  current: string | null;
  /** Generated ahead, so a new scramble appears instantly after a solve. */
  next: string | null;
  /** Shows scrambles for `puzzle`, generating them if the puzzle changed. */
  showFor: (puzzle: PuzzleId) => void;
  /** Moves to the next scramble (after a solve, or when skipped). */
  advance: () => void;
};

let seeded = false;
/** A new scramble, from a generator that was seeded first. */
function generate(puzzle: PuzzleId): string {
  if (!seeded) {
    // csTimer falls back to the clock when crypto.getRandomValues is missing
    // (Hermes); seeding from expo-crypto keeps scrambles unpredictable.
    seedScrambler(randomUUID() + randomUUID());
    seeded = true;
  }
  return generateScramble(puzzle);
}

/** Runs after the current frame so generating never blocks a render. */
function later(task: () => void) {
  setTimeout(task, 0);
}

const KEY = 'nextScramble';

/** Keeps the scramble generated ahead for the next opening, or forgets it. */
function save(raw: string) {
  try {
    preferencesStorage.set(KEY, raw);
  } catch {
    // Without it the next opening generates its own.
  }
}

/** The scramble the last visit left ready. Taken once: it never comes back. */
function takeSaved(puzzle: PuzzleId): string | null {
  try {
    const saved = readSavedScramble(preferencesStorage.get(KEY), puzzle);
    if (saved) save('');
    return saved;
  } catch {
    return null;
  }
}

/**
 * Runs once the opening's animation is under way: generating takes long
 * enough to hold back its start, and after that it runs off this thread.
 */
function onceOpening(task: () => void) {
  if (useOpening.getState().started) {
    later(task);
    return;
  }
  const unsubscribe = useOpening.subscribe(({ started }) => {
    if (!started) return;
    unsubscribe();
    later(task);
  });
}

export const useScrambles = create<ScrambleQueue>((set, get) => {
  const prefetch = (puzzle: PuzzleId) => {
    onceOpening(() => {
      if (get().puzzle !== puzzle || get().next) return;
      const next = generate(puzzle);
      set({ next });
      save(writeSavedScramble(puzzle, next));
    });
  };

  return {
    puzzle: null,
    current: null,
    next: null,

    showFor: (puzzle) => {
      if (get().puzzle === puzzle) return;
      const saved = takeSaved(puzzle);
      set({ puzzle, current: saved, next: null });
      if (saved) {
        prefetch(puzzle);
        return;
      }
      later(() => {
        if (get().puzzle !== puzzle) return;
        set({ current: generate(puzzle) });
        prefetch(puzzle);
      });
    },

    advance: () => {
      const { puzzle, next } = get();
      if (!puzzle) return;
      if (next) {
        set({ current: next, next: null });
        save('');
        prefetch(puzzle);
      } else {
        set({ current: null });
        later(() => {
          if (get().puzzle !== puzzle) return;
          set({ current: generate(puzzle) });
          prefetch(puzzle);
        });
      }
    },
  };
});
