// Before the web app is published: the export must talk to the Supabase
// project of the environment it was built for, and to no other. A production
// site carrying the development project would sign people in to the wrong
// database. Reads the built app (apps/app/dist) and never prints an address,
// only what is wrong.
//
//   EXPO_PUBLIC_SUPABASE_URL=… node scripts/check-web-supabase.mjs [folder]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ADDRESS = 'EXPO_PUBLIC_SUPABASE_URL';

/** Every Supabase project's host named in the text, in lower case. @param {string} text */
export function supabaseHosts(text) {
  const hosts = new Set();
  for (const match of text.matchAll(/\b[a-z0-9-]+\.supabase\.co\b/gi)) {
    hosts.add(match[0].toLowerCase());
  }
  return hosts;
}

/**
 * Why the built app can't go out as it is; empty when it can.
 * @param {string | undefined} expected The address the app was built with.
 * @param {string[]} texts The app's files.
 * @returns {string[]}
 */
export function bundleProblems(expected, texts) {
  if (!expected) return [`No ${ADDRESS}: there is nothing to compare the app with.`];
  /** @type {URL} */
  let address;
  try {
    address = new URL(expected);
  } catch {
    return [`${ADDRESS} is not an address.`];
  }
  if (address.protocol !== 'https:') return [`${ADDRESS} is not an https address.`];
  const host = address.host.toLowerCase();

  const found = new Set();
  let named = false;
  for (const text of texts) {
    for (const each of supabaseHosts(text)) found.add(each);
    if (!named && text.toLowerCase().includes(host)) named = true;
  }

  const problems = [];
  if (!named) {
    problems.push(
      `The app does not contain the host of ${ADDRESS}: it was built without accounts, or for another project.`,
    );
  }
  const others = [...found].filter((each) => each !== host).length;
  if (others > 0) {
    problems.push(
      `The app contains ${others} other Supabase project${others === 1 ? '' : 's'}: it was built with another environment's variables.`,
    );
  }
  return problems;
}

/** The app's code and pages: what can hold an address. @param {string} folder */
export function readBundle(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(js|mjs|html|json)$/.test(entry.name))
    .map((entry) => readFileSync(path.join(entry.parentPath, entry.name), 'utf8'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const folder = path.resolve(process.argv[2] ?? path.join(root, 'apps/app/dist'));
  if (!existsSync(folder)) {
    console.error(`::error::No built app at ${path.relative(root, folder)}: run build:web first.`);
    process.exit(2);
  }
  const problems = bundleProblems(process.env[ADDRESS], readBundle(folder));
  for (const problem of problems) console.error(`::error::${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log(`The app talks only to the Supabase project of ${ADDRESS}.`);
}
