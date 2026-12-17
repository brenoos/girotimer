import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  appVersion,
  archive,
  lastCommit,
  lockfileWithout,
  PRIVATE,
  PRIVATE_IMPORTERS,
  sourceNote,
} from './make-source.mjs';

/** The archive of a commit as a tar, made as the zip is. */
const tarOf = (workingDirectory, commitDetails, version) =>
  archive({ cwd: workingDirectory, version, ...commitDetails, format: 'tar' });

/** The files the zip would have, read from the same archive as a tar. */
const entriesIn = (workingDirectory, commitDetails, version) => {
  const listing = execFileSync('tar', ['-t'], {
    input: tarOf(workingDirectory, commitDetails, version),
    maxBuffer: 64 * 1024 * 1024,
  });
  return listing
    .toString()
    .split('\n')
    .filter(Boolean)
    .map((entry) => entry.replace(`giro-${version}/`, ''));
};

/** One file of the archive, as text. */
const fileIn = (workingDirectory, commitDetails, version, file) =>
  execFileSync('tar', ['-xO', `giro-${version}/${file}`], {
    input: tarOf(workingDirectory, commitDetails, version),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });

/** Whether a file of the repository is one of PRIVATE's. @param {string} file */
const isPrivate = (file) => PRIVATE.some((glob) => path.matchesGlob(file, glob));

const repositoryRoot = path.join(import.meta.dirname, '..');

/** csTimer's makefile, and the files it compiles cstimer_module from. */
const VENDOR = 'vendor/cstimer-0.1.5';
const moduleSources = () => {
  const makefile = readFileSync(path.join(repositoryRoot, VENDOR, 'Makefile'), 'utf8');
  const list = /^moduleSrc = \$\(addprefix \$\(src\)\/js\/, \\\n([\s\S]*?)\)$/m.exec(makefile);
  return list[1]
    .split(/\s*\\?\n/)
    .map((file) => file.trim())
    .filter(Boolean)
    .map((file) => `src/js/${file}`);
};

/** A lockfile like pnpm's, with a package the server alone uses. */
const LOCKFILE = `---
lockfileVersion: '9.0'

importers:

  .:
    configDependencies: {}

packages:

  pnpm@1.0.0:
    resolution: {integrity: sha512-pnpm}

snapshots:

  pnpm@1.0.0: {}

---
lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:

  .:
    devDependencies:
      tool:
        specifier: ^1.0.0
        version: 1.0.0

  apps/app:
    dependencies:
      '@giro/contract':
        specifier: workspace:*
        version: link:../../packages/contract
      shared:
        specifier: ^2.0.0
        version: 2.0.0(peer@1.0.0)
      renamed:
        specifier: npm:original@^3.0.0
        version: original@3.0.0

  apps/server:
    dependencies:
      shared:
        specifier: ^2.0.0
        version: 2.0.0(peer@1.0.0)
      server-only:
        specifier: ^4.0.0
        version: 4.0.0

  packages/contract: {}

packages:

  '@scope/inner@1.0.0':
    resolution: {integrity: sha512-inner}

  deep@1.0.0:
    resolution: {integrity: sha512-deep}

  original@3.0.0:
    resolution: {integrity: sha512-original}

  peer@1.0.0:
    resolution: {integrity: sha512-peer}

  server-only@4.0.0:
    resolution: {integrity: sha512-server}

  shared@2.0.0:
    resolution: {integrity: sha512-shared}
    peerDependencies:
      peer: '*'

  tool@1.0.0:
    resolution: {integrity: sha512-tool}

snapshots:

  '@scope/inner@1.0.0': {}

  deep@1.0.0: {}

  original@3.0.0:
    optionalDependencies:
      '@scope/inner': 1.0.0

  peer@1.0.0: {}

  server-only@4.0.0:
    dependencies:
      deep: 1.0.0

  shared@2.0.0(peer@1.0.0):
    dependencies:
      peer: 1.0.0
    transitivePeerDependencies:
      - deep

  tool@1.0.0: {}
`;

