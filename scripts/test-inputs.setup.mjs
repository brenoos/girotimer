// Runs before each test file of a cached task: see test-inputs.mjs.
import childProcess from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { inject } from 'vitest';

import { isDeclared, undeclaredMessage } from './test-inputs.mjs';

const task = inject('task');

/** @param {Record<string, any>} owner @param {string[]} names @param {string} [inside] */
function guardReads(owner, names, inside = '') {
  for (const name of names) {
    const original = owner[name];
    owner[name] = function (/** @type {any[]} */ ...parameters) {
      const [target] = parameters;
      if (typeof target === 'string' || target instanceof URL) {
        const file = path.resolve(target instanceof URL ? fileURLToPath(target) : target, inside);
        if (!isDeclared(task, file)) throw new Error(undeclaredMessage(task, file));
      }
      return original.apply(this, parameters);
    };
  }
}

const reads = ['readFile', 'open'];
const listings = ['readdir', 'opendir'];
const synchronous = (/** @type {string} */ name) => `${name}Sync`;

guardReads(fs, [...reads, ...reads.map(synchronous), 'createReadStream']);
guardReads(fs.promises, reads);
// What a folder lists changes with any file in it.
guardReads(fs, [...listings, ...listings.map(synchronous)], 'any-file');
guardReads(fs.promises, listings, 'any-file');

// What another program reads can't be seen from here.
for (const name of ['exec', 'execFile', 'fork', 'spawn', 'execSync', 'execFileSync', 'spawnSync']) {
  /** @type {Record<string, any>} */ (childProcess)[name] = () => {
    throw new Error(
      `A test of the cached "${task}" runs a program, and what it reads can't be declared: ` +
        'move the test to the project "repository" in vitest.config.mts.',
    );
  };
}

syncBuiltinESMExports();
