import { describe, expect, it } from 'vitest';

import { CLICK_AFTER_TOUCH_MS, createClickGuard } from './clickGuard';

describe('createClickGuard', () => {
  it('swallows what the browser makes of the touch that stops a solve', () => {
    const guard = createClickGuard();
    guard.down(true);
    guard.up(1_000);
    expect(guard.swallows('mousedown', 1_010)).toBe(true);
    expect(guard.swallows('mouseup', 1_010)).toBe(true);
    expect(guard.swallows('click', 1_020)).toBe(true);
  });

  it('swallows a mouse’s own events while it is down and as it comes up', () => {
    const guard = createClickGuard();
    guard.down(true);
    expect(guard.swallows('mousedown', 5)).toBe(true);
    guard.up(90);
    expect(guard.swallows('mouseup', 90)).toBe(true);
    expect(guard.swallows('click', 91)).toBe(true);
  });

  it('lets everything through once the click has come', () => {
    const guard = createClickGuard();
    guard.down(true);
    guard.up(1_000);
    guard.swallows('click', 1_010);
    expect(guard.swallows('mousedown', 1_100)).toBe(false);
    expect(guard.swallows('click', 1_120)).toBe(false);
  });

  it('waits only so long for a click that may never come (the finger moved)', () => {
    const guard = createClickGuard();
    guard.down(true);
    guard.up(1_000);
    expect(guard.swallows('click', 1_000 + CLICK_AFTER_TOUCH_MS)).toBe(true);
    const late = createClickGuard();
    late.down(true);
    late.up(1_000);
    expect(late.swallows('click', 1_001 + CLICK_AFTER_TOUCH_MS)).toBe(false);
  });

  it('never touches a tap made while nothing is under way', () => {
    const guard = createClickGuard();
    guard.down(false);
    expect(guard.swallows('mousedown', 0)).toBe(false);
    guard.up(10);
    expect(guard.swallows('click', 20)).toBe(false);
  });

  it('forgets the last solve’s touch when a new one lands, click or no click', () => {
    const guard = createClickGuard();
    guard.down(true);
    guard.up(1_000);
    // The finger slid: no click came. The next tap, on a button, is meant.
    guard.down(false);
    guard.up(1_200);
    expect(guard.swallows('click', 1_210)).toBe(false);
  });

  it('keeps a second finger’s touch the timer’s until the first comes up', () => {
    const guard = createClickGuard();
    guard.down(true);
    guard.down(true);
    guard.up(2_000);
    guard.up(2_050);
    // Counted from the first finger to leave.
    expect(guard.swallows('click', 2_000 + CLICK_AFTER_TOUCH_MS)).toBe(true);
  });
});
