import { describe, expect, it } from 'vitest';

import {
  compareVersions,
  LOOK_AGAIN_MS,
  mustUpdate,
  readAppStoreLookup,
  shouldLook,
  STORE_GRACE_MS,
  type StoreRelease,
} from './storeUpdate';

const now = Date.parse('2026-12-10T12:00:00Z');

const release = (changes: Partial<StoreRelease> = {}): StoreRelease => ({
  version: '1.2.0',
  releasedAt: now - STORE_GRACE_MS - 1,
  minimumSystemVersion: '17.0',
  url: 'https://apps.apple.com/app/giro/id1',
  ...changes,
});

describe('compareVersions', () => {
  it('compares each part as a number', () => {
    expect(compareVersions('1.2.0', '1.10.0')).toBeLessThan(0);
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('2.0', '1.99.99')).toBeGreaterThan(0);
  });

  it('takes missing parts as zero', () => {
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1', '1.0.1')).toBeLessThan(0);
  });

  it('reads a part that is not a number as zero', () => {
    expect(compareVersions('1.x.3', '1.0.3')).toBe(0);
  });
});

describe('mustUpdate', () => {
  const check = (
    changes: Partial<StoreRelease> | null,
    installed = '1.1.0',
    systemVersion = '26.1',
  ) =>
    mustUpdate({
      installed,
      release: changes === null ? null : release(changes),
      systemVersion,
      now,
    });

  it('asks when the store has a newer version, out for a day', () => {
    expect(check({})).toBe(true);
  });

  it('never asks when the store says nothing', () => {
    expect(check(null)).toBe(false);
  });

  it('never asks for the same or an older version', () => {
    expect(check({}, '1.2.0')).toBe(false);
    expect(check({}, '1.3.0')).toBe(false);
  });

  it('waits a day after the version comes out', () => {
    expect(check({ releasedAt: now - STORE_GRACE_MS + 1 })).toBe(false);
    expect(check({ releasedAt: now - STORE_GRACE_MS })).toBe(true);
  });

  it('never asks without a date', () => {
    expect(check({ releasedAt: null })).toBe(false);
  });

  it('never asks a device whose system the new version left behind', () => {
    expect(check({ minimumSystemVersion: '27.0' })).toBe(false);
    expect(check({ minimumSystemVersion: '26.1' })).toBe(true);
    expect(check({ minimumSystemVersion: null })).toBe(true);
  });
});

describe('readAppStoreLookup', () => {
  it('reads the first result', () => {
    expect(
      readAppStoreLookup({
        resultCount: 1,
        results: [
          {
            version: '1.2.0',
            currentVersionReleaseDate: '2026-12-08T08:00:00Z',
            minimumOsVersion: '17.0',
            trackViewUrl: 'https://apps.apple.com/br/app/giro/id1?uo=4',
            trackName: 'Giro',
          },
        ],
      }),
    ).toEqual({
      version: '1.2.0',
      releasedAt: Date.parse('2026-12-08T08:00:00Z'),
      minimumSystemVersion: '17.0',
      url: 'https://apps.apple.com/br/app/giro/id1?uo=4',
    });
  });

  it('is null when the app is not in the store', () => {
    expect(readAppStoreLookup({ resultCount: 0, results: [] })).toBeNull();
  });

  it('is null for anything that does not read', () => {
    expect(readAppStoreLookup(null)).toBeNull();
    expect(readAppStoreLookup('error')).toBeNull();
    expect(readAppStoreLookup({ results: [{ version: 3 }] })).toBeNull();
    expect(readAppStoreLookup({ results: [{ version: '1.0' }] })).toBeNull();
  });

  it('keeps a version whose date or system does not read, without them', () => {
    expect(
      readAppStoreLookup({
        results: [
          {
            version: '1.0',
            trackViewUrl: 'https://apps.apple.com/x',
            currentVersionReleaseDate: 'soon',
          },
        ],
      }),
    ).toEqual({
      version: '1.0',
      releasedAt: null,
      minimumSystemVersion: null,
      url: 'https://apps.apple.com/x',
    });
  });
});

describe('shouldLook', () => {
  it('always looks as the app opens', () => {
    expect(shouldLook({ awayMs: null, mainPage: false, solving: true })).toBe(true);
  });

  it('looks again after a while away, on a main page with no solve under way', () => {
    expect(shouldLook({ awayMs: LOOK_AGAIN_MS, mainPage: true, solving: false })).toBe(true);
    expect(shouldLook({ awayMs: LOOK_AGAIN_MS - 1, mainPage: true, solving: false })).toBe(false);
    expect(shouldLook({ awayMs: LOOK_AGAIN_MS, mainPage: false, solving: false })).toBe(false);
    expect(shouldLook({ awayMs: LOOK_AGAIN_MS, mainPage: true, solving: true })).toBe(false);
  });
});
