import { describe, expect, it } from 'vitest';

import { suggestedName } from './name';

describe('suggestedName', () => {
  it('is the puzzle when no session has its name', () => {
    expect(suggestedName('3x3', ['Main', 'OH'])).toBe('3x3');
  });

  it('takes the first number free after it', () => {
    expect(suggestedName('3x3', ['3x3', '3x3 2', '3x3 4'])).toBe('3x3 3');
  });

  it('reads names as people do, trimmed and whatever the case', () => {
    expect(suggestedName('Pyraminx', [' pyraminx '])).toBe('Pyraminx 2');
  });
});
