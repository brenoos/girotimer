import { describe, expect, it } from 'vitest';

import { shortcutsFor, worksTyping } from './shortcuts';

const keys = (window: { desk: boolean; shelf: boolean }) =>
  shortcutsFor(window).map((shortcut) => shortcut.key);

describe('shortcutsFor', () => {
  it('lists every key on a wide desk, each once', () => {
    expect(keys({ desk: true, shelf: true })).toEqual(['2', 'D', '⌫', 'Z', '<', '>']);
  });

  it('leaves out the sessions column where there is none', () => {
    expect(keys({ desk: true, shelf: false })).toEqual(['2', 'D', '⌫', 'Z', '>']);
  });

  it('leaves out every desk key in a narrow window', () => {
    expect(keys({ desk: false, shelf: false })).toEqual(['2', 'D', '⌫', 'Z']);
  });
});

describe('worksTyping', () => {
  it('leaves only the zen key', () => {
    const working = shortcutsFor({ desk: true, shelf: true }).filter(({ id }) => worksTyping(id));
    expect(working).toEqual([{ id: 'zen', key: 'Z' }]);
  });
});
