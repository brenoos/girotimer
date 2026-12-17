import { describe, expect, it } from 'vitest';

import { suggestedColor } from './color';

const colors = ['white', 'yellow', 'red', 'orange', 'blue', 'green'] as const;

describe('suggestedColor', () => {
  it('takes the first color no session has', () => {
    expect(suggestedColor(colors, [])).toBe('white');
    expect(suggestedColor(colors, ['blue'])).toBe('white');
    expect(suggestedColor(colors, ['blue', 'white', 'yellow'])).toBe('red');
  });

  it('with every color taken, takes the one fewest sessions have', () => {
    expect(suggestedColor(colors, [...colors, 'white', 'yellow', 'orange'])).toBe('red');
    expect(suggestedColor(colors, [...colors])).toBe('white');
  });
});
