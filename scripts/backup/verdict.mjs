// What makes a restored backup good or bad: pure rules, read by check.mjs.
// Summaries are Markdown, in English, for the workflow's job summary.

/** Tables whose rows are counted in the source and again after the restore. */
export const COUNTED_TABLES = /** @type {const} */ ([
  'auth.users',
  'auth.identities',
  'sync.accounts',
  'sync.rows',
]);

/**
 * What a restored database must have. A migration that adds a table, a
 * function the app calls, a reference to auth.users or a pg_cron job adds it
 * here (verdict.test.mjs checks these against supabase/migrations).
 */
export const EXPECTED = {
  tables: [
    'auth.identities',
    'auth.users',
    'supabase_migrations.schema_migrations',
    'sync.accounts',
    'sync.rows',
  ],
  functions: ['delete_account', 'sync_pull', 'sync_push', 'sync_summary'],
  foreignKeys: ['sync.accounts -> auth.users', 'sync.rows -> auth.users'],
  cronJobs: ['remove-unconfirmed-accounts'],
};

/** The only tables of auth whose rows a copy holds (dump.sh): never a session. */
export const AUTH_TABLES_KEPT = ['auth.identities', 'auth.schema_migrations', 'auth.users'];

/** How long a copy is kept: a rule of the bucket deletes it, and the privacy policy says it. */
export const RETENTION_DAYS = 30;
/** R2 deletes what expired within a day or so, not on the minute. */
const RETENTION_MARGIN_DAYS = 2;

/**
 * The versions of the migration files, as Supabase records them.
 * @param {string[]} fileNames names in supabase/migrations
 */
export function migrationVersions(fileNames) {
  return fileNames
    .map((name) => /^(\d+)_.+\.sql$/.exec(name)?.[1])
    .filter((version) => version !== undefined)
    .sort();
}

/**
 * The names of the jobs that cron-jobs.sql schedules.
 * @param {string} text
 */
export function cronJobNames(text) {
  return [...text.matchAll(/select cron\.schedule\('((?:[^']|'')*)'/g)].map((match) =>
    (match[1] ?? '').replaceAll("''", "'"),
  );
}

/**
 * @typedef {object} Facts what inspect.sh found in the restored database
 * @property {string[] | null} [migrations]
 * @property {string[]} [tables]
 * @property {string[]} [authTablesWithRows]
 * @property {string[]} [functions]
 * @property {string[]} [foreignKeys]
 * @property {Record<string, number | null>} [counts]
 */

/**
 * Everything wrong with the structure of a restored backup; empty when it is
 * whole. A missing answer counts as wrong: nothing passes by being absent.
 * @param {{ facts: Facts | null, migrationFiles: string[], cronJobs: string | null }} input
 * @returns {string[]}
 */
export function structureProblems({ facts, migrationFiles, cronJobs }) {
  if (!facts) return ['The restored database could not be read: the restore did not finish.'];
  const problems = [];

  const expected = migrationVersions(migrationFiles);
  const recorded = facts.migrations ? [...facts.migrations].sort() : null;
  if (expected.length === 0) problems.push('No migration files were found to compare with.');
  if (!recorded) {
    problems.push('The backup records no migrations (`supabase_migrations.schema_migrations`).');
  } else {
    for (const version of expected) {
      if (!recorded.includes(version)) {
        problems.push(`Migration \`${version}\` is in supabase/migrations but not in the backup.`);
      }
    }
    for (const version of recorded) {
      if (!expected.includes(version)) {
        problems.push(`Migration \`${version}\` is in the backup but not in supabase/migrations.`);
      }
    }
  }

  /** @param {string} what @param {string[]} wanted @param {string[] | undefined} found */
  const missing = (what, wanted, found) => {
    for (const name of wanted) {
      if (!found?.includes(name)) problems.push(`${what} \`${name}\` is missing.`);
    }
  };
  missing('Table', EXPECTED.tables, facts.tables);
  missing('Function', EXPECTED.functions, facts.functions);
  missing('Foreign key', EXPECTED.foreignKeys, facts.foreignKeys);

  if (!facts.authTablesWithRows) {
    problems.push('Nobody looked for sessions in the backup.');
  } else {
    for (const table of facts.authTablesWithRows) {
      if (!AUTH_TABLES_KEPT.includes(table)) {
        problems.push(`\`${table}\` has rows: a copy must not hold anyone's session.`);
      }
    }
  }

  if (cronJobs === null) {
    problems.push('The backup has no cron-jobs.sql.');
  } else if (cronJobs.trim() === '') {
    problems.push('cron-jobs.sql is empty: no pg_cron job was saved.');
  } else {
    missing('pg_cron job', EXPECTED.cronJobs, cronJobNames(cronJobs));
  }
  return problems;
}

