import { describe, expect, it } from 'vitest';

import { space, type } from '../../ui/tokens';

import { LOCKUP, lockupGeometry, seatTravel } from './lockup';

describe('lockup', () => {
  it('is the top of the shelf: its title and its gap', () => {
    expect(LOCKUP.gap).toBe(space.sm);
    expect(LOCKUP.fontSize).toBe(type.title.fontSize);
    expect(LOCKUP.letterSpacing).toBe(type.title.letterSpacing);
    expect(LOCKUP.mark).toBe(type.title.lineHeight);
  });

  it('ends centered where the mark was', () => {
    const { width, nameLeft, nameWidth, markShift } = lockupGeometry(120, 72);
    const markLeft = 60 - markShift - 36;
    expect((markLeft + nameLeft + nameWidth) / 2).toBeCloseTo(60);
    expect(nameLeft + nameWidth - markLeft).toBeCloseTo(width);
  });

  it('keeps the name at the same distance from the mark as it shrinks', () => {
    const { nameLeft, markShift, markScale, edgeShift } = lockupGeometry(120, 72);
    const distances = [0, 0.3, 0.7, 1].map((moved) => {
      const side = 120 * (1 - (1 - markScale) * moved);
      const rightEdge = 60 - markShift * moved + side / 2;
      return nameLeft + edgeShift * (1 - moved) - rightEdge;
    });
    for (const distance of distances) expect(distance).toBeCloseTo((8 * 72) / 28);
  });

  it('fits the narrowest phone', () => {
    expect(lockupGeometry(120, 72).width).toBeLessThan(320 - 48);
  });

  it('lands with the mark exactly on its seat', () => {
    const lockup = lockupGeometry(120, 72);
    const window = { width: 1440, height: 900 };
    const { x, y, scale } = seatTravel(lockup, { x: 24, y: 28, size: 28 }, window);
    const left = window.width / 2 + x - (lockup.width * scale) / 2;
    const top = window.height / 2 + y - (lockup.height * scale) / 2;
    expect(left).toBeCloseTo(24);
    expect(top).toBeCloseTo(28);
    expect(lockup.height * scale).toBeCloseTo(28);
  });
});
