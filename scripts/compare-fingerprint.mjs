// Says whether a pull request changes what goes inside the native app, by
// comparing its native fingerprint with the one of the branch it goes into.
// A change there needs a new build in the stores; anything else reaches the
// installed apps over the air (EAS Update). Prints Markdown for the job's
// summary; it informs, it never fails a check.
//
//   node scripts/compare-fingerprint.mjs <checkout of the base branch, installed>
//
// Both sides are measured by this checkout's @expo/fingerprint, one platform
// at a time, since each platform has its own runtime version.
import { createFingerprintAsync, diffFingerprints } from '@expo/fingerprint';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const platforms = /** @type {const} */ (['ios', 'android']);
const platformNames = { ios: 'iOS', android: 'Android' };
const listedChanges = 15;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Finds the Expo app folder inside a checkout: `apps/app` in the monorepo
 * layout, or the checkout root for pre-monorepo commits.
 * @param {string} checkoutRoot
 */
export function appRootOf(checkoutRoot) {
  const resolved = path.resolve(checkoutRoot);
  const monorepoApp = path.join(resolved, 'apps/app');
  if (existsSync(path.join(monorepoApp, 'app.json'))) return monorepoApp;
  return resolved;
}

/** @param {string} checkoutRoot @param {'ios' | 'android'} platform */
const measure = (checkoutRoot, platform) =>
  createFingerprintAsync(appRootOf(checkoutRoot), { platforms: [platform], silent: true });

/** @param {import('@expo/fingerprint').FingerprintSource} source */
const describe = (source) => ('filePath' in source ? source.filePath : source.id);

/**
 * The source a change is about: the one it leaves, or the one it took away.
 * @param {import('@expo/fingerprint').FingerprintDiffItem} change
 */
function sourceOf(change) {
  if (change.op === 'added') return change.addedSource;
  if (change.op === 'removed') return change.removedSource;
  return change.afterSource;
}

/**
 * One line per source; a source removed and added again (a package whose
 * contents changed) is one change.
 * @param {import('@expo/fingerprint').FingerprintDiffItem[]} changes
 */
export function describeChanges(changes) {
  /** @type {Map<string, string>} */
  const kinds = new Map();
  for (const change of changes) {
    const name = describe(sourceOf(change));
    kinds.set(name, kinds.has(name) ? 'changed' : change.op);
  }
  return [...kinds].map(([name, kind]) => `${kind}: \`${name}\``);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const baseRoot = process.argv[2];
  if (!baseRoot) {
    console.error('Usage: node scripts/compare-fingerprint.mjs <base checkout>');
    process.exit(2);
  }

  const results = [];
  for (const platform of platforms) {
    const [base, head] = await Promise.all([measure(baseRoot, platform), measure(root, platform)]);
    results.push({ platform, changes: describeChanges(diffFingerprints(base, head)) });
  }

  const changed = results.filter((result) => result.changes.length > 0);
  const names = (list) => list.map((result) => platformNames[result.platform]).join(' and ');
  const lines = ['### Native fingerprint', ''];

  if (changed.length === 0) {
    lines.push(
      "**Arrives over the air (EAS Update)**: nothing native changes from this pull request's base.",
      '',
      "After the merge, preview gets it on its own. The comparison is with `main`, not with the latest store build: if an earlier pull request needed a new build and it isn't out yet, this one waits for it too.",
    );
  } else {
    const unchanged = results.filter((result) => result.changes.length === 0);
    const only = unchanged.length > 0 ? ' only' : '';
    lines.push(
      `**Needs a new store build** (${names(changed)}${only}): this pull request changes what goes inside the native app.` +
        (unchanged.length > 0
          ? ` On ${names(unchanged)}, it arrives over the air (EAS Update).`
          : ''),
      '',
      "An installed app doesn't get this change over the air: it only arrives with a new `eas build` (docs/RELEASE.md).",
    );
    for (const result of changed) {
      lines.push('', `${platformNames[result.platform]}:`, '');
      for (const change of result.changes.slice(0, listedChanges)) {
        lines.push(`- ${change}`);
      }
      const more = result.changes.length - listedChanges;
      if (more > 0) lines.push(`- and ${more} more`);
    }
  }

  console.log(lines.join('\n'));
}
