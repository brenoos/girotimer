import { describe, expect, it } from 'vitest';

import { canUpdate, isMainPage, isMissingCode, mayReload, RELOAD_PAUSE_MS } from './update';

const quiet = {
  settled: true,
  layerOpen: false,
  pathname: '/',
  hidden: true,
  navigated: false,
  opening: false,
};

describe('canUpdate', () => {
  it('swaps while the page is hidden or right after moving to another page', () => {
    expect(canUpdate(quiet)).toBe(true);
    expect(canUpdate({ ...quiet, hidden: false, navigated: true })).toBe(true);
  });

  it('never in front of the person while they stay on the page', () => {
    expect(canUpdate({ ...quiet, hidden: false })).toBe(false);
  });

  it('swaps in sight when the new version came while the app was opening', () => {
    expect(canUpdate({ ...quiet, hidden: false, opening: true })).toBe(true);
    // Still only once the database is quiet, and where nothing is open.
    expect(canUpdate({ ...quiet, hidden: false, opening: true, settled: false })).toBe(false);
    expect(canUpdate({ ...quiet, hidden: false, opening: true, layerOpen: true })).toBe(false);
  });

  it('never with a solve under way, the database busy or a sheet or menu open', () => {
    expect(canUpdate({ ...quiet, settled: false })).toBe(false);
    expect(canUpdate({ ...quiet, layerOpen: true })).toBe(false);
  });

  it('never during a training or on a sheet', () => {
    expect(canUpdate({ ...quiet, pathname: '/drill' })).toBe(false);
    expect(canUpdate({ ...quiet, pathname: '/solve/abc', navigated: true })).toBe(false);
    expect(canUpdate({ ...quiet, pathname: '/settings' })).toBe(false);
  });
});

describe('isMainPage', () => {
  it('knows the tabs', () => {
    for (const pathname of ['/', '/history', '/stats', '/sessions', '/practice']) {
      expect(isMainPage(pathname)).toBe(true);
    }
    for (const pathname of ['/drill', '/share', '/session/new', '/statsx']) {
      expect(isMainPage(pathname)).toBe(false);
    }
  });
});

describe('isMissingCode', () => {
  it('recognizes a screen whose file is gone', () => {
    const missing = new Error(
      'Loading module /_expo/static/js/web/settings-1.js failed.\n(error: x)',
    );
    expect(isMissingCode(missing)).toBe(true);
    const named = new Error('x');
    named.name = 'AsyncRequireError';
    expect(isMissingCode(named)).toBe(true);
    expect(isMissingCode(new Error('Requiring unknown module "895".'))).toBe(true);
  });

  it('leaves other failures alone', () => {
    expect(isMissingCode(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isMissingCode('Loading module x failed')).toBe(false);
  });
});

describe('mayReload', () => {
  it('reloads once in a while, not in a loop', () => {
    expect(mayReload(null, 1_000)).toBe(true);
    expect(mayReload(1_000, 1_000 + RELOAD_PAUSE_MS / 2)).toBe(false);
    expect(mayReload(1_000, 2_000 + RELOAD_PAUSE_MS)).toBe(true);
    // A clock set back.
    expect(mayReload(5_000, 1_000)).toBe(true);
  });
});
