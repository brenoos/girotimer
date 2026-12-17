import { defineConfig } from 'vitest/config';

import { declaredInputs } from '../../scripts/test-inputs.mjs';

const { plugins, test } = declaredInputs('giro#test');

// Vitest covers pure TypeScript only: tests must not import React Native.
export default defineConfig({
  root: import.meta.dirname,
  plugins,
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  define: { __DEV__: 'false' },
  test: {
    ...test,
    name: 'app',
    include: ['src/**/*.test.ts'],
    // Most of the time, in a task of their own (`test:cube`, in the root's config).
    exclude: ['src/core/{cube,scramble,smartCube}/**'],
    environment: 'node',
    // Some tests run thousands of solves, and the machine may be busy.
    testTimeout: 20_000,
  },
});
