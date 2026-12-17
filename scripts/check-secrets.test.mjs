import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  checkDist,
  checkEnvironment,
  checkFiles,
  checkHistory,
  checkStaged,
} from './check-secrets.mjs';
import { filledNames, findSecrets, forbiddenFile, unsafePublicVariable } from './secrets.mjs';

// Made up, and written in pieces so this file doesn't look like it holds keys.
const body = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
const FAKE = {
  secret: ['sb', 'secret', body].join('_'),
  publishable: ['sb', 'publishable', body].join('_'),
  token: ['sbp', body].join('_'),
  jwt: ['eyJ' + body, 'eyJ' + body, body].join('.'),
  webhook: ['v1', ['whsec', body].join('_')].join(','),
  resend: ['re', body.slice(0, 8), body].join('_'),
  database: 'postgres' + '://postgres:' + body + '@db.example.com:5432/postgres',
  privateKey: '-----BEGIN ' + 'PRIVATE KEY-----',
  anthropic: 'sk-' + 'ant-' + body,
  stripe: 'sk_' + 'live_' + body,
  github: 'ghp' + '_' + body,
  google: 'AIza' + body.slice(0, 35),
  aws: 'AKIA' + 'ABCDEFGHIJKLMNOP',
  variable: 'AUTH_' + 'SECRET=' + body,
};

/** @type {string} */
let folder;
const git = (/** @type {string[]} */ ...parameters) =>
  execFileSync('git', parameters, { cwd: folder, encoding: 'utf8', stdio: 'pipe' });
const write = (/** @type {string} */ file, /** @type {string} */ text) => {
  mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
  writeFileSync(path.join(folder, file), text);
};
const commit = () =>
  git('-c', 'user.name=Test', '-c', 'user.email=test@giro.test', 'commit', '-qm', 'Test');

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'giro-secrets-'));
  git('init', '-q');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('finding secrets', () => {
  it.each(Object.entries(FAKE))('finds the %s', (_, value) => {
    const found = findSecrets(`first line\nconst key = "${value}";`);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]?.line).toBe(2);
    expect(JSON.stringify(found)).not.toContain(body);
  });

  it('only lets the public key through, and only when asked', () => {
    expect(findSecrets(FAKE.publishable, { allowPublic: true })).toEqual([]);
    expect(findSecrets(FAKE.secret, { allowPublic: true })).toHaveLength(1);
    expect(findSecrets(FAKE.jwt, { allowPublic: true })).toHaveLength(1);
  });

  it('does not mistake ordinary code and text for secrets', () => {
    const text = [
      "key.startsWith('sb_secret_')",
      'The key starts with sb_publishable_ and is public.',
      'integrity: sha512-' + body + body,
      'const id = "0f8fad5b-d9cb-469f-a165-70867728950e";',
      'https://example.com/path?password=yes',
      "R2 U' F2 L2 D2 B2",
    ].join('\n');
    expect(findSecrets(text)).toEqual([]);
  });

  it.each([
    '.env',
    '.env.local',
    '.env.production',
    'server/.env',
    '.dev.vars',
    'supabase/.temp/project-ref',
    'AuthKey.p8',
    'upload.jks',
    'google-services.json',
  ])('refuses the file %s', (file) => expect(forbiddenFile(file)).not.toBeNull());

  it.each(['.env.example', 'src/environment.ts', 'supabase/migrations/0001.sql'])(
    'accepts the file %s',
    (file) => expect(forbiddenFile(file)).toBeNull(),
  );

  it('wants examples without values', () => {
    expect(filledNames('# note = x\nEMPTY=\n SPACES = \nexport FULL=abc\n')).toEqual(['FULL']);
  });
});

