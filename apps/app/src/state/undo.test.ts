import { beforeEach, describe, expect, it } from 'vitest';

import { useUndo } from './undo';

const undo = () => useUndo.getState();
const nothing = () => {};

describe('work said in the undo bar', () => {
  beforeEach(() => undo().dismiss());

  it('takes the bar on screen, which says it in place', () => {
    undo().show('130000 solves deleted', nothing);
    const shown = undo().notice!;
    // Undo pressed: the work starts, then the notice it came from is dismissed.
    const working = undo().work('Restoring 130000 solves…');
    undo().dismiss(shown.id);
    expect(undo().notice).toMatchObject({
      id: working,
      bar: shown.bar,
      message: 'Restoring 130000 solves…',
      working: true,
    });
  });

  it('has a bar of its own with nothing on screen', () => {
    const working = undo().work('Deleting 130000 solves…');
    expect(undo().notice).toMatchObject({ id: working, bar: working });
  });

  it('leaves the bar to what it says once it ends', () => {
    const working = undo().work('Deleting 130000 solves…');
    undo().dismiss(working);
    undo().show('130000 solves deleted', nothing);
    const shown = undo().notice!;
    expect(shown.bar).toBe(shown.id);
    expect(shown.bar).not.toBe(working);
  });
});
