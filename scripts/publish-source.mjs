// Publishes the source of the version in apps/app/app.json to the public repository
// (LEGAL.sourceRepository): one commit per version, tagged v<version>, with
// the same files as the zip (make-source.mjs). csTimer's permission to ship
// its code in app stores asks for the source in a public repository, so every
// store release runs this, from the commit its build was made of:
//
//   pnpm run publish:source            prepares the commit and says what it has
//   pnpm run publish:source -- --push  also pushes it, with its tag
//
// Only committed files go in, never the history; the commit's author is Giro.
// It reads the public repository over HTTPS and pushes the way this
// repository's origin is reached (SSH or HTTPS), where git has a credential.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { contactAddress, LEGAL } from '../apps/app/src/core/legal/legal.ts';
import { appVersion, archive, lastCommit } from './make-source.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const run = (command, parameters, options = {}) =>
  execFileSync(command, parameters, { encoding: 'utf8', ...options }).trim();

/** The tag of a version in the public repository. */
export const versionTag = (version) => `v${version}`;

/** The commit's message: the version, and the commit it comes from. */
export const publishMessage = ({ version, commit, date }) =>
  `Giro ${version}\n\nThe source of Giro ${version}, from commit ${commit} (${date}).`;

/**
 * Where the commit is pushed: over SSH when this repository's own origin is
 * reached that way, since that is how git has a credential for the host here;
 * over HTTPS otherwise. Reading needs neither, the repository being public.
 * @param {string} repository the public repository's address, `https://host/owner/name`
 * @param {string} origin this repository's origin, empty if it has none
 */
export function pushAddress(repository, origin) {
  const { host, pathname } = new URL(repository);
  const overSsh = /^ssh:\/\//.test(origin) || /^[\w.-]+@[\w.-]+:/.test(origin);
  return overSsh ? `git@${host}:${pathname.replace(/^\//, '')}.git` : `${repository}.git`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const push = process.argv.includes('--push');
  const git = (...parameters) => run('git', parameters, { cwd: root });

  if (git('status', '--porcelain')) {
    console.error('Commit or put away the changes first: only committed files are published.');
    process.exit(1);
  }
  const version = appVersion();
  const tag = versionTag(version);
  const { commit, date } = lastCommit();
  const repository = `${LEGAL.sourceRepository}.git`;

  if (run('git', ['ls-remote', '--tags', repository, tag])) {
    console.error(
      `${tag} is already in ${LEGAL.sourceRepository}: merge release-please's pull request for the next version first (docs/RELEASE.md).`,
    );
    process.exit(1);
  }

  const folder = mkdtempSync(path.join(tmpdir(), 'giro-source-'));
  const published = (...parameters) => run('git', parameters, { cwd: folder });
  run('git', ['clone', '--quiet', '--depth', '1', repository, folder]);
  // The new version replaces the whole tree: files gone since leave too.
  for (const entry of readdirSync(folder))
    if (entry !== '.git') rmSync(path.join(folder, entry), { recursive: true, force: true });
  const tar = archive({ version, commit, date, format: 'tar', folder: '' });
  execFileSync('tar', ['-x', '-C', folder], { input: tar, maxBuffer: 512 * 1024 * 1024 });

  published('add', '--all');
  const author = ['-c', 'user.name=Giro', '-c', `user.email=${contactAddress('en-US')}`];
  published(...author, 'commit', '--quiet', '-m', publishMessage({ version, commit, date }));
  published(...author, 'tag', '-a', tag, '-m', `Giro ${version}`);
  console.log(
    published('show', '--stat', '--format=%an <%ae>%n%s', 'HEAD')
      .split('\n')
      .slice(0, 3)
      .join('\n'),
  );
  console.log(`…${published('diff', '--shortstat', 'HEAD~1', 'HEAD')}`);

  if (push) {
    let origin = '';
    try {
      origin = run('git', ['remote', 'get-url', 'origin'], {
        cwd: root,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      // No origin: the public address, over HTTPS.
    }
    const address = pushAddress(LEGAL.sourceRepository, origin);
    try {
      published('push', '--quiet', address, 'HEAD', tag);
    } catch {
      // git has already said why.
      console.error(`Could not push to ${address}. The commit and its tag are still in ${folder}.`);
      process.exit(1);
    }
    console.log(`Published Giro ${version} (${tag}) to ${LEGAL.sourceRepository}.`);
    rmSync(folder, { recursive: true, force: true });
  } else {
    console.log(`Ready in ${folder}, not pushed. Look at it, then run again with --push.`);
  }
}
