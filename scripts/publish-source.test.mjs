import { describe, expect, it } from 'vitest';

import { publishMessage, pushAddress, versionTag } from './publish-source.mjs';

const repository = 'https://github.com/owner/source';

describe('published source', () => {
  it('tags each version with a v', () => {
    expect(versionTag('1.2.3')).toBe('v1.2.3');
  });

  it('says which version and commit each commit is', () => {
    const message = publishMessage({ version: '1.2.3', commit: 'abc1234', date: '2026-12-05' });
    expect(message.split('\n')[0]).toBe('Giro 1.2.3');
    expect(message).toContain('from commit abc1234 (2026-12-05)');
  });

  it('pushes over SSH when the origin is reached that way', () => {
    expect(pushAddress(repository, 'git@github.com:owner/private.git')).toBe(
      'git@github.com:owner/source.git',
    );
    expect(pushAddress(repository, 'ssh://git@github.com/owner/private.git')).toBe(
      'git@github.com:owner/source.git',
    );
  });

  it('pushes over HTTPS otherwise', () => {
    expect(pushAddress(repository, 'https://github.com/owner/private.git')).toBe(
      'https://github.com/owner/source.git',
    );
    expect(pushAddress(repository, '')).toBe('https://github.com/owner/source.git');
  });
});