describe('what goes in the app', () => {
  const key = 'EXPO_PUBLIC_SUPABASE_KEY';
  const url = 'EXPO_PUBLIC_SUPABASE_URL';

  it('takes the public key and a plain address', () => {
    expect(unsafePublicVariable(key, FAKE.publishable)).toBeNull();
    expect(unsafePublicVariable(key, '')).toBeNull();
    expect(unsafePublicVariable(url, 'https://abcdefgh.supabase.co')).toBeNull();
    expect(unsafePublicVariable(url, 'http://127.0.0.1:54321')).toBeNull();
  });

  it.each([
    [key, FAKE.secret],
    [key, FAKE.jwt],
    [key, FAKE.token],
    [key, 'anything else'],
    [key, `${FAKE.publishable} ${FAKE.secret}`],
    [url, FAKE.database],
    [url, 'http://abcdefgh.supabase.co'],
    [url, `https://user:${body}@abcdefgh.supabase.co`],
    ['EXPO_PUBLIC_SERVICE_ROLE_KEY', FAKE.publishable],
    ['EXPO_PUBLIC_DB_PASSWORD', 'short'],
    ['EXPO_PUBLIC_ANYTHING', FAKE.anthropic],
  ])('refuses %s with the wrong value', (name, value) => {
    const reason = unsafePublicVariable(name, value);
    expect(reason).not.toBeNull();
    expect(reason).not.toContain(body);
  });

  it('ignores what does not go in the app', () => {
    expect(unsafePublicVariable('AUTH_SECRET', FAKE.secret)).toBeNull();
  });

  it('reads every environment file and the environment', () => {
    write('.env.local', `${key}=${FAKE.publishable}\n`);
    write('apps/app/.env.local', `${key}=${FAKE.publishable}\n`);
    expect(checkEnvironment(folder, {})).toEqual([]);
    write('.env.production', `${key}=${FAKE.secret}\n`);
    write('apps/app/.env.production', `${key}=${FAKE.secret}\n`);
    expect(checkEnvironment(folder, {})).toHaveLength(2);
    expect(checkEnvironment(folder, { [key]: FAKE.jwt })).toHaveLength(3);
    expect(checkEnvironment(folder, {}).join()).not.toContain(body);
  });
});

