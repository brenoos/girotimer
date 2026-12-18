// Exports the web app once for every test that opens it in Chrome (the `web`
// project in vitest.config.mts, read with inject('webExport')), and removes it
// when they are done. With the service worker build:web adds
// (apps/app/workbox-config.js), which the app registers only on *.localhost.
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

import { APPLICATION_DIRECTORY, exportWebApplication } from './web-browser.mjs';

// workbox-build as build:web runs it: the one workbox-cli (apps/app) brings.
const fromApplication = createRequire(path.join(APPLICATION_DIRECTORY, 'package.json'));
const { generateSW } = createRequire(fromApplication.resolve('workbox-cli/package.json'))(
  'workbox-build',
);

/** @param {import('vitest/node').TestProject} project */
export default async function setup(project) {
  const directory = exportWebApplication();
  await generateSW({
    ...fromApplication('./workbox-config.js'),
    globDirectory: directory,
    swDest: path.join(directory, 'sw.js'),
  });
  project.provide('webExport', directory);
  return () => rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
