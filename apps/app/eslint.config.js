const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierRecommended = require('eslint-plugin-prettier/recommended');

module.exports = defineConfig([
  globalIgnores(['dist/*', 'src/db/migrations/*', 'public/sw.js', 'public/workbox-*.js']),
  expoConfig,
  prettierRecommended,
  {
    // One condition inside another reads as a puzzle: a switch, early returns
    // or a named function say the same in order.
    rules: { 'no-nested-ternary': 'error' },
  },
]);
