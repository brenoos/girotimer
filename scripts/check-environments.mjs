// Before an update goes to everyone: production must have its own Supabase
// project, not the one preview and development use. Compares two files written
// by `eas env:pull` and never prints a value, only the names involved.
//
//   node scripts/check-environments.mjs <production .env> <preview .env>
//
// It can't tell whether production's key belongs to production's address:
// that shows when signing in on a production build.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { unsafePublicVariable } from './secrets.mjs';

const ADDRESS = 'EXPO_PUBLIC_SUPABASE_URL';
const KEY = 'EXPO_PUBLIC_SUPABASE_KEY';

/**
 * The variables of a .env file. Comments and lines without a value are left out.
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function readVariables(text) {
  /** @type {Record<string, string>} */
  const variables = {};
  for (const line of text.split('\n')) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const value = (match[2] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');
    if (value !== '') variables[match[1] ?? ''] = value;
  }
  return variables;
}

/** An address without what doesn't change where it leads. */
const plain = (/** @type {string} */ address) => address.toLowerCase().replace(/\/+$/, '');

/**
 * Why production can't be published as it is; empty when it can.
 * @param {Record<string, string>} production
 * @param {Record<string, string>} preview
 * @returns {string[]}
 */
export function environmentProblems(production, preview) {
  const problems = [];
  for (const name of [ADDRESS, KEY]) {
    const value = production[name];
    if (value === undefined) {
      problems.push(
        `The production environment has no ${name}: the update would have no accounts.`,
      );
      continue;
    }
    const unsafe = unsafePublicVariable(name, value);
    if (unsafe) problems.push(`${name} of the production environment: ${unsafe}.`);
  }
  const address = production[ADDRESS];
  if (address !== undefined && /^http:/.test(address)) {
    problems.push(`${ADDRESS} of the production environment is a local address.`);
  }
  if (address !== undefined && preview[ADDRESS] !== undefined) {
    if (plain(address) === plain(preview[ADDRESS])) {
      problems.push(
        `${ADDRESS} is the same in production and in preview: production would use the development project.`,
      );
    }
  }
  if (production[KEY] !== undefined && production[KEY] === preview[KEY]) {
    problems.push(
      `${KEY} is the same in production and in preview: one of them has the other project's key.`,
    );
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [productionFile, previewFile] = process.argv.slice(2);
  if (!productionFile || !previewFile) {
    console.error('Usage: check-environments.mjs <production .env> <preview .env>');
    process.exit(2);
  }
  const problems = environmentProblems(
    readVariables(readFileSync(productionFile, 'utf8')),
    readVariables(readFileSync(previewFile, 'utf8')),
  );
  for (const problem of problems) console.error(`::error::${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log('Production has its own Supabase address and key.');
}
