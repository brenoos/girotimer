import { describe, expect, it } from 'vitest';

import { deskShapeFor, hasShelfFor, isPhoneLying, isPhoneScreen } from './deskShape';

const web = (width: number, height = 800) => ({ width, height, web: true, computer: true });
const browser = (width: number, height: number) => ({ width, height, web: true });
const tablet = (width: number, height: number) => ({ width, height, web: false });

describe('deskShapeFor', () => {
  it('keeps the web as it was: a desk from 900 px, whatever the height', () => {
    expect(deskShapeFor(web(899))).toBe('none');
    expect(deskShapeFor(web(900))).toBe('wide');
    expect(deskShapeFor(web(1000, 1400))).toBe('wide');
  });

  it('turns with a tablet', () => {
    // iPad Pro 11-inch and iPad mini, lying down and standing up.
    expect(deskShapeFor(tablet(1210, 834))).toBe('wide');
    expect(deskShapeFor(tablet(834, 1210))).toBe('upright');
    expect(deskShapeFor(tablet(1133, 744))).toBe('wide');
    expect(deskShapeFor(tablet(744, 1133))).toBe('upright');
  });

  it('is a phone below 700 px: phones, Split View halves, Slide Over', () => {
    expect(deskShapeFor(tablet(402, 874))).toBe('none');
    expect(deskShapeFor(tablet(694, 834))).toBe('none');
    expect(deskShapeFor(tablet(320, 1133))).toBe('none');
  });

  it('stands a window up when it is not wide enough to lie down', () => {
    // Two thirds of an iPad lying down: taller than wide.
    expect(deskShapeFor(tablet(790, 834))).toBe('upright');
    // Wider than tall but short of a desk's width.
    expect(deskShapeFor(tablet(860, 700))).toBe('upright');
  });
});

describe('a phone lying down', () => {
  // iPhone SE, 17 Pro, 17 Pro Max, and a narrow Android.
  const phones = [
    [667, 375],
    [874, 402],
    [956, 440],
    [800, 360],
  ] as const;

  it('keeps the tabs, also where it is as wide as a desk', () => {
    for (const [width, height] of phones) {
      expect(isPhoneLying(tablet(width, height))).toBe(true);
      expect(deskShapeFor(tablet(width, height))).toBe('none');
      expect(deskShapeFor(browser(width, height))).toBe('none');
    }
  });

  it('is not a phone standing up, nor a tablet', () => {
    for (const [height, width] of phones) expect(isPhoneLying(tablet(width, height))).toBe(false);
    expect(isPhoneLying(tablet(1133, 744))).toBe(false);
    expect(isPhoneLying(tablet(960, 600))).toBe(false);
    expect(deskShapeFor(tablet(960, 600))).toBe('wide');
  });

  it('is never a computer, however low its window', () => {
    expect(isPhoneLying(web(1200, 400))).toBe(false);
    expect(deskShapeFor(web(1200, 400))).toBe('wide');
  });

  it('is known by its screen, either way it is held', () => {
    for (const [width, height] of phones) {
      expect(isPhoneScreen({ width, height })).toBe(true);
      expect(isPhoneScreen({ width: height, height: width })).toBe(true);
    }
    expect(isPhoneScreen({ width: 1133, height: 744 })).toBe(false);
    expect(isPhoneScreen({ width: 600, height: 960 })).toBe(false);
  });
});

describe('hasShelfFor', () => {
  it('starts at 1280 px on the web', () => {
    expect(hasShelfFor(web(1279))).toBe(false);
    expect(hasShelfFor(web(1280))).toBe(true);
  });

  it('starts at 1340 px on a tablet lying down, never standing up', () => {
    expect(hasShelfFor(tablet(1210, 834))).toBe(false);
    expect(hasShelfFor(tablet(1366, 1024))).toBe(true);
    expect(hasShelfFor(tablet(1024, 1366))).toBe(false);
  });
});
