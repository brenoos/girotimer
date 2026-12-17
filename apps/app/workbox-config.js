// Generates dist/sw.js after `expo export -p web` so the web app works offline.
//
// A new version waits (no skipWaiting): the open page keeps its own version,
// whose code split into files (`/_expo/static/js/web/*-hash.js`) is only in the
// old cache. The page asks the new one to take over at a safe moment
// (src/ui/appUpdate.web.ts) and reloads.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{html,js,css,json,png,ttf,wasm,ico}'],
  // Not the app: the hosts' own files, the privacy policy's pages and their
  // copy of the fonts (the app's own come once, from assets/), the source
  // code's zip, the third-party notices and the export's metadata.
  globIgnores: [
    'serve.json',
    '_headers',
    'privacy-policy*.html',
    'metadata.json',
    'fonts/**',
    '**/*.map',
    'third-party.txt',
    '*.zip',
  ],
  swDest: 'dist/sw.js',
  // The service worker's own map would be published beside it.
  sourcemap: false,
  // Precaches left by an older Workbox, in a format this one no longer reads,
  // are deleted when a version takes over (at the safe moment, as always).
  cleanupOutdatedCaches: true,
  maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
  // Hashed names: the hash is the revision.
  dontCacheBustURLsMatching: /^_expo\/static\/|^assets\//,
  navigateFallback: '/index.html',
  // Not the app: a file of the app that is missing (another version's: a 404,
  // see below), the privacy policy (the address the stores link to), the
  // third-party notices and the source code's zip (never precached either).
  navigateFallbackDenylist: [
    /^\/_expo\//,
    /^\/assets\//,
    /^\/privacy-policy/,
    /\.txt$/,
    /\.zip$/,
  ],
  clientsClaim: true,
  skipWaiting: false,
  runtimeCaching: [
    {
      // A file of the app that this version doesn't have: one of another
      // version. Hosts that serve the page for any address (the SPA fallback)
      // answer with HTML, which a script can't tell from code; a real 404
      // makes it fail as a missing file.
      urlPattern: ({ url, sameOrigin }) =>
        sameOrigin && (url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/')),
      handler: async ({ request }) => {
        const missing = () =>
          new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
        try {
          const response = await fetch(request);
          const type = response.headers.get('Content-Type') || '';
          return response.ok && type.includes('text/html') ? missing() : response;
        } catch {
          return missing();
        }
      },
    },
  ],
};
