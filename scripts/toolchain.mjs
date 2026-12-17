// What a check's result depends on and no file in the repository says. It goes
// into Turborepo's hashes (`globalEnv` and `env` in turbo.json), so a pass made
// with another Node, time zone or Chrome is never reused.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/** Node, the system and how it writes dates. */
export function toolchain() {
  const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return [process.version, process.platform, process.arch, locale, timeZone].join(' ');
}

/** The same places, in the same order, as `findChromeBinary` in web-dock.test.mjs. */
const chromeBinaries = (/** @type {NodeJS.ProcessEnv} */ environment) => [
  ...[
    environment.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter((binary) => binary && existsSync(binary)),
  'google-chrome',
  'google-chrome-stable',
  'chromium',
  'chromium-browser',
];

/** The version of the Chrome that test:web opens. Without one to ask, no pass is reused. */
export function chromeVersion(environment = process.env) {
  for (const binary of chromeBinaries(environment)) {
    try {
      return execFileSync(/** @type {string} */ (binary), ['--version'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      // Not this one.
    }
  }
  return `unknown ${Date.now()}`;
}
