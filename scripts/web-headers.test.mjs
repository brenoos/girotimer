// The web app's headers are written twice: public/_headers for Cloudflare
// Pages and public/serve.json to serve an export locally. They must say the
// same, apart from what only plain http on this computer needs.
import { readFileSync } from 'node:fs';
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
    });
    const policy = directives(everywhere['Content-Security-Policy'] ?? '');
    expect(policy['frame-src']).toBe("'none'");
    expect(policy['frame-ancestors']).toBe("'none'");
  });

  it('check the page on every visit and keep hashed files for a year', () => {
    for (const file of ['/', '/index.html', '/sw.js', '/theme.js', '/manifest.json']) {
      expect(pages[file]).toEqual({ 'Cache-Control': 'no-cache' });
    }
    for (const folder of ['/_expo/static/*', '/assets/*']) {
      expect(pages[folder]).toEqual({ 'Cache-Control': 'public, max-age=31536000, immutable' });
    }
    // Rules add up on Pages: a second Cache-Control would be joined to the first.
    expect(everywhere['Cache-Control']).toBeUndefined();
    expect(served('/{index.html,sw.js,theme.js,manifest.json}')).toEqual({
      'Cache-Control': 'no-cache',
    });
    expect(served('/{_expo/static,assets}/**')).toEqual({
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
  });
});