/**
 * @typedef {object} CountRow
 * @property {string} table
 * @property {number | null} source
 * @property {number | null} restored
 * @property {'same' | 'different' | 'empty' | 'missing'} verdict
 */

/**
 * @param {number | null} before
 * @param {number | null} after
 * @returns {CountRow['verdict']}
 */
function countVerdict(before, after) {
  if (before === null || after === null) return 'missing';
  if (before !== after) return 'different';
  return before === 0 ? 'empty' : 'same';
}

/**
 * Compares how many rows the source had when the dump was taken with how many
 * the restore brought back. Any difference fails, and so does a count that is
 * not there. A table empty on both sides passes, with a warning: an empty
 * table proves nothing about its rows.
 * @param {Record<string, number | null> | undefined} source
 * @param {Record<string, number | null> | undefined} restored
 * @returns {{ failed: boolean, warned: boolean, rows: CountRow[] }}
 */
export function compareCounts(source, restored) {
  const rows = COUNTED_TABLES.map((table) => {
    const before = source?.[table] ?? null;
    const after = restored?.[table] ?? null;
    return { table, source: before, restored: after, verdict: countVerdict(before, after) };
  });
  return {
    failed: rows.some((row) => row.verdict === 'missing' || row.verdict === 'different'),
    warned: rows.some((row) => row.verdict === 'empty'),
    rows,
  };
}

/** @param {string[]} problems */
export function structureSummary(problems) {
  if (problems.length === 0) {
    return '### Structure\n\nMigrations, tables, functions, foreign keys and pg_cron jobs are all in the backup.\n';
  }
  return `### Structure: incomplete\n\n${problems.map((problem) => `- ${problem}`).join('\n')}\n`;
}

/**
 * The copies that should be gone by now. None listed is a failure too: the
 * one just made has to be there.
 * @param {{ Key: string, LastModified: string }[] | null} copies as R2 lists them
 * @param {Date} now
 * @returns {string[]}
 */
export function retentionProblems(copies, now) {
  if (!copies?.length) return ['The copies in R2 could not be listed.'];
  const oldest = now.getTime() - (RETENTION_DAYS + RETENTION_MARGIN_DAYS) * 24 * 60 * 60 * 1000;
  // Written so a date that can't be read counts as too old.
  return copies
    .filter(({ LastModified }) => !(Date.parse(LastModified) >= oldest))
    .map(({ Key }) => `\`${Key}\` should have been deleted.`);
}

/** @param {string[]} problems */
export function retentionSummary(problems) {
  if (problems.length === 0) {
    return `### Retention\n\nNo copy is older than ${RETENTION_DAYS} days.\n`;
  }
  return [
    `### Retention: copies older than ${RETENTION_DAYS} days`,
    '',
    ...problems.map((problem) => `- ${problem}`),
    '',
    'The privacy policy promises they are gone. Check the lifecycle rule of the bucket (docs/SUPABASE.md, "Backup").',
    '',
  ].join('\n');
}

const verdictWords = {
  same: 'same',
  different: '**different**',
  empty: 'empty on both sides',
  missing: '**not counted**',
};

/** @param {ReturnType<typeof compareCounts>} comparison */
export function countsSummary(comparison) {
  const shown = (/** @type {number | null} */ count) => (count === null ? '?' : String(count));
  const lines = [
    `### Rows${comparison.failed ? ': the restore does not match the source' : ''}`,
    '',
    '| Table | Source | Restored | |',
    '| --- | ---: | ---: | --- |',
    ...comparison.rows.map(
      (row) =>
        `| \`${row.table}\` | ${shown(row.source)} | ${shown(row.restored)} | ${verdictWords[row.verdict]} |`,
    ),
    '',
  ];
  if (comparison.warned && !comparison.failed) {
    const empty = comparison.rows.filter((row) => row.verdict === 'empty').map((row) => row.table);
    lines.push(
      `> [!WARNING]\n> Nothing to compare in ${empty.map((table) => `\`${table}\``).join(', ')}: the source had no rows there, so this run does not prove their data comes back.`,
      '',
    );
  }
  return lines.join('\n');
}
