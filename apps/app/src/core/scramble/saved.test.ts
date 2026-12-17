import { describe, expect, it } from 'vitest';

import { readSavedScramble, writeSavedScramble } from './saved';

describe('the scramble saved for the next opening', () => {
  it('comes back as it was saved', () => {
    expect(readSavedScramble(writeSavedScramble('333', "R U R' U2"), '333')).toBe("R U R' U2");
  });

  it('serves only its own puzzle', () => {
    expect(readSavedScramble(writeSavedScramble('222', 'R U F'), '333')).toBeNull();
  });

  it('is ignored when missing, taken or broken', () => {
    for (const raw of [
      null,
      '',
      '{',
      'null',
      '"R U"',
      '{"puzzle":"333"}',
      '{"puzzle":"333","scramble":7}',
      '{"puzzle":"333","scramble":"  "}',
      '{"puzzle":"toString","scramble":"R U"}',
    ])
      expect(readSavedScramble(raw, '333')).toBeNull();
  });
});
