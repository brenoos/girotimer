import { describe, expect, it } from 'vitest';

import { isAppleTouchDevice } from './browser';

const mac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('isAppleTouchDevice', () => {
  it('knows Chrome on an iPhone, which is Safari underneath', () => {
    const userAgent =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1';
    expect(isAppleTouchDevice({ userAgent, platform: 'iPhone', maxTouchPoints: 5 })).toBe(true);
  });

  it('knows an iPad, which says it is a Mac', () => {
    expect(isAppleTouchDevice({ userAgent: mac, platform: 'MacIntel', maxTouchPoints: 5 })).toBe(
      true,
    );
  });

  it('leaves a Mac alone', () => {
    expect(isAppleTouchDevice({ userAgent: mac, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(
      false,
    );
  });

  it('leaves Android alone', () => {
    const userAgent =
      'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
    expect(isAppleTouchDevice({ userAgent, platform: 'Linux armv81', maxTouchPoints: 5 })).toBe(
      false,
    );
  });
});
