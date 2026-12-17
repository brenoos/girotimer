import { describe, expect, it } from 'vitest';

import { publishMessage, versionTag } from './publish-source.mjs';

describe('published source', () => {
  it('tags each version with a v', () => {
    expect(versionTag('1.2.3')).toBe('v1.2.3');
  });

  it('says which version and commit each commit is', () => {
    const message = publishMessage({ version: '1.2.3', commit: 'abc1234', date: '2026-12-05' });
    expect(message.split('\n')[0]).toBe('Giro 1.2.3');
    expect(message).toContain('from commit abc1234 (2026-12-05)');
  });
});
