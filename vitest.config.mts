import { defineConfig } from 'vitest/config';

import { declaredInputs } from './scripts/test-inputs.mjs';

const cube = declaredInputs('//#test:cube');
const supabase = declaredInputs('//#test:supabase');
const scripts = declaredInputs('//#test:scripts');

/** How the app's own modules are read, also from outside its folder. */
const application = {
  resolve: { alias: { '@': new URL('./apps/app/src', import.meta.url).pathname } },
  define: { __DEV__: 'false' },
};

/** The app's slow tests (solving thousands of cubes), apart from the rest: see its own config. */
const cubeTests = ['cube', 'scramble', 'smartCube'].map(
  (folder) => `apps/app/src/core/${folder}/**/*.test.ts`,
);
/** Scripts' tests that run git on a repository: what git reads can't be listed, so never cached. */
const repositoryTests = ['scripts/check-secrets.test.mjs', 'scripts/make-source.test.mjs'];
/** Open the web app in Chrome, exported once for all of them (`web-export.setup.mjs`). */
const webTests = [
  'scripts/web-dock.test.mjs',
  'scripts/web-start.test.mjs',
  'scripts/web-timer.test.mjs',
];

// One project per Turborepo task (`test:<name>` in turbo.json), so that a
// change reruns only the tests it can affect. The app's own are in apps/app.
export default defineConfig({
  test: {
    projects: [
      'apps/app/vitest.config.mts',
      {
        ...cube,
        ...application,
        test: { ...cube.test, name: 'cube', include: cubeTests, testTimeout: 20_000 },
      },
      {
        ...supabase,
        ...application,
        test: {
          ...supabase.test,
          name: 'supabase',
          include: ['supabase/**/*.test.ts'],
          testTimeout: 20_000,
        },
      },
      {
        ...scripts,
        test: {
          ...scripts.test,
          name: 'scripts',
          include: ['scripts/**/*.test.mjs'],
          exclude: [...repositoryTests, ...webTests],
          testTimeout: 20_000,
        },
      },
      { test: { name: 'repository', include: repositoryTests, testTimeout: 20_000 } },
      {
        test: {
          name: 'web',
          include: webTests,
          globalSetup: ['scripts/web-export.setup.mjs'],
          testTimeout: 20_000,
        },
      },
    ],
  },
});
