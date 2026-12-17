import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { isDeclared } from './test-inputs.mjs';

const root = path.join(import.meta.dirname, '..');
const inRepository = (/** @type {string} */ file) => path.join(root, file);

describe('declared inputs', () => {
  const tasks = {
    'giro#test': {
      inputs: ['$TURBO_DEFAULT$', '!src/**/*.tsx', '$TURBO_ROOT$/LICENSE'],
    },
    '//#test:scripts': { inputs: ['scripts/**', '!scripts/web-dock.test.mjs'] },
  };

  it.each([
    ['giro#test', 'apps/app/src/core/language.ts', true],
    ['giro#test', 'apps/app/src/ui/views/TimerView.tsx', false],
    ['giro#test', 'LICENSE', true],
    ['giro#test', 'README.md', false],
    ['giro#test', 'node_modules/vitest/package.json', true],
    ['giro#test', '../elsewhere.txt', true],
    ['//#test:scripts', 'scripts/backup/verdict.mjs', true],
    ['//#test:scripts', 'scripts/web-dock.test.mjs', false],
    ['//#test:scripts', 'apps/app/app.json', false],
  ])('%s, %s: %s', (task, file, expected) => {
    expect(isDeclared(task, inRepository(file), tasks)).toBe(expected);
  });
});

// These run in a cached task themselves, so what isn't declared fails here too.
describe('in a cached task', () => {
  it('fails the read of a file that is not declared', () => {
    expect(() => readFileSync(inRepository('README.md'), 'utf8')).toThrow('README.md is not in');
    expect(() => readdirSync(inRepository('docs'))).toThrow('docs/any-file is not in');
    expect(readFileSync(import.meta.filename, 'utf8')).toContain('declared inputs');
  });

  it('fails the import of a module that is not declared', async () => {
    await expect(import('../apps/app/src/core/language.ts')).rejects.toThrow('is not in');
  });

  it('fails a test that runs a program', () => {
    expect(() => execFileSync('git', ['status'])).toThrow('repository');
  });
});