describe('in a repository', () => {
  it.each(Object.entries(FAKE))('refuses to commit the %s', (_, value) => {
    write('src/file.ts', `export const value = '${value}';\n`);
    git('add', '.');
    expect(checkStaged(folder).length).toBeGreaterThan(0);
    expect(checkStaged(folder).join()).not.toContain(body);
    expect(checkFiles(folder).length).toBeGreaterThan(0);
  });

  it('refuses an environment file added by force', () => {
    write('.gitignore', '.env*\n');
    write('.env.local', 'ANYTHING=1\n');
    git('add', '.');
    expect(checkStaged(folder)).toEqual([]);
    git('add', '-f', '.env.local');
    expect(checkStaged(folder)).toEqual(['.env.local: environment file']);
  });

  it('refuses an example with values', () => {
    write('.env.example', 'EXPO_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co\n');
    git('add', '.');
    expect(checkStaged(folder)).toEqual(['.env.example: EXPO_PUBLIC_SUPABASE_URL has a value']);
  });

  it('reads what is staged, not what is on disk', () => {
    write('file.ts', FAKE.secret);
    git('add', '.');
    write('file.ts', 'clean');
    expect(checkStaged(folder)).toHaveLength(1);
    expect(checkFiles(folder)).toEqual([]);
  });

  it('finds a key that was committed and later removed', () => {
    write('file.ts', FAKE.secret);
    git('add', '.');
    commit();
    write('file.ts', 'clean');
    git('add', '.');
    commit();
    expect(checkFiles(folder)).toEqual([]);
    expect(checkHistory(folder)).toEqual(['file.ts:1: Supabase secret key (in the history)']);
  });

  it('finds a key that exists only in an old commit of another branch, among files of any kind', () => {
    write('a-empty.txt', '');
    write('b-binary.bin', '');
    writeFileSync(path.join(folder, 'b-binary.bin'), Buffer.from([0, 255, 10, 0, 195, 10, 10]));
    write('c-accents.txt', 'ação, 日本語 🧊');
    write('d-header.txt', `${'0'.repeat(40)} blob 5\nclean\n`);
    git('add', '.');
    commit();
    const main = git('branch', '--show-current').trim();
    git('checkout', '-qb', 'other');
    write('folder/ação.ts', `first line\n${FAKE.secret}`);
    git('add', '.');
    commit();
    write('folder/ação.ts', 'clean');
    write('z-last.ts', 'clean, and after the key');
    git('add', '.');
    commit();
    git('checkout', '-q', main);
    const problems = checkHistory(folder);
    expect(problems).toEqual(['folder/ação.ts:2: Supabase secret key (in the history)']);
    expect(problems.join()).not.toContain(body);
  });

  it('finds a forbidden name whose content is the same as another file, in an old commit', () => {
    write('.a.txt', 'SAME=1\n');
    write('.env', 'SAME=1\n');
    write('.env.example', 'SAME=1\n');
    write('pasta com espaço/ação\n.p8', 'SAME=1\n');
    git('add', '-f', '.');
    commit();
    git('rm', '-qr', '--', '.env', '.env.example', 'pasta com espaço');
    commit();
    expect(checkFiles(folder)).toEqual([]);
    expect(checkHistory(folder).sort()).toEqual([
      '.env.example: SAME has a value (in the history)',
      '.env: environment file (in the history)',
      'pasta com espaço/ação\n.p8: signing file (in the history)',
    ]);
  });

  it('finds a forbidden name that only a merge brought', () => {
    write('a.txt', 'SAME=1\n');
    git('add', '.');
    commit();
    const main = git('branch', '--show-current').trim();
    git('checkout', '-qb', 'other');
    write('other.ts', 'clean');
    git('add', '.');
    commit();
    git('checkout', '-q', main);
    write('main.ts', 'clean, too');
    git('add', '.');
    commit();
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@giro.test',
      'merge',
      '-q',
      '--no-commit',
      'other',
    );
    write('.env', 'SAME=1\n');
    git('add', '-f', '.env');
    commit();
    expect(git('rev-list', '--merges', '--count', 'HEAD').trim()).toBe('1');
    git('rm', '-q', '.env');
    commit();
    expect(checkHistory(folder)).toEqual(['.env: environment file (in the history)']);
  });

  it('finds a key that only a tag holds', () => {
    write('clean.ts', 'clean');
    git('add', '.');
    commit();
    write('key.ts', FAKE.secret);
    const object = git('hash-object', '-w', 'key.ts').trim();
    git('tag', 'only-a-file', object);
    const problems = checkHistory(folder);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('Supabase secret key (in the history)');
    expect(problems.join()).not.toContain(body);
  });

  it('has nothing to say about a repository without commits', () => {
    expect(checkHistory(folder)).toEqual([]);
  });

  it('fails instead of skipping a version it cannot read', () => {
    write('file.ts', 'first');
    git('add', '.');
    commit();
    const object = git('rev-parse', 'HEAD:file.ts').trim();
    rmSync(path.join(folder, '.git/objects', object.slice(0, 2), object.slice(2)));
    expect(() => checkHistory(folder)).toThrow();
  });

  it('finds a key in a file that is new and not added yet, but not in an ignored one', () => {
    write('.gitignore', 'ignored.ts\n');
    write('ignored.ts', FAKE.secret);
    expect(checkFiles(folder)).toEqual([]);
    write('new.ts', FAKE.secret);
    expect(checkFiles(folder)).toHaveLength(1);
  });

  it('works with odd file names', () => {
    write('pasta com espaço/ação.ts', FAKE.secret);
    git('add', '.');
    expect(checkStaged(folder)).toHaveLength(1);
  });

  it('the hook stops the commit', () => {
    const script = path.join(import.meta.dirname, 'check-secrets.mjs');
    write(
      'scripts/check-secrets.mjs',
      `import { checkStaged } from ${JSON.stringify(script)};
process.exit(checkStaged(process.cwd()).length > 0 ? 1 : 0);`,
    );
    write('.githooks/pre-commit', '#!/bin/sh\nexec node scripts/check-secrets.mjs --staged\n');
    execFileSync('chmod', ['+x', path.join(folder, '.githooks/pre-commit')]);
    git('config', 'core.hooksPath', '.githooks');
    write('file.ts', 'clean');
    git('add', 'file.ts');
    commit();
    write('file.ts', FAKE.secret);
    git('add', 'file.ts');
    expect(commit).toThrow();
    expect(git('rev-list', '--count', 'HEAD').trim()).toBe('1');
  });
});

describe('in the built app', () => {
  it('accepts the public key, refuses the rest', () => {
    write('dist/app.js', `key="${FAKE.publishable}"`);
    expect(checkDist(folder)).toEqual([]);
    write('dist/app.js', `key="${FAKE.secret}"`);
    expect(checkDist(folder)).toEqual(['dist/app.js: Supabase secret key']);
  });

  it('refuses the value of a private local variable, whatever it looks like', () => {
    write('.env.local', 'SOMETHING_PRIVATE=plain words here\nEXPO_PUBLIC_NAME=public words\n');
    write('apps/app/dist/deep/app.js', 'text="plain words here public words"');
    expect(checkDist(folder)).toEqual([
      'apps/app/dist/deep/app.js: the value of SOMETHING_PRIVATE',
    ]);
  });
});

it('this project has none', () => {
  const root = path.join(import.meta.dirname, '..');
  expect(checkFiles(root)).toEqual([]);
  expect(checkEnvironment(root)).toEqual([]);
});
