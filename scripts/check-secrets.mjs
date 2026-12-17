// Fails when a key, password or environment file is (or is about to be) in
// git, or ended up in the published web app. Prints where, never the value.
//
//   node scripts/check-secrets.mjs            files git would take, as they are
//   node scripts/check-secrets.mjs --staged   what the next commit takes
//   node scripts/check-secrets.mjs --history  everything ever committed
//   node scripts/check-secrets.mjs --env      local variables that go in the app
//   node scripts/check-secrets.mjs --dist     the built web app
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

import { filledNames, findSecrets, forbiddenFile, unsafePublicVariable } from './secrets.mjs';

/** @param {string} root @param {string[]} parameters */
const git = (root, ...parameters) =>
  execFileSync('git', parameters, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    stdio: ['ignore', 'pipe', 'ignore'],
  });

/** @param {string} text */
const list = (text) => text.split('\0').filter(Boolean);

/** @param {string} file @param {string} text */
function problemsIn(file, text) {
  const problems = findSecrets(text).map(({ kind, line }) => `${file}:${line}: ${kind}`);
  const forbidden = forbiddenFile(file);
  if (forbidden) problems.push(`${file}: ${forbidden}`);
  if (file.split('/').at(-1) === '.env.example') {
    problems.push(...filledNames(text).map((name) => `${file}: ${name} has a value`));
  }
  return problems;
}

