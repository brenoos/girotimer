// The web app's headers are written twice: public/_headers for Cloudflare
// Pages and public/serve.json to serve an export locally. They must say the
// same, apart from what only plain http on this computer needs.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../apps/app/public');

/** Path → header name → value, from a _headers file. @param {string} text */
function readHeadersFile(text) {
  /** @type {Record<string, Record<string, string>>} */
  const rules = {};
  /** @type {Record<string, string> | undefined} */
  let current;
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = rules[line.trim()] = {};
      continue;
    }
    const separator = line.indexOf(':');
    if (!current || separator < 0) throw new Error(`Unexpected line in _headers: ${line}`);
    current[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
  return rules;
}

/** @param {string} policy */
const directives = (policy) =>
  Object.fromEntries(
    policy.split(';').map((directive) => {
      const [name = '', ...values] = directive.trim().split(/\s+/);
      return [name, values.join(' ')];
    }),
  );

const pages = readHeadersFile(readFileSync(path.join(PUBLIC, '_headers'), 'utf8'));
/** @type {{ headers: { source: string, headers: { key: string, value: string }[] }[] }} */
const serve = JSON.parse(readFileSync(path.join(PUBLIC, 'serve.json'), 'utf8'));
/** @param {string} source */
const served = (source) =>
  Object.fromEntries(
    (serve.headers.find((rule) => rule.source === source)?.headers ?? []).map(({ key, value }) => [
      key,
      value,
    ]),
  );

describe('the web headers', () => {
  const everywhere = pages['/*'] ?? {};
  const local = served('**');

  it('are the same on Pages and when served locally', () => {
    const { 'Content-Security-Policy': pagesPolicy, ...pagesRest } = everywhere;
    const { 'Content-Security-Policy': localPolicy, ...localRest } = local;
    expect(localRest).toEqual(pagesRest);

    const pagesDirectives = directives(pagesPolicy ?? '');
    const localDirectives = directives(localPolicy ?? '');
    // Locally: the account server over http, and no upgrade to an https that isn't there.
    expect(localDirectives['connect-src']).toBe(
      `${pagesDirectives['connect-src']} http://localhost:54321 http://127.0.0.1:54321`,
    );
    const {
      'connect-src': _pagesConnect,
      'upgrade-insecure-requests': upgrade,
      ...pagesOther
    } = pagesDirectives;
    const { 'connect-src': _localConnect, ...localOther } = localDirectives;
    expect(upgrade).toBe('');
    expect(localOther).toEqual(pagesOther);
  });

  it('keep the isolation SQLite needs, https, and no frames', () => {
    expect(everywhere).toMatchObject({
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      // A page sent in place of code then fails to load as a script, which
      // public/missing-code.js hears, instead of running as broken code.
      'X-Content-Type-Options': 'nosniff',
    });
    const policy = directives(everywhere['Content-Security-Policy'] ?? '');
    expect(policy['frame-src']).toBe("'none'");
    expect(policy['frame-ancestors']).toBe("'none'");
  });

  it('check the page on every visit and keep hashed files for a year', () => {
    for (const file of [
      '/',
      '/index.html',
      '/sw.js',
      '/theme.js',
      '/missing-code.js',
      '/manifest.json',
    ]) {
      expect(pages[file]).toEqual({ 'Cache-Control': 'no-cache' });
    }
    for (const folder of ['/_expo/static/*', '/assets/*']) {
      expect(pages[folder]).toEqual({ 'Cache-Control': 'public, max-age=31536000, immutable' });
    }
    // Rules add up on Pages: a second Cache-Control would be joined to the first.
    expect(everywhere['Cache-Control']).toBeUndefined();
    expect(served('/{index.html,sw.js,theme.js,missing-code.js,manifest.json}')).toEqual({
      'Cache-Control': 'no-cache',
    });
    expect(served('/{_expo/static,assets}/**')).toEqual({
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
  });

  // Pages answers a missing file with the page and a 200 unless a 404.html is
  // in its folder or one above: kept for a year, the page would be the file
  // (the blank screen of 17/12/2026). Its 404 goes out with no-store.
  it('answer a missing hashed file with a 404, never with the page', () => {
    const kept = Object.entries(pages)
      .filter(([, headers]) => headers['Cache-Control']?.includes('immutable'))
      .map(([rule]) => rule);
    expect(kept.length).toBeGreaterThan(0);
    for (const rule of kept) {
      expect(rule).toMatch(/^\/[^*]+\/\*$/);
      const folders = rule.slice(1, -2).split('/');
      const pagesAbove = folders.map((folder, index) =>
        path.join(PUBLIC, ...folders.slice(0, index), folder, '404.html'),
      );
      expect(
        pagesAbove.some((file) => existsSync(file)),
        rule,
      ).toBe(true);
    }
    // At the root it would answer every route of the app with a 404.
    expect(existsSync(path.join(PUBLIC, '404.html'))).toBe(false);
    // Locally the same folders give a 404 (only the others get the page).
    expect(serve.rewrites).toEqual([
      { source: '/!(_expo|assets){,/**}', destination: '/index.html' },
    ]);
  });

  it('keep the 404 pages out of the precache, and the page reloading when its code fails', () => {
    /** @type {{ globIgnores: string[], dontCacheBustURLsMatching?: RegExp, inlineWorkboxRuntime?: boolean }} */
    const workbox = createRequire(import.meta.url)('../apps/app/workbox-config.js');
    for (const folder of ['_expo', 'assets']) {
      expect(existsSync(path.join(PUBLIC, folder, '404.html'))).toBe(true);
      expect(workbox.globIgnores).toContain(`${folder}/404.html`);
    }
    // Every file is installed from the site, never from the browser's copy
    // (which may be a page kept in its place), and no file of Workbox's own
    // sits at the root, where no 404 page can be.
    expect(workbox.dontCacheBustURLsMatching).toBeUndefined();
    expect(workbox.inlineWorkboxRuntime).toBe(true);
    // Before the app's code, and not deferred: it listens for that code failing.
    const page = readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
    expect(page).toContain('<script src="/missing-code.js"></script>');
    expect(page.indexOf('/missing-code.js')).toBeLessThan(page.indexOf('</head>'));
  });
});