describe('source zip', () => {
  const files = entriesIn(repositoryRoot, lastCommit(), appVersion());

  it('has what is needed to build Giro and its licenses', () => {
    for (const file of [
      'SOURCE.txt',
      'LICENSE',
      'package.json',
      'pnpm-workspace.yaml',
      'pnpm-lock.yaml',
      'turbo.json',
      'apps/app/public/third-party.txt',
      'apps/app/package.json',
      'apps/app/app.json',
      'apps/app/src/app/about.tsx',
      'packages/contract/package.json',
      'packages/contract/src/index.ts',
    ])
      expect(files).toContain(file);
  });

  it('leaves out environment files, private notes and apps/server', () => {
    expect(PRIVATE).toContain('apps/server/**');
    const leaked = files.filter(
      (file) =>
        (/(^|\/)\.env/.test(file) && !file.endsWith('.env.example')) ||
        file === 'apps/server' ||
        file.startsWith('apps/server/') ||
        isPrivate(file),
    );
    expect(leaked).toEqual([]);
  });

  it("has csTimer's source of cstimer_module, as the package it is the source of", () => {
    const { dependencies } = JSON.parse(
      readFileSync(path.join(repositoryRoot, 'apps/app/package.json'), 'utf8'),
    );
    expect(dependencies.cstimer_module).toBe('0.1.5');
    const sources = moduleSources();
    expect(sources).toHaveLength(33);
    const vendored = readdirSync(path.join(repositoryRoot, VENDOR, 'src'), { recursive: true })
      .map((file) => `src/${file.split(path.sep).join('/')}`)
      .filter((file) => file.endsWith('.js'));
    expect(vendored.sort()).toEqual([...sources].sort());
    for (const file of [
      ...sources,
      'LICENSE',
      'Makefile',
      'README.md',
      'npm_export/package.json',
      'npm_export/cstimer_module.d.ts',
    ])
      expect(files).toContain(`${VENDOR}/${file}`);
    const published = JSON.parse(
      readFileSync(path.join(repositoryRoot, VENDOR, 'npm_export/package.json'), 'utf8'),
    );
    expect(published).toMatchObject({ name: 'cstimer_module', version: '0.1.5' });
    expect(readFileSync(path.join(repositoryRoot, VENDOR, 'LICENSE'), 'utf8')).toContain(
      'GNU GENERAL PUBLIC LICENSE\n                       Version 3, 29 June 2007',
    );
  });

  it("has a lockfile without apps/server, and otherwise the repository's", () => {
    const version = appVersion();
    const lockfile = fileIn(repositoryRoot, lastCommit(), version, 'pnpm-lock.yaml');
    expect(lockfile).not.toMatch(/^ {2}apps\/server:/m);
    expect(lockfile).toMatch(/^ {2}apps\/app:/m);
    expect(lockfile).toMatch(/^ {2}packages\/contract:/m);
    const committed = execFileSync('git', ['show', `${lastCommit().commit}:pnpm-lock.yaml`], {
      cwd: repositoryRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    expect(lockfile).toBe(lockfileWithout(committed));
    expect(files.filter((file) => file === 'pnpm-lock.yaml')).toHaveLength(1);
  });

  it('excludes committed apps/server files while keeping apps/app and packages/contract', () => {
    const repository = mkdtempSync(path.join(tmpdir(), 'giro-source-test-'));
    try {
      const git = (...parameters) =>
        execFileSync('git', parameters, { cwd: repository, encoding: 'utf8', stdio: 'pipe' });
      const write = (relativePath, content) => {
        mkdirSync(path.dirname(path.join(repository, relativePath)), { recursive: true });
        writeFileSync(path.join(repository, relativePath), content);
      };
      git('init', '-q');
      write('LICENSE', 'GPL-3.0\n');
      write('apps/app/app.json', '{"expo":{"version":"1.0.0"}}\n');
      write('packages/contract/src/index.ts', 'export const CONTRACT_VERSION = 1;\n');
      write('apps/server/package.json', '{"name":"@giro/server"}\n');
      write('apps/server/src/index.ts', 'export const SERVER_NAME = "giro-server";\n');
      write('pnpm-lock.yaml', LOCKFILE);
      write('.claude/settings.json', '{}\n');
      write('apps/app/.claude/settings.local.json', '{}\n');
      write('.agents/skills/example/SKILL.md', '# example\n');
      write('packages/contract/.agents/skills/example/SKILL.md', '# example\n');
      write('skills-lock.json', '{}\n');
      write('apps/app/skills-lock.json', '{}\n');
      write('.agent/workflows/release.md', '# release\n');
      write('.github/skills/example/SKILL.md', '# example\n');
      write('.github/workflows/ci.yml', 'name: CI\n');
      write('docs/PLAN.md', '# private plan\n');
      write('docs/RELEASE.md', '# release\n');
      git('add', '.');
      git('-c', 'user.name=Test', '-c', 'user.email=test@giro.test', 'commit', '-qm', 'Seed');
      const [commit, date] = git('log', '-1', '--format=%h %cs').trim().split(' ');
      const archived = entriesIn(repository, { commit, date }, '1.0.0');

      expect(archived).toContain('SOURCE.txt');
      expect(archived).toContain('LICENSE');
      expect(archived).toContain('apps/app/app.json');
      expect(archived).toContain('packages/contract/src/index.ts');
      expect(archived).toContain('.github/workflows/ci.yml');
      expect(archived).toContain('docs/RELEASE.md');
      expect(archived.filter((file) => file.startsWith('apps/server'))).toEqual([]);
      expect(archived.filter((file) => /(^|\/)\.(claude|agents?)(\/|$)/.test(file))).toEqual([]);
      expect(archived.filter((file) => file.endsWith('skills-lock.json'))).toEqual([]);
      expect(archived.filter((file) => file.startsWith('.github/skills'))).toEqual([]);
      expect(archived).not.toContain('docs/PLAN.md');
      expect(archived.filter((file) => file === 'pnpm-lock.yaml')).toHaveLength(1);
      expect(fileIn(repository, { commit, date }, '1.0.0', 'pnpm-lock.yaml')).toBe(
        lockfileWithout(LOCKFILE),
      );
    } finally {
      rmSync(repository, { recursive: true, force: true });
    }
  });

  it('drops the server from the lockfile, with the packages only it used', () => {
    expect(PRIVATE_IMPORTERS).toEqual(['apps/server']);
    const pruned = lockfileWithout(LOCKFILE);
    expect(pruned).not.toContain('apps/server');
    expect(pruned).not.toContain('server-only');
    expect(pruned).not.toContain('deep@1.0.0');
    for (const kept of [
      '  apps/app:',
      '  packages/contract: {}',
      '  shared@2.0.0:',
      '  shared@2.0.0(peer@1.0.0):',
      '  peer@1.0.0:',
      '  original@3.0.0:',
      "  '@scope/inner@1.0.0':",
      '  tool@1.0.0:',
      '  pnpm@1.0.0:',
    ])
      expect(pruned).toContain(kept);
    // Only the lines of what left go, and the first document stays as it was.
    const removed = LOCKFILE.split('\n').filter((line) => !pruned.split('\n').includes(line));
    expect(removed.every((line) => /server|deep|^ {4}|^ {6}|^$/.test(line))).toBe(true);
    expect(pruned.split(/^(?=---$)/m)[0]).toBe(LOCKFILE.split(/^(?=---$)/m)[0]);
    // Nothing else to drop: the same text.
    expect(lockfileWithout(pruned)).toBe(pruned);
    expect(lockfileWithout(LOCKFILE, ['apps/nothing'])).toBe(LOCKFILE);
  });

  it('refuses a lockfile it cannot follow', () => {
    const broken = LOCKFILE.replace(
      '  original@3.0.0:\n    optionalDependencies:',
      '  other@3.0.0:\n    optionalDependencies:',
    );
    expect(() => lockfileWithout(broken)).toThrow('original@3.0.0 has no snapshot');
  });

  it('leaves out private files in any folder, by glob', () => {
    for (const file of [
      '.claude/settings.json',
      'apps/app/.claude/settings.local.json',
      '.agents/skills/supabase/SKILL.md',
      'packages/contract/.agents/x.md',
      'skills-lock.json',
      'apps/app/skills-lock.json',
      '.agent/workflows/x.md',
      '.github/skills/x/SKILL.md',
      'docs/PLAN.md',
      'apps/server/src/index.ts',
    ])
      expect(isPrivate(file), file).toBe(true);
    for (const file of [
      '.github/workflows/ci.yml',
      'docs/RELEASE.md',
      'apps/app/src/agents.ts',
      'vendor/cstimer-0.1.5/Makefile',
      'apps/serverless.md',
    ])
      expect(isPrivate(file), file).toBe(false);
  });

  it('says which version and commit it is', () => {
    const note = sourceNote({ version: '1.2.3', commit: 'abc1234', date: '2026-12-03' });
    expect(note).toContain('Giro 1.2.3, source code');
    expect(note).toContain('Commit abc1234, 2026-12-03.');
    expect(note).toContain('pnpm install --frozen-lockfile');
    expect(note).toContain('vendor/cstimer-0.1.5');
    expect(note).toContain('GPL-3.0 only');
    expect(note).toContain('conveyed\nunder the GPL-3.0.');
  });
});
