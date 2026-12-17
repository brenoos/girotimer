// Writes Giro's source code as a zip, to hand to whoever asks for it (GPLv3 §6)
// without opening the repository:
//
//   apps/app/dist/giro-source.zip   giro-<version>/…, the files of the last commit
//
// `pnpm run build:web` runs it after the export, so the site serves it next to
// the app (the About screen links to it). On its own, to send it to someone:
//
//   pnpm run source [output folder, apps/app/dist by default]
//
// Only what is committed goes in (git archive, no history): .env files and the
// rest of .gitignore never do, nor what PRIVATE lists below. The lockfile goes
// in without the importers left out (PRIVATE_IMPORTERS), so that
// `pnpm install --frozen-lockfile` works in the folder the zip makes.
// csTimer's source, which cstimer_module is compiled from, is committed in
// vendor/cstimer-0.1.5 and goes in like the rest.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SOURCE_FILE } from '../apps/app/src/core/legal/legal.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Committed, but not part of the published source: internal notes, the editor's
 * and agents' files, and the closed backend. Globs (git's `glob` magic, where
 * `**` is any number of folders, none included), from the repository's root.
 */
export const PRIVATE = [
  // The editor's settings and local servers, in any folder.
  '**/.claude/**',
  // Agent skills from other projects (npx skills) and their lock files.
  '**/.agents/**',
  '**/skills-lock.json',
  '.agent/**',
  '.github/skills/**',
  // Plans and decisions, with links to private drawings.
  'docs/PLAN.md',
  // The closed AI backend (runs as a service, not distributed).
  'apps/server/**',
];

/** Workspace packages in PRIVATE: the published lockfile leaves them out. */
export const PRIVATE_IMPORTERS = ['apps/server'];

const git = (...parameters) =>
  execFileSync('git', parameters, { cwd: root, encoding: 'utf8' }).trim();

/** The version in apps/app/app.json, the one the apps show in About. */
export const appVersion = () =>
  JSON.parse(readFileSync(path.join(root, 'apps/app/app.json'), 'utf8')).expo.version;

/** The note at the top of the zip: what it is and how to build it. */
export function sourceNote({ version, commit, date }) {
  return `Giro ${version}, source code
Commit ${commit}, ${date}.

Giro's own code is free software under the GPL-3.0 or later: see LICENSE,
and apps/app/public/third-party.txt for the works it includes. One of them,
csTimer, is under the GPL-3.0 only, so Giro as a whole, with it, is conveyed
under the GPL-3.0.

To build it, with Node 22 or later and pnpm (via Corepack):

  corepack enable
  pnpm install --frozen-lockfile
  pnpm run build:web    the web app, in apps/app/dist/
  pnpm run ios          iOS (needs Xcode)
  pnpm run android      Android (needs Android Studio)

The scramblers (cstimer_module 0.1.5, from npm) and the QiYi smart timer
protocol are csTimer's (https://github.com/cs0x7f/cstimer), under the GPL-3.0
only; csTimer's README also grants the additional permission to convey them
through mobile app stores. The source cstimer_module is compiled from, with
how to build it, is in vendor/cstimer-0.1.5.
`;
}

const DEPENDENCY_GROUPS = new Set(['dependencies', 'devDependencies', 'optionalDependencies']);

/** A key or value of the lockfile, without its quotes. @param {string} text */
const unquoted = (text) =>
  text
    .trim()
    .replace(/^'(.*)'$/, '$1')
    .replace(/''/g, "'");

/** The indentation of a line, in spaces, and its `key: value`. @param {string} line */
const entryOf = (line) => {
  const match = /^( *)('(?:[^']|'')*'|[^:\s][^:]*?):(?: (.*))?$/.exec(line);
  return match ? { depth: match[1].length, key: unquoted(match[2]), value: match[3] } : undefined;
};

/** The snapshot a dependency resolved to `version` is. @param {string} name @param {string} version */
const snapshotOf = (name, version) => {
  if (version.startsWith('link:')) return undefined;
  // An alias (npm:other@1.0.0) resolves to `other@1.0.0`.
  return version.split('(')[0].includes('@') ? version : `${name}@${version}`;
};

/**
 * Splits one section of a lockfile document (its lines after `section:`) into
 * its entries, two spaces in: `{ key, lines }`, the blank lines after each
 * included. @param {string[]} lines
 */
const entriesOf = (lines) => {
  const entries = [];
  for (const line of lines) {
    const entry = entryOf(line);
    if (entry?.depth === 2) entries.push({ key: entry.key, lines: [line] });
    else if (entries.length) entries.at(-1).lines.push(line);
    else entries.push({ key: undefined, lines: [line] });
  }
  return entries;
};

/** The snapshots an entry (an importer or a snapshot) depends on. @param {string[]} lines */
const dependenciesOf = (lines, isImporter) => {
  const found = [];
  let group;
  let name;
  for (const line of lines.slice(1)) {
    const entry = entryOf(line);
    if (!entry) continue;
    if (entry.depth === 4) group = entry.key;
    else if (!DEPENDENCY_GROUPS.has(group)) continue;
    else if (isImporter && entry.depth === 6) name = entry.key;
    else if (isImporter && entry.depth === 8 && entry.key === 'version' && name)
      found.push(snapshotOf(name, unquoted(entry.value)));
    else if (!isImporter && entry.depth === 6 && entry.value !== undefined)
      found.push(snapshotOf(entry.key, unquoted(entry.value)));
  }
  return found.filter(Boolean);
};

