const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierRecommended = require('eslint-plugin-prettier/recommended');

module.exports = defineConfig([
  globalIgnores([
    '**/dist/**',
    '**/.expo/**',
    '**/.turbo/**',
    'apps/app/src/db/migrations/**',
    'apps/app/public/sw.js',
    'apps/app/public/workbox-*.js',
    'vendor/**',
  ]),
  expoConfig,
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
      },
    },
  },
  prettierRecommended,
  {
    // One condition inside another reads as a puzzle: a switch, early returns
    // or a named function say the same in order.
    rules: { 'no-nested-ternary': 'error' },
  },
]);
