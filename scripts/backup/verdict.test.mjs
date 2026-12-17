import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  compareCounts,
  countsSummary,
  cronJobNames,
  EXPECTED,
  migrationVersions,
  RETENTION_DAYS,
  retentionProblems,
  retentionSummary,
  structureProblems,
  structureSummary,
} from './verdict.mjs';

const migrationsFolder = new URL('../../supabase/migrations/', import.meta.url);
const migrationFiles = readdirSync(migrationsFolder);
const migrationsText = migrationFiles
  .map((name) => readFileSync(new URL(name, migrationsFolder), 'utf8'))
  .join('\n');

const cronJobs =
  "select cron.schedule('remove-unconfirmed-accounts', '30 4 * * *', 'select sync.remove_unconfirmed_accounts()');\n";

const wholeFacts = () => ({
  migrations: migrationVersions(migrationFiles),
  tables: [...EXPECTED.tables, 'auth.sessions'],
  authTablesWithRows: ['auth.identities', 'auth.schema_migrations', 'auth.users'],
  functions: [...EXPECTED.functions],
  foreignKeys: [...EXPECTED.foreignKeys, 'auth.identities -> auth.users'],
  counts: { 'auth.users': 3, 'auth.identities': 3, 'sync.accounts': 2, 'sync.rows': 10 },
});

