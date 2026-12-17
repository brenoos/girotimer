import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { appRootOf } from './compare-fingerprint.mjs';

describe('compare-fingerprint appRootOf', () => {
  it('uses apps/app when apps/app/app.json exists', () => {
    const checkout = mkdtempSync(path.join(tmpdir(), 'giro-fingerprint-monorepo-'));
    try {
      mkdirSync(path.join(checkout, 'apps/app'), { recursive: true });
      writeFileSync(path.join(checkout, 'apps/app/app.json'), '{"expo":{}}\n');
      expect(appRootOf(checkout)).toBe(path.join(checkout, 'apps/app'));
    } finally {
      rmSync(checkout, { recursive: true, force: true });
    }
  });

  it('uses the checkout root for pre-monorepo commits', () => {
    const checkout = mkdtempSync(path.join(tmpdir(), 'giro-fingerprint-flat-'));
    try {
      writeFileSync(path.join(checkout, 'app.json'), '{"expo":{}}\n');
      expect(appRootOf(checkout)).toBe(path.resolve(checkout));
    } finally {
      rmSync(checkout, { recursive: true, force: true });
    }
  });
});
