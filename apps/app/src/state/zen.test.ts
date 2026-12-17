import { beforeEach, describe, expect, it } from 'vitest';

import { useZen } from './zen';

const zen = () => useZen.getState();

describe('zen mode and a tablet that turns', () => {
  beforeEach(() => zen().leave());

  it('comes with lying down and leaves with standing up', () => {
    zen().lieDown();
    expect(zen().active).toBe(true);
    zen().standUp();
    expect(zen().active).toBe(false);
  });

  it('stays when the person had chosen it before', () => {
    zen().enter();
    zen().lieDown();
    zen().standUp();
    expect(zen().active).toBe(true);
  });

  it('leaves the desk alone once the person brought it back', () => {
    zen().lieDown();
    zen().toggle();
    expect(zen().active).toBe(false);
    zen().standUp();
    expect(zen().active).toBe(false);
  });

  it('is the person’s when they went back into it lying down', () => {
    zen().lieDown();
    zen().toggle();
    zen().toggle();
    zen().standUp();
    expect(zen().active).toBe(true);
  });
});
