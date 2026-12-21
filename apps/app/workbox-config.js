// Generates dist/sw.js after `expo export -p web` so the web app works offline.
//
// A new version waits (no skipWaiting): the open page keeps its own version,
// whose code split into files (`/_expo/static/js/web/*-hash.js`) is only in the
// old cache. The page asks the new one to take over at a safe moment
// (src/ui/appUpdate.web.ts) and reloads.
//
// Every file has a revision, the hashed ones too (no dontCacheBustURLsMatching):
// then it comes straight from the site, never from the browser's copy, which
// may be a page kept in its place (17/12/2026). A version reuses the copy kept
// under the same key, so the copies kept before (keys without a revision) were
// dropped once, by the first version with revisions.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{html,js,css,json,png,ttf,wasm,ico}'],
  // Not the app: the hosts' own files (also the 404 pages), the pages of the
  // privacy policy and of the terms of use and their copy of the fonts (the
  // app's own come once, from assets/), the source code's zip, the third-party
  // notices and the export's metadata.
  globIgnores: [
    'serve.json',
    '_headers',
    '_expo/404.html',
    'assets/404.html',
    'privacy-policy*.html',
    'terms-of-service*.html',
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
  // The Workbox runtime inside sw.js: a file of its own at the root, where no
  // 404.html can be, would get the page in its place while a deploy spreads.
  inlineWorkboxRuntime: true,
  navigateFallback: '/index.html',
  // Not the app: a file of the app that is missing (another version's: a 404,
  // see below), the privacy policy and the terms of use (the addresses the
  // stores link to), the third-party notices and the source code's zip (never
  // precached either).
  navigateFallbackDenylist: [
    /^\/_expo\//,
    /^\/assets\//,
    /^\/privacy-policy/,
    /^\/terms-of-service/,
    /\.txt$/,
    /\.zip$/,
  ],
  clientsClaim: true,
  skipWaiting: false,
  runtimeCaching: [
    {
      // A file of the app that this version doesn't have: one of another
      // version. Hosts that serve the page for any address (the SPA fallback;
      // Pages too, where a folder has no 404.html) answer with HTML, which a
      // script can't tell from code; a real 404 makes it fail as a missing
      // file. The precache can't do the same (generateSW takes no plugins for
      // it): a version is installed whole from what the host answers.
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
