// Keeps the cached test tasks honest. Turborepo reuses a pass while the files
// in the task's `inputs` (turbo.json) are the same, so a test that reads any
// other file could pass from the cache after that file broke it. In those
// tasks such an import or read fails the test, saying what to declare.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @type {Record<string, { inputs: string[] }>} */
const declaredTasks = JSON.parse(
  readFileSync(path.join(repositoryRoot, 'turbo.json'), 'utf8'),
).tasks;

/** The folder of each task's package, from which its inputs are written. */
const PACKAGE_FOLDERS = { '//': '', giro: 'apps/app/' };

/**
 * Whether a change in the file reruns the task. Files outside the repository
 * and in node_modules always count: the lockfile is an input of every task.
 * @param {string} task @param {string} file
 */
export function isDeclared(task, file, tasks = declaredTasks) {
  const relative = path.relative(repositoryRoot, file).split(path.sep).join('/');
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return true;
  if (relative.split('/').includes('node_modules')) return true;

  const folder = PACKAGE_FOLDERS[task.split('#')[0]];
  const matches = (/** @type {string} */ glob) =>
    path.matchesGlob(
      relative,
      glob.startsWith('$TURBO_ROOT$/')
        ? glob.replace('$TURBO_ROOT$/', '')
        : folder + glob.replace('$TURBO_DEFAULT$', '**'),
    );
  const { inputs } = tasks[task];
  return (
    inputs.some((glob) => !glob.startsWith('!') && matches(glob)) &&
    !inputs.some((glob) => glob.startsWith('!') && matches(glob.slice(1)))
  );
}

/** @param {string} task @param {string} file */
export const undeclaredMessage = (task, file) =>
  `${path.relative(repositoryRoot, file)} is not in the inputs of "${task}" in turbo.json: ` +
  'add it there, or a cached pass would outlive a change in it.';

/** What a Vitest project needs so that its task only reads what it declares. @param {string} task */
export function declaredInputs(task) {
  return {
    plugins: [
      {
        name: 'giro-declared-inputs',
        enforce: /** @type {const} */ ('pre'),
        load(/** @type {string} */ id) {
          const file = id.split('?')[0];
          if (path.isAbsolute(file) && !isDeclared(task, file)) {
            throw new Error(undeclaredMessage(task, file));
          }
        },
      },
    ],
    test: {
      provide: { task },
      setupFiles: [path.join(repositoryRoot, 'scripts/test-inputs.setup.mjs')],
    },
  };
}
