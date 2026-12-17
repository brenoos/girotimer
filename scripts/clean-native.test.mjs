import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { nativeOutputs, otherWorktrees } from './clean-native.mjs';

describe('native build outputs', () => {
  const checkout = mkdtempSync(path.join(tmpdir(), 'giro-clean-'));
  const make = (...folders) => {
    for (const folder of folders) {
      mkdirSync(path.join(checkout, folder), { recursive: true });
      writeFileSync(path.join(checkout, folder, 'file'), 'x');
    }
  };
  make(
    'apps/app/ios/build',
    'apps/app/android/app',
    'node_modules/react-native-reanimated/android/build',
    'node_modules/react-native-reanimated/android/.cxx',
    'node_modules/react-native-reanimated/android/src',
    'node_modules/@shopify/flash-list/android/build',
    'node_modules/zustand/esm',
    'apps/app/modules/giro-store-update/android/build',
    'apps/app/modules/giro-store-update/android/src',
    'apps/app/src/core',
  );
  afterAll(() => rmSync(checkout, { recursive: true, force: true }));

  const found = nativeOutputs(checkout).map((output) => path.relative(checkout, output));

  it('finds the generated folders and what builds wrote inside libraries', () => {
    expect(found.sort()).toEqual(
      [
        'apps/app/ios',
        'apps/app/android',
        'node_modules/react-native-reanimated/android/build',
        'node_modules/react-native-reanimated/android/.cxx',
        'node_modules/@shopify/flash-list/android/build',
        'apps/app/modules/giro-store-update/android/build',
      ].sort(),
    );
  });

  it('leaves sources, packages and the app alone', () => {
    for (const kept of [
      'apps/app/src',
      'node_modules/zustand',
      'apps/app/modules/giro-store-update/android/src',
    ])
      expect(found.some((output) => kept.startsWith(output) || output.startsWith(kept))).toBe(
        false,
      );
  });
});

describe('other worktrees', () => {
  const porcelain = `worktree /work/giro
HEAD 1111111
branch refs/heads/main

worktree /work/giro/.claude/worktrees/first
HEAD 2222222
branch refs/heads/claude/first

worktree /work/giro/.claude/worktrees/second
HEAD 3333333
detached
`;

  it('lists every worktree but the current one', () => {
    expect(otherWorktrees(porcelain, '/work/giro')).toEqual([
      '/work/giro/.claude/worktrees/first',
      '/work/giro/.claude/worktrees/second',
    ]);
    expect(otherWorktrees(porcelain, '/work/giro/.claude/worktrees/first')).toEqual([
      '/work/giro',
      '/work/giro/.claude/worktrees/second',
    ]);
  });
});
