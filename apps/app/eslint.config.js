const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierRecommended = require('eslint-plugin-prettier/recommended');

module.exports = defineConfig([
  globalIgnores(['dist/*', 'src/db/migrations/*', 'public/sw.js', 'public/workbox-*.js']),
  expoConfig,
  prettierRecommended,
]);
