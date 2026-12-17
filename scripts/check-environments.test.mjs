import { describe, expect, it } from 'vitest';

import { environmentProblems, readVariables } from './check-environments.mjs';

// Made-up keys, built out of pieces so no file holds something shaped like one.
const key = (/** @type {string} */ name) => ['sb', 'publishable', `${name}0000000000`].join('_');

const production = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://production.supabase.co',
  EXPO_PUBLIC_SUPABASE_KEY: key('production'),
};
const preview = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://development.supabase.co',
  EXPO_PUBLIC_SUPABASE_KEY: key('development'),
};

describe('check-environments', () => {
  it('reads names and values, with or without quotes, and skips the rest', () => {
    expect(
      readVariables(
        '# a comment\nFIRST=one\nexport SECOND="two"\nEMPTY=\n# THIRD=***** (secret)\n',
      ),
    ).toEqual({ FIRST: 'one', SECOND: 'two' });
  });

  it('passes when production has a project of its own', () => {
    expect(environmentProblems(production, preview)).toEqual([]);
  });

  it('passes while preview has no variables yet', () => {
    expect(environmentProblems(production, {})).toEqual([]);
  });

  it('fails when production has no address or no key', () => {
    expect(environmentProblems({}, preview)).toHaveLength(2);
  });

  it('fails when production points to the same project as preview', () => {
    const problems = environmentProblems(
      { ...production, EXPO_PUBLIC_SUPABASE_URL: 'https://development.supabase.co/' },
      preview,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('would use the development project');
  });

  it('fails when production has the key of preview', () => {
    const problems = environmentProblems(
      { ...production, EXPO_PUBLIC_SUPABASE_KEY: preview.EXPO_PUBLIC_SUPABASE_KEY },
      preview,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('has the other project');
  });

  it('fails on a key that is not the public one, and on a local address', () => {
    const secret = ['sb', 'secret', 'production0000000000'].join('_');
    expect(
      environmentProblems({ ...production, EXPO_PUBLIC_SUPABASE_KEY: secret }, preview),
    ).toHaveLength(1);
    expect(
      environmentProblems(
        { ...production, EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' },
        preview,
      ),
    ).toHaveLength(1);
  });

  it('never repeats a value in what it says', () => {
    const problems = environmentProblems(
      { ...preview, EXPO_PUBLIC_SUPABASE_KEY: 'not-a-key' },
      preview,
    );
    expect(problems.join('\n')).not.toMatch(/development\.supabase|not-a-key/);
  });
});
