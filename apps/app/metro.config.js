const { createHash } = require('node:crypto');
const { readdirSync, readFileSync } = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { load } = require('@expo/env');
const { getDefaultConfig } = require('expo/metro-config');
const { withUnistylesConfig } = require('react-native-unistyles/metro');

const workspaceRoot = path.resolve(__dirname, '../..');
// Fallback to workspace-root `.env*` files for direct `expo` invocations inside `apps/app`;
// `@expo/env` keeps already-loaded `apps/app/.env*` and explicit process values, and skips when EXPO_NO_DOTENV is set.
load(workspaceRoot, { silent: true });
const configuration = getDefaultConfig(__dirname);

// Watch the monorepo root so shared packages and root files (such as LICENSE) resolve.
configuration.watchFolders = Array.from(
  new Set([...(configuration.watchFolders ?? []), workspaceRoot]),
);

// csTimer's source (vendor/cstimer-0.1.5) goes with Giro's source, never in the
// app, which takes the compiled package from npm.
const vendorFolder = `${path.join(workspaceRoot, 'vendor')}${path.sep}`;
configuration.resolver.blockList = [
  ...[configuration.resolver.blockList ?? []].flat(),
  new RegExp(`^${vendorFolder.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}`),
];

// Drizzle migrations (inlined by babel-plugin-inline-import).
configuration.resolver.sourceExts.push('sql');

// Metro's cache goes by the contents of the file that imports a text, not of
// the text Babel puts in it: without this, a change in a migration, the license
// or the third-party notices would leave the old one in the bundle. A text
// inlined from another folder (extensions in babel.config.js) goes here too.
const inlinedTexts = [
  path.join(workspaceRoot, 'LICENSE'),
  ...['public', 'src'].flatMap((folder) =>
    readdirSync(path.join(__dirname, folder), { recursive: true })
      .filter((file) => /\.(sql|txt)$/.test(file))
      .map((file) => path.join(__dirname, folder, file)),
  ),
].sort();
const inlinedTextsHash = createHash('sha256');
for (const file of inlinedTexts) {
  inlinedTextsHash.update(createHash('sha256').update(readFileSync(file)).digest());
}
configuration.cacheVersion = `${configuration.cacheVersion}-${inlinedTextsHash.digest('hex')}`;

// expo-sqlite on web runs on a wasm build; Drizzle's driver uses its sync API,
// which needs SharedArrayBuffer and therefore cross-origin isolation. Safari
// only gives it with require-corp (it doesn't know credentialless).
configuration.resolver.assetExts.push('wasm');

const isolationHeaders = {
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

// The Expo dev server serves index.html before requests reach Metro's
// `enhanceMiddleware`, so headers set there never reach the page. Add them to
// every response of this dev-server process instead. Production hosts set
// the same headers (public/_headers, public/serve.json).
const writeHead = http.ServerResponse.prototype.writeHead;
http.ServerResponse.prototype.writeHead = function (...parameters) {
  for (const [name, value] of Object.entries(isolationHeaders)) {
    if (!this.headersSent && !this.hasHeader(name)) this.setHeader(name, value);
  }
  return writeHead.apply(this, parameters);
};

module.exports = withUnistylesConfig(configuration);
