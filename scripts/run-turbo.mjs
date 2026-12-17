// Runs Turborepo, telling its cache what no file in the repository says (see
// toolchain.mjs). Every root script goes through here: a `turbo` run directly
// wouldn't notice another Node or Chrome.
import { spawnSync } from 'node:child_process';

import { chromeVersion, toolchain } from './toolchain.mjs';

const parameters = process.argv.slice(2);
const environment = { ...process.env, GIRO_TOOLCHAIN: toolchain() };
if (parameters.includes('test:web')) environment.GIRO_CHROME = chromeVersion();

const { error, status } = spawnSync('node_modules/.bin/turbo', parameters, {
  env: environment,
  stdio: 'inherit',
});
if (error) console.error(error.message);
process.exit(status ?? 1);
