// Runs the Expo CLI for apps/app while preserving fallback loading of workspace-root
// `.env*` files. Precedence: explicit process environment > apps/app/.env* > root .env*.
// Respects EXPO_NO_DOTENV via @expo/env's `isEnabled()`.
import { isEnabled, parseProjectEnv } from '@expo/env';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Determines the Expo dotenv mode for a given CLI invocation.
 * `expo export` uses production unless `--dev` is passed; other commands use development.
 * @param {string[]} argumentsList
 * @returns {'development' | 'production'}
 */
export function modeForExpoArguments(argumentsList) {
  const command = argumentsList.find((argument) => !argument.startsWith('-'));
  if (command === 'export' && !argumentsList.includes('--dev')) return 'production';
  return 'development';
}

/**
 * Evaluates @expo/env's `isEnabled()` against a given environment map.
 * @param {NodeJS.ProcessEnv} baseEnvironment
 * @returns {boolean}
 */
export function isDotenvEnabled(baseEnvironment = process.env) {
  if (baseEnvironment === process.env) return isEnabled();
  const previousValue = process.env.EXPO_NO_DOTENV;
  if (baseEnvironment.EXPO_NO_DOTENV === undefined) delete process.env.EXPO_NO_DOTENV;
  else process.env.EXPO_NO_DOTENV = baseEnvironment.EXPO_NO_DOTENV;
  try {
    return isEnabled();
  } finally {
    if (previousValue === undefined) delete process.env.EXPO_NO_DOTENV;
    else process.env.EXPO_NO_DOTENV = previousValue;
  }
}

/**
 * Resolves the environment passed to the Expo CLI process.
 * Only workspace-root dotenv keys absent from both `baseEnvironment` and `apps/app/.env*`
 * are added, leaving `apps/app/.env*` for Expo's own loader (and HMR) to manage.
 * @param {{
 *   workspaceRoot: string;
 *   applicationRoot: string;
 *   argumentsList: string[];
 *   baseEnvironment?: NodeJS.ProcessEnv;
 * }} options
 * @returns {NodeJS.ProcessEnv}
 */
export function resolveExpoEnvironment({
  workspaceRoot,
  applicationRoot,
  argumentsList,
  baseEnvironment = process.env,
}) {
  const mergedEnvironment = { ...baseEnvironment };
  if (!isDotenvEnabled(baseEnvironment)) return mergedEnvironment;

  const mode = modeForExpoArguments(argumentsList);
  const applicationValues = parseProjectEnv(applicationRoot, { mode }).env;
  const workspaceValues = parseProjectEnv(workspaceRoot, { mode }).env;

  for (const [key, value] of Object.entries(workspaceValues)) {
    if (mergedEnvironment[key] === undefined && applicationValues[key] === undefined) {
      mergedEnvironment[key] = value;
    }
  }
  return mergedEnvironment;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const applicationRoot = path.join(workspaceRoot, 'apps/app');
  const argumentsList = process.argv.slice(2);
  const environment = resolveExpoEnvironment({
    workspaceRoot,
    applicationRoot,
    argumentsList,
    baseEnvironment: process.env,
  });

  const binaryName = process.platform === 'win32' ? 'expo.cmd' : 'expo';
  const candidates = [
    path.join(applicationRoot, 'node_modules/.bin', binaryName),
    path.join(workspaceRoot, 'node_modules/.bin', binaryName),
  ];
  const expoBinary = candidates.find((candidate) => existsSync(candidate)) ?? binaryName;

  const result = spawnSync(expoBinary, argumentsList, {
    cwd: applicationRoot,
    env: environment,
    stdio: 'inherit',
  });
  process.exit(result.status ?? 1);
}