/** The files git would take (tracked or not, except ignored ones). @param {string} root */
export function checkFiles(root) {
  const files = list(git(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'));
  return files
    .filter((file) => existsSync(path.join(root, file)))
    .filter((file) => statSync(path.join(root, file)).isFile())
    .flatMap((file) => problemsIn(file, readFileSync(path.join(root, file), 'utf8')));
}

/** What the next commit takes, which may differ from the file on disk. @param {string} root */
export function checkStaged(root) {
  const files = list(git(root, 'diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRT'));
  return files.flatMap((file) => problemsIn(file, git(root, 'show', `:${file}`)));
}

/**
 * The text of each blob among the objects, all read by one git process (one per
 * object takes minutes). Sizes are in bytes, so it walks the raw output and only
 * then decodes. Anything unexpected throws: a check that skips isn't a check.
 * @param {string} root @param {string[]} objects @returns {Map<string, string>}
 */
function readBlobs(root, objects) {
  const blobs = new Map();
  if (objects.length === 0) return blobs;
  const output = execFileSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input: objects.join('\n') + '\n',
    maxBuffer: 1 << 30,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  let position = 0;
  for (const object of objects) {
    const headerEnd = output.indexOf('\n', position);
    const header = output.toString('utf8', position, Math.max(position, headerEnd));
    const [, name, type, size] = /^([0-9a-f]+) ([a-z]+) ([0-9]+)$/.exec(header) ?? [];
    const start = headerEnd + 1;
    const end = start + Number(size);
    // After the content comes a line break that isn't part of it.
    if (name !== object || output[end] !== 0x0a) {
      throw new Error(`Could not read the object ${object} from the history.`);
    }
    if (type === 'blob') blobs.set(object, output.toString('utf8', start, end));
    position = end + 1;
  }
  return blobs;
}

/**
 * Every name each blob ever had, by blob. `rev-list --objects` gives one name per
 * blob, so an environment file with the same content as another file would hide
 * behind it. Each commit is compared with each of its parents, so what a merge
 * brought by itself shows too.
 * @param {string} root @returns {Map<string, Set<string>>}
 */
function namesInHistory(root) {
  const names = new Map();
  const changes = execFileSync(
    'git',
    ['diff-tree', '--stdin', '-r', '-m', '--root', '--raw', '-z', '--no-renames', '--no-commit-id'],
    {
      cwd: root,
      encoding: 'utf8',
      input: git(root, 'rev-list', '--all'),
      maxBuffer: 1 << 30,
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  );
  // ":old-mode new-mode old-blob new-blob status", then the name.
  const fields = list(changes);
  for (let index = 0; index < fields.length; index += 2) {
    const [, mode, object] =
      /^:[0-7]{6} ([0-7]{6}) [0-9a-f]{40,} ([0-9a-f]{40,}) [A-Z]$/.exec(fields[index] ?? '') ?? [];
    const file = fields[index + 1];
    if (!mode || !object || !file) throw new Error('Could not read the changes in the history.');
    // Deleted (its content came in an earlier commit), or a submodule's commit.
    if (mode === '000000' || mode === '160000') continue;
    names.set(object, (names.get(object) ?? new Set()).add(file));
  }
  return names;
}

/**
 * Every version of every file ever committed, on any branch, under every name it had.
 * @param {string} root
 */
export function checkHistory(root) {
  const names = namesInHistory(root);
  /** @type {Map<string, string>} */
  const objects = new Map();
  for (const line of git(root, 'rev-list', '--all', '--objects').split('\n')) {
    const [, object, name] = /^([0-9a-f]{40,})(?: (.*))?$/.exec(line) ?? [];
    if (object && !objects.has(object)) objects.set(object, name || object);
  }
  for (const object of names.keys()) if (!objects.has(object)) objects.set(object, object);
  const blobs = readBlobs(root, [...objects.keys()]);
  return [...blobs].flatMap(([object, text]) => {
    // Without a name in any commit, it is in the history by a tag.
    const files = names.get(object) ?? [objects.get(object) ?? object];
    return [...files].flatMap((file) =>
      problemsIn(file, text).map((problem) => `${problem} (in the history)`),
    );
  });
}

/** Local variables: name → value, from every environment file in the workspace. @param {string} root */
function localVariables(root) {
  const directories = [root, path.join(root, 'apps/app'), path.join(root, 'apps/server')];
  return directories.flatMap((directory) => {
    if (!existsSync(directory)) return [];
    const files = readdirSync(directory).filter((name) => /^\.env($|\.)/.test(name));
    return files.flatMap((file) => {
      const fullPath = path.join(directory, file);
      const relativeFile = path.relative(root, fullPath);
      return Object.entries(parseEnv(readFileSync(fullPath, 'utf8'))).map(([name, value]) => ({
        file: relativeFile,
        name,
        value: value ?? '',
      }));
    });
  });
}

/** Variables that would go in the app, from the files and the environment. @param {string} root */
export function checkEnvironment(root, environment = process.env) {
  const variables = [
    ...localVariables(root),
    ...Object.entries(environment).map(([name, value]) => ({
      file: 'environment',
      name,
      value: value ?? '',
    })),
  ];
  return variables.flatMap(({ file, name, value }) => {
    const reason = unsafePublicVariable(name, value);
    return reason ? [`${file}: ${name} can't go in the app: ${reason}`] : [];
  });
}

/** @param {string} folder @returns {string[]} */
function filesUnder(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/** The built app: no secret, and no local variable that isn't EXPO_PUBLIC_. @param {string} root */
export function checkDist(root) {
  const monorepoOutput = path.join(root, 'apps/app/dist');
  const folder = existsSync(monorepoOutput) ? monorepoOutput : path.join(root, 'dist');
  const privateValues = localVariables(root).filter(
    ({ name, value }) => !name.startsWith('EXPO_PUBLIC_') && value.length >= 8,
  );
  return filesUnder(folder).flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    const name = path.relative(root, file);
    return [
      ...findSecrets(text, { allowPublic: true }).map(({ kind }) => `${name}: ${kind}`),
      ...privateValues
        .filter(({ value }) => text.includes(value))
        .map((variable) => `${name}: the value of ${variable.name}`),
    ];
  });
}

const CHECKS = {
  '--staged': checkStaged,
  '--history': checkHistory,
  '--env': checkEnvironment,
  '--dist': checkDist,
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , option] = process.argv;
  if (option !== undefined && !(option in CHECKS)) {
    console.error(`Unknown option ${option}.`);
    process.exit(2);
  }
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const check = option ? CHECKS[/** @type {keyof typeof CHECKS} */ (option)] : checkFiles;
  const problems = check(root);
  if (problems.length > 0) {
    console.error('Stopped: something that must not leave this computer was found.\n');
    for (const problem of problems) console.error(`  ${problem}`);
    console.error(
      '\nTake it out of the file. If it was ever committed or published, replace the key.',
    );
    process.exit(1);
  }
  console.log(`No keys or passwords found (${option?.slice(2) ?? 'files'}).`);
}
