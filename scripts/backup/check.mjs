// Judges a backup after it was restored into a throwaway database, for the
// backup workflow. Writes the verdict to the job's summary (and to the log),
// and fails when the backup is not whole.
//
//   node scripts/backup/check.mjs structure <folder of the backup> <facts.json>
//   node scripts/backup/check.mjs counts <folder of the backup> <facts.json>
//   node scripts/backup/check.mjs retention <copies.json>
//
// facts.json is what inspect.sh printed about the restored database, and
// copies.json what R2 lists: the Key and LastModified of each copy. A file
// that is missing or unreadable is a failure, never a pass.
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  compareCounts,
  countsSummary,
  retentionProblems,
  retentionSummary,
  structureProblems,
  structureSummary,
} from './verdict.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** @param {string} file */
const readText = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/** @param {string} file */
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** @param {string} markdown */
const report = (markdown) => {
  console.log(markdown);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `${markdown}\n`);
};

const [check, folder, factsFile] = process.argv.slice(2);
if (check === 'retention' && folder) {
  const problems = retentionProblems(readJson(folder), new Date());
  report(retentionSummary(problems));
  process.exit(problems.length === 0 ? 0 : 1);
}
if ((check !== 'structure' && check !== 'counts') || !folder || !factsFile) {
  console.error(
    'Usage: check.mjs structure|counts <folder of the backup> <facts.json>, or retention <copies.json>',
  );
  process.exit(2);
}

const facts = readJson(factsFile);

if (check === 'structure') {
  const problems = structureProblems({
    facts,
    migrationFiles: readdirSync(path.join(root, 'supabase/migrations')),
    cronJobs: readText(path.join(folder, 'cron-jobs.sql')),
  });
  report(structureSummary(problems));
  process.exit(problems.length === 0 ? 0 : 1);
}

const manifest = readJson(path.join(folder, 'manifest.json'));
const comparison = compareCounts(manifest?.counts, facts?.counts);
report(countsSummary(comparison));
if (comparison.warned && !comparison.failed) {
  console.log('::warning::The source had no rows in some tables: nothing to compare there.');
}
process.exit(comparison.failed ? 1 : 0);
