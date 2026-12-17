import { isPuzzleId, normalizeScramble, type PuzzleId } from './index';

/**
 * The scramble generated ahead, kept for the next time the app opens: making
 * the first one takes most of the opening (the solver fills its tables).
 */
export function writeSavedScramble(puzzle: PuzzleId, scramble: string): string {
  return JSON.stringify({ puzzle, scramble });
}

/** The saved scramble, if there is one for this puzzle. */
export function readSavedScramble(raw: string | null, puzzle: PuzzleId): string | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { puzzle?: unknown; scramble?: unknown } | null;
    if (typeof saved?.puzzle !== 'string' || !isPuzzleId(saved.puzzle)) return null;
    if (saved.puzzle !== puzzle || typeof saved.scramble !== 'string') return null;
    return normalizeScramble(saved.scramble) || null;
  } catch {
    return null;
  }
}
