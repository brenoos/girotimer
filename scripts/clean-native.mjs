// Frees the space native builds take. A checkout that ran `npx expo run:ios`
// or `run:android` grows by 7 GB or more, most of it outside ios/ and android/:
// Gradle writes each library's build inside node_modules (reanimated alone
// keeps about 2 GB there). Everything removed here is made again by the next
// prebuild and build, which then take longer.
//
//   pnpm run clean:native                     this checkout
//   pnpm run clean:native -- --worktrees      every other worktree, not this one
//   pnpm run clean:native -- --all            this checkout and every worktree
//   add --list to only say what would go
//
// Packages, settings and anything committed stay. Native builds are made in the
// main checkout (AGENTS.md); a worktree that had to make one runs this before
// its work is done.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Inside a library or a local module: what Gradle and Xcode write there. */
const BUILD_FOLDERS = ['android/build', 'android/.cxx', 'ios/build'];

/** The folders of a package or module, scoped ones (`@scope/name`) included. */
function packageFolders(parent) {
  if (!existsSync(parent)) return [];
  const folders = [];
  for (const entry of readdirSync(parent, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const folder = path.join(parent, entry.name);
    if (entry.name.startsWith('@')) folders.push(...packageFolders(folder));
    else folders.push(folder);
  }
  return folders;
}

/** What native builds left in a checkout, as absolute paths that exist. */
export function nativeOutputs(checkout) {
  const roots = [checkout, path.join(checkout, 'apps/app')];
  const generated = roots.flatMap((base) =>
    ['ios', 'android'].map((name) => path.join(base, name)),
  );
  const libraries = roots
    .flatMap((base) => [
      ...packageFolders(path.join(base, 'node_modules')),
      ...packageFolders(path.join(base, 'modules')),
    ])
    .flatMap((folder) => BUILD_FOLDERS.map((build) => path.join(folder, build)));
  return [...generated, ...libraries].filter((candidate) => existsSync(candidate));
}

/** The repository's other worktrees, from `git worktree list --porcelain`. */
export function otherWorktrees(porcelain, current) {
  return porcelain
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => path.resolve(line.slice('worktree '.length)))
    .filter((worktree) => worktree !== path.resolve(current));
}

/**
 * Bytes on disk, without following links. Builds hard-link libraries between
 * their folders: a file met again (`counted`, across the whole run) adds
 * nothing, as with `du`.
 */
function diskSize(target, counted) {
  const status = lstatSync(target);
  const identity = `${status.dev}:${status.ino}`;
  if (counted.has(identity)) return 0;
  counted.add(identity);
  let size = status.blocks * 512;
  if (status.isDirectory())
    for (const entry of readdirSync(target)) size += diskSize(path.join(target, entry), counted);
  return size;
}

const readable = (bytes) =>
  bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
    : `${Math.round(bytes / 1024 ** 2)} MB`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flags = new Set(process.argv.slice(2));
  const onlyList = flags.has('--list');
  const worktrees = otherWorktrees(
    execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: root, encoding: 'utf8' }),
    root,
  );
  let checkouts = [root];
  if (flags.has('--all')) checkouts = [root, ...worktrees];
  else if (flags.has('--worktrees')) checkouts = worktrees;

  const counted = new Set();
  let total = 0;
  for (const checkout of checkouts) {
    const outputs = nativeOutputs(checkout);
    if (outputs.length === 0) continue;
    const sizes = outputs.map((output) => diskSize(output, counted));
    const freed = sizes.reduce((sum, size) => sum + size, 0);
    total += freed;
    console.log(`${path.relative(root, checkout) || '.'}  ${readable(freed)}`);
    for (const [index, output] of outputs.entries()) {
      console.log(`  ${path.relative(checkout, output)}  ${readable(sizes[index])}`);
      if (!onlyList) rmSync(output, { recursive: true, force: true });
    }
  }
  console.log(
    total === 0
      ? 'No native builds to remove.'
      : `${onlyList ? 'Would free' : 'Freed'} ${readable(total)}.`,
  );
}
