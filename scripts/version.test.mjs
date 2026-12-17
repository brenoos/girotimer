import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const json = (/** @type {string} */ file) =>
  JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

// release-please (.github/workflows/release-please.yml) writes the version to
// these three files at once. app.json's is the one the apps, the stores, the
// source zip and its tag show; the others must never drift from it.
const manifest = json('.release-please-manifest.json')['.'];
const configuration = json('release-please-config.json').packages['.'];

it('has one version everywhere', () => {
  expect(json('apps/app/app.json').expo.version).toBe(manifest);
  expect(json('apps/app/package.json').version).toBe(manifest);
  expect(json('package.json').version).toBe(manifest);
});

it('is a plain semver version, as the stores take it', () => {
  expect(manifest).toMatch(/^\d+\.\d+\.\d+$/);
});

it('has release-please write every file that holds it', () => {
  expect(configuration['extra-files']).toEqual([
    { type: 'json', path: 'apps/app/package.json', jsonpath: '$.version' },
    { type: 'json', path: 'apps/app/app.json', jsonpath: '$.expo.version' },
  ]);
});
