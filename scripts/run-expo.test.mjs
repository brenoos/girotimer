import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isDotenvEnabled, modeForExpoArguments, resolveExpoEnvironment } from './run-expo.mjs';

const repositoryRoot = path.resolve(import.meta.dirname, '..');

describe('run-expo environment loading', () => {
  /** @type {string} */
  let workspaceRoot;
  /** @type {string} */
  let applicationRoot;

  const writeFile = (/** @type {string} */ relativePath, /** @type {string} */ content) => {
    const fullPath = path.join(workspaceRoot, relativePath);
    mkdirSync(path.dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content);
  };

  beforeEach(() => {
    workspaceRoot = mkdtempSync(path.join(tmpdir(), 'giro-run-expo-'));
    applicationRoot = path.join(workspaceRoot, 'apps/app');
    mkdirSync(applicationRoot, { recursive: true });
  });

  afterEach(() => {
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it('chooses production mode for export unless --dev is passed', () => {
    expect(modeForExpoArguments(['export', '-p', 'web'])).toBe('production');
    expect(modeForExpoArguments(['export', '-p', 'web', '--dev'])).toBe('development');
    expect(modeForExpoArguments(['start'])).toBe('development');
    expect(modeForExpoArguments(['start', '--web'])).toBe('development');
    expect(modeForExpoArguments(['run:ios'])).toBe('development');
    expect(modeForExpoArguments(['run:android'])).toBe('development');
  });

  it('falls back to workspace-root environment files', () => {
    writeFile('.env.local', 'EXPO_PUBLIC_EXAMPLE_URL=https://root-local.example.invalid\n');
    writeFile(
      '.env.development.local',
      'EXPO_PUBLIC_DEV_ONLY=from-root-development\nEXPO_PUBLIC_EXAMPLE_URL=https://root-dev.example.invalid\n',
    );

    const developmentEnvironment = resolveExpoEnvironment({
      workspaceRoot,
      applicationRoot,
      argumentsList: ['start', '--web'],
      baseEnvironment: {},
    });
    expect(developmentEnvironment.EXPO_PUBLIC_EXAMPLE_URL).toBe('https://root-dev.example.invalid');
    expect(developmentEnvironment.EXPO_PUBLIC_DEV_ONLY).toBe('from-root-development');

    const productionEnvironment = resolveExpoEnvironment({
      workspaceRoot,
      applicationRoot,
      argumentsList: ['export', '-p', 'web'],
      baseEnvironment: {},
    });
    expect(productionEnvironment.EXPO_PUBLIC_EXAMPLE_URL).toBe(
      'https://root-local.example.invalid',
    );
    expect(productionEnvironment.EXPO_PUBLIC_DEV_ONLY).toBeUndefined();
  });

  it('gives apps/app environment files precedence over workspace-root files', () => {
    writeFile(
      '.env.local',
      [
        'EXPO_PUBLIC_EXAMPLE_URL=https://root.example.invalid',
        'EXPO_PUBLIC_ROOT_ONLY=from-root',
      ].join('\n'),
    );
    writeFile('apps/app/.env.local', 'EXPO_PUBLIC_EXAMPLE_URL=https://app.example.invalid\n');

    const resolved = resolveExpoEnvironment({
      workspaceRoot,
      applicationRoot,
      argumentsList: ['export', '-p', 'web'],
      baseEnvironment: {},
    });

    // Keys defined in apps/app/.env* stay unset so Expo loads them natively (preserving HMR).
    expect(resolved.EXPO_PUBLIC_EXAMPLE_URL).toBeUndefined();
    expect(resolved.EXPO_PUBLIC_ROOT_ONLY).toBe('from-root');
  });

  it('gives explicit process environment precedence over workspace-root files', () => {
    writeFile('.env.local', 'EXPO_PUBLIC_EXAMPLE_URL=https://root.example.invalid\n');

    const resolved = resolveExpoEnvironment({
      workspaceRoot,
      applicationRoot,
      argumentsList: ['export', '-p', 'web'],
      baseEnvironment: {
        EXPO_PUBLIC_EXAMPLE_URL: 'https://explicit.example.invalid',
      },
    });

    expect(resolved.EXPO_PUBLIC_EXAMPLE_URL).toBe('https://explicit.example.invalid');
  });

  it('blocks all dotenv loading when EXPO_NO_DOTENV is enabled', () => {
    writeFile('.env.local', 'EXPO_PUBLIC_EXAMPLE_URL=https://root.example.invalid\n');
    writeFile('apps/app/.env.local', 'EXPO_PUBLIC_APP_ONLY=from-app\n');

    expect(isDotenvEnabled({ EXPO_NO_DOTENV: '1' })).toBe(false);
    expect(isDotenvEnabled({ EXPO_NO_DOTENV: 'true' })).toBe(false);
    expect(isDotenvEnabled({ EXPO_NO_DOTENV: '0' })).toBe(true);
    expect(isDotenvEnabled({})).toBe(true);

    const resolved = resolveExpoEnvironment({
      workspaceRoot,
      applicationRoot,
      argumentsList: ['export', '-p', 'web'],
      baseEnvironment: { EXPO_NO_DOTENV: '1' },
    });

    expect(resolved.EXPO_NO_DOTENV).toBe('1');
    expect(resolved.EXPO_PUBLIC_EXAMPLE_URL).toBeUndefined();
    expect(resolved.EXPO_PUBLIC_APP_ONLY).toBeUndefined();
  });

  it('configures turbo.json to pass EXPO_NO_DOTENV through to build:web', () => {
    const turboConfiguration = JSON.parse(
      readFileSync(path.join(repositoryRoot, 'turbo.json'), 'utf8'),
    );
    expect(turboConfiguration.globalPassThroughEnv).toContain('EXPO_NO_DOTENV');
    expect(turboConfiguration.tasks['build:web'].env).toContain('EXPO_NO_DOTENV');
    expect(turboConfiguration.tasks['build:web'].env).toContain('EXPO_PUBLIC_*');
  });
});
