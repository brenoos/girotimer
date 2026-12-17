import { exportFileName, toBackupJson, toCsv, type BackupData } from '@/core/backup';
import type { SolveRepository } from '@/db/repository';

import { saveTextFile } from './files';

/** Saves a backup to a file. Returns how many solves it has. */
export async function saveBackup(data: BackupData): Promise<number> {
  const now = Date.now();
  await saveTextFile(exportFileName(now, 'json'), toBackupJson(data, now), 'application/json');
  return data.solves.length;
}

/** Saves everything on this device to a file. Returns how many solves it has. */
export async function exportData(
  repository: SolveRepository,
  kind: 'json' | 'csv',
): Promise<number> {
  const data = await repository.exportAll();
  if (kind === 'json') return saveBackup(data);
  await saveTextFile(exportFileName(Date.now(), 'csv'), toCsv(data), 'text/csv');
  return data.solves.length;
}