/** One YAML document of the lockfile without the importers in `removed`. */
function documentWithout(document, removed) {
  const lines = document.split('\n');
  /** @type {{ name: string | undefined, lines: string[] }[]} */
  const sections = [];
  for (const line of lines) {
    const entry = /^[^\s#-][^:]*:/.test(line) ? entryOf(line) : undefined;
    if (entry?.depth === 0) sections.push({ name: entry.key, lines: [line] });
    else if (sections.length) sections.at(-1).lines.push(line);
    else sections.push({ name: undefined, lines: [line] });
  }
  const section = (name) => sections.find((candidate) => candidate.name === name);
  const importers = section('importers');
  if (!importers) return document;
  const importerEntries = entriesOf(importers.lines.slice(1));
  const kept = importerEntries.filter((entry) => !removed.includes(entry.key));
  if (kept.length === importerEntries.length) return document;
  importers.lines = [importers.lines[0], ...kept.flatMap((entry) => entry.lines)];

  // What the importers left reach, through the snapshots.
  const snapshots = section('snapshots');
  const snapshotEntries = snapshots ? entriesOf(snapshots.lines.slice(1)) : [];
  const byKey = new Map(snapshotEntries.map((entry) => [entry.key, entry]));
  const reached = new Set();
  const pending = kept
    .filter((entry) => entry.key !== undefined)
    .flatMap((entry) => dependenciesOf(entry.lines, true));
  while (pending.length) {
    const key = pending.pop();
    if (reached.has(key)) continue;
    const snapshot = byKey.get(key);
    if (!snapshot) throw new Error(`pnpm-lock.yaml: ${key} has no snapshot.`);
    reached.add(key);
    pending.push(...dependenciesOf(snapshot.lines, false));
  }
  if (snapshots)
    snapshots.lines = [
      snapshots.lines[0],
      ...snapshotEntries
        .filter((entry) => entry.key === undefined || reached.has(entry.key))
        .flatMap((entry) => entry.lines),
    ];
  const packages = section('packages');
  if (packages) {
    const resolved = new Set([...reached].map((key) => key.split('(')[0]));
    packages.lines = [
      packages.lines[0],
      ...entriesOf(packages.lines.slice(1))
        .filter((entry) => entry.key === undefined || resolved.has(entry.key))
        .flatMap((entry) => entry.lines),
    ];
  }
  return sections.flatMap((candidate) => candidate.lines).join('\n');
}

/**
 * The lockfile (pnpm's, version 9) without the importers in `removed`, nor the
 * packages only they used: what `pnpm install` would write without them.
 * @param {string} text @param {string[]} removed
 */
export const lockfileWithout = (text, removed = PRIVATE_IMPORTERS) =>
  text
    .split(/^(?=---$)/m)
    .map((document) => documentWithout(document, removed))
    .join('');

/**
 * git archive's arguments for the zip of a commit, written to `output`, its
 * files inside `folder` (empty for none). `lockfile`, a file named
 * pnpm-lock.yaml, takes the place of the commit's.
 */
export function archiveArguments({
  version,
  commit,
  date,
  output,
  lockfile,
  format = 'zip',
  folder = `giro-${version}/`,
}) {
  return [
    'archive',
    `--format=${format}`,
    `--prefix=${folder}`,
    `--add-virtual-file=${folder}SOURCE.txt:${sourceNote({ version, commit, date })}`,
    // A file, not a virtual one: the lockfile is far longer than an argument may be.
    ...(lockfile ? [`--add-file=${lockfile}`] : []),
    ...(output ? [`--output=${output}`] : []),
    commit,
    '--',
    '.',
    ...PRIVATE.map((entry) => `:(exclude,glob)${entry}`),
    ...(lockfile ? [':(exclude)pnpm-lock.yaml'] : []),
  ];
}

/**
 * Archives a commit of the repository in `cwd`, with its lockfile without
 * PRIVATE_IMPORTERS: to `output` if given, otherwise returned.
 */
export function archive({ cwd = root, ...details }) {
  const run = (parameters, options = {}) =>
    execFileSync('git', parameters, { cwd, maxBuffer: 512 * 1024 * 1024, ...options });
  let lockfileText;
  try {
    lockfileText = run(['show', `${details.commit}:pnpm-lock.yaml`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    lockfileText = undefined;
  }
  const folder = mkdtempSync(path.join(tmpdir(), 'giro-lockfile-'));
  try {
    let lockfile;
    if (lockfileText !== undefined) {
      lockfile = path.join(folder, 'pnpm-lock.yaml');
      writeFileSync(lockfile, lockfileWithout(lockfileText));
    }
    return run(archiveArguments({ ...details, lockfile }));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The commit the zip is made of, and its date (YYYY-MM-DD). */
export const lastCommit = () => {
  const [commit, date] = git('log', '-1', '--format=%h %cs').split(' ');
  return { commit, date };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = path.resolve(root, process.argv[2] ?? 'apps/app/dist');
  let inRepository = true;
  try {
    git('rev-parse', '--is-inside-work-tree');
  } catch {
    inRepository = false;
  }
  if (!inRepository) {
    // Built from the zip itself: that zip is the source.
    console.log('Source code: not a git repository, no zip written.');
  } else {
    const changed = git('status', '--porcelain');
    if (changed)
      console.warn('Source code: there are uncommitted changes; the zip has the last commit only.');
    mkdirSync(output, { recursive: true });
    const file = path.join(output, SOURCE_FILE);
    const version = appVersion();
    archive({ version, ...lastCommit(), output: file });
    const shown = path.relative(root, file);
    console.log(`Source code: Giro ${version} in ${shown.startsWith('..') ? file : shown}`);
  }
}
