import { useFocusMode } from '@/state/focus';

import type { Database } from './client';
import type { SolveRepository } from './repository';

// Native storage isn't deleted with the app open; see guard.web.ts for the web.

/** Puts back the database put aside, if the browser deleted it. Before the migrations. */
export async function restoreDatabase(database: Database): Promise<void> {
  void database;
}

/** Puts back what was recorded after the copy. After the migrations. */
export async function restoreSolves(repository: SolveRepository): Promise<void> {
  void repository;
}

/** The repository, watched for the database disappearing. */
export function protect(database: Database, repository: SolveRepository): SolveRepository {
  void database;
  return repository;
}

/** Something couldn't be read: is the database still there? */
export function suspectLoss(): void {}

/**
 * Nothing would be lost by reloading now for a new version: no solve is held
 * or running. Saving one takes a moment and the reload waits for the app to
 * leave the screen, so that is all native needs (see guard.web.ts for more).
 */
export function settled(): boolean {
  return !useFocusMode.getState().active;
}