describe('what a backup must have', () => {
  it('names only things the migrations create', () => {
    for (const table of EXPECTED.tables.filter((name) => name.startsWith('sync.'))) {
      expect(migrationsText).toContain(`create table ${table} (`);
    }
    for (const name of EXPECTED.functions) {
      expect(migrationsText).toContain(`function public.${name}(`);
    }
    for (const name of EXPECTED.cronJobs) expect(migrationsText).toContain(`'${name}'`);
  });

  it('names every function the migrations open to signed-in people', () => {
    const opened = [...migrationsText.matchAll(/create (?:or replace )?function public\.(\w+)\(/g)]
      .map((match) => match[1])
      .filter((name, index, names) => names.indexOf(name) === index)
      .sort();
    expect(opened).toEqual([...EXPECTED.functions].sort());
  });

  it('reads the versions from the names of the migration files', () => {
    expect(
      migrationVersions(['20261130114132_sync.sql', 'README.md', '20261203125043_drills.sql']),
    ).toEqual(['20261130114132', '20261203125043']);
  });
});

describe('structure of a restored backup', () => {
  it('passes when everything is there', () => {
    expect(structureProblems({ facts: wholeFacts(), migrationFiles, cronJobs })).toEqual([]);
    expect(structureSummary([])).toContain('are all in the backup');
  });

  it('fails when the restore left nothing to read', () => {
    expect(structureProblems({ facts: null, migrationFiles, cronJobs })).toHaveLength(1);
  });

  it('fails on a migration missing from the backup, and on one missing from the repository', () => {
    const facts = wholeFacts();
    const [first, ...rest] = facts.migrations;
    facts.migrations = [...rest, '20270101000000'];
    const problems = structureProblems({ facts, migrationFiles, cronJobs });
    expect(problems).toEqual([
      `Migration \`${first}\` is in supabase/migrations but not in the backup.`,
      'Migration `20270101000000` is in the backup but not in supabase/migrations.',
    ]);
  });

  it('fails when the backup records no migrations at all', () => {
    const problems = structureProblems({
      facts: { ...wholeFacts(), migrations: null },
      migrationFiles,
      cronJobs,
    });
    expect(problems.join('\n')).toContain('records no migrations');
  });

  it('fails on each table, function and foreign key that is missing', () => {
    const facts = wholeFacts();
    facts.tables = facts.tables.filter((name) => name !== 'sync.rows');
    facts.functions = facts.functions.filter((name) => name !== 'sync_push');
    facts.foreignKeys = [];
    expect(structureProblems({ facts, migrationFiles, cronJobs })).toEqual([
      'Table `sync.rows` is missing.',
      'Function `sync_push` is missing.',
      'Foreign key `sync.accounts -> auth.users` is missing.',
      'Foreign key `sync.rows -> auth.users` is missing.',
    ]);
  });

  it('fails when it holds a session, and when nobody looked', () => {
    const held = { ...wholeFacts(), authTablesWithRows: ['auth.refresh_tokens', 'auth.users'] };
    expect(structureProblems({ facts: held, migrationFiles, cronJobs })).toEqual([
      "`auth.refresh_tokens` has rows: a copy must not hold anyone's session.",
    ]);
    const unseen = { ...wholeFacts(), authTablesWithRows: undefined };
    expect(structureProblems({ facts: unseen, migrationFiles, cronJobs })).toHaveLength(1);
  });

  it('fails without the pg_cron file, with an empty one, and without its job', () => {
    const facts = wholeFacts();
    expect(structureProblems({ facts, migrationFiles, cronJobs: null })).toEqual([
      'The backup has no cron-jobs.sql.',
    ]);
    expect(structureProblems({ facts, migrationFiles, cronJobs: '\n' })).toEqual([
      'cron-jobs.sql is empty: no pg_cron job was saved.',
    ]);
    expect(
      structureProblems({
        facts,
        migrationFiles,
        cronJobs: "select cron.schedule('another', '* * * * *', 'select 1');\n",
      }),
    ).toEqual(['pg_cron job `remove-unconfirmed-accounts` is missing.']);
  });

  it("reads a job's name with a quote in it", () => {
    expect(cronJobNames("select cron.schedule('it''s', '* * * * *', 'select 1');")).toEqual([
      "it's",
    ]);
  });
});

describe('rows of a restored backup', () => {
  const source = { 'auth.users': 3, 'auth.identities': 3, 'sync.accounts': 2, 'sync.rows': 10 };
  const empty = { 'auth.users': 0, 'auth.identities': 0, 'sync.accounts': 0, 'sync.rows': 0 };

  it('passes without a warning when every count is the same and none is zero', () => {
    const comparison = compareCounts(source, { ...source });
    expect(comparison).toMatchObject({ failed: false, warned: false });
    expect(countsSummary(comparison)).not.toContain('WARNING');
  });

  it('fails when a count differs', () => {
    expect(compareCounts(source, { ...source, 'sync.rows': 9 }).failed).toBe(true);
  });

  it('fails when the source had rows and the restore brought none', () => {
    const comparison = compareCounts(source, empty);
    expect(comparison.failed).toBe(true);
    expect(countsSummary(comparison)).toContain('does not match the source');
  });

  it('fails when the restore has rows the source did not', () => {
    expect(compareCounts(empty, source).failed).toBe(true);
  });

  it('passes with a warning when both sides are empty, and says so in the summary', () => {
    const comparison = compareCounts(empty, { ...empty });
    expect(comparison).toMatchObject({ failed: false, warned: true });
    const summary = countsSummary(comparison);
    expect(summary).toContain('[!WARNING]');
    expect(summary).toContain('| `auth.users` | 0 | 0 | empty on both sides |');
  });

  it('warns about the one table that is empty on both sides', () => {
    const comparison = compareCounts({ ...source, 'sync.rows': 0 }, { ...source, 'sync.rows': 0 });
    expect(comparison).toMatchObject({ failed: false, warned: true });
    expect(countsSummary(comparison)).toContain('Nothing to compare in `sync.rows`');
  });

  it('fails when a count is not there, on either side', () => {
    expect(compareCounts(undefined, source).failed).toBe(true);
    expect(compareCounts(source, undefined).failed).toBe(true);
    expect(compareCounts(source, { ...source, 'auth.users': null }).failed).toBe(true);
  });
});

describe('how long copies are kept', () => {
  const now = new Date('2027-03-01T08:00:00Z');
  const recent = { Key: 'prod/recent.tar', LastModified: '2027-01-30T07:20:00+00:00' };
  const old = { Key: 'prod/old.tar', LastModified: '2027-01-27T07:20:00+00:00' };

  it('passes while none is past its time, with a margin for R2 to delete it', () => {
    expect(retentionProblems([recent], now)).toEqual([]);
    expect(retentionSummary([])).toContain(`older than ${RETENTION_DAYS} days`);
  });

  it('fails on a copy that should be gone, or whose date can’t be read', () => {
    expect(retentionProblems([recent, old], now)).toEqual([
      '`prod/old.tar` should have been deleted.',
    ]);
    expect(retentionProblems([{ Key: 'prod/odd.tar', LastModified: '' }], now)).toHaveLength(1);
  });

  it('fails when nothing was listed', () => {
    expect(retentionProblems(null, now)).toHaveLength(1);
    expect(retentionProblems([], now)).toHaveLength(1);
  });

  it('is what the privacy policy says, in both languages', () => {
    const texts = ['en-US', 'pt-BR'].map((language) =>
      JSON.parse(
        readFileSync(new URL(`../../apps/app/src/i18n/${language}.json`, import.meta.url), 'utf8'),
      ),
    );
    for (const { privacy } of texts) {
      expect(privacy.sections.account.body).toContain(String(RETENTION_DAYS));
      expect(privacy.sections.deleting.body).toContain(String(RETENTION_DAYS));
    }
  });
});
