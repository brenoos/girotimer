import { describe, expect, it } from 'vitest';

import { formatDuration, formatMean, formatSolve, parseTimeInput } from './time';

describe('formatDuration', () => {
  it('formats sub-minute times with two decimals', () => {
    expect(formatDuration(0)).toBe('0.00');
    expect(formatDuration(9870)).toBe('9.87');
    expect(formatDuration(59400)).toBe('59.40');
  });

  it('adds minutes and hours when needed', () => {
    expect(formatDuration(60180)).toBe('1:00.18');
    expect(formatDuration(107260)).toBe('1:47.26');
    expect(formatDuration(3723450)).toBe('1:02:03.45');
  });

  it('truncates instead of rounding', () => {
    expect(formatDuration(37479)).toBe('37.47');
    expect(formatDuration(59999)).toBe('59.99');
  });

  it('supports three decimals', () => {
    expect(formatDuration(37479, 3)).toBe('37.479');
    expect(formatDuration(60005, 3)).toBe('1:00.005');
  });

  it('returns a dash for invalid input', () => {
    expect(formatDuration(Number.NaN)).toBe('–');
    expect(formatDuration(-1)).toBe('–');
  });
});

describe('formatSolve', () => {
  it('applies penalties', () => {
    expect(formatSolve(39180, 'none')).toBe('39.18');
    expect(formatSolve(39180, 'plus2')).toBe('41.18+');
    expect(formatSolve(39180, 'dnf')).toBe('DNF');
  });
});

describe('parseTimeInput', () => {
  it('reads times with separators', () => {
    expect(parseTimeInput('12.34')).toBe(12_340);
    expect(parseTimeInput(' 12,345 ')).toBe(12_345);
    expect(parseTimeInput('9.8')).toBe(9_800);
    expect(parseTimeInput('1:02.34')).toBe(62_340);
    expect(parseTimeInput('1:02')).toBe(62_000);
    expect(parseTimeInput('75')).toBe(750);
  });

  it('reads digits like csTimer', () => {
    expect(parseTimeInput('1234')).toBe(12_340);
    expect(parseTimeInput('10234')).toBe(62_340);
    expect(parseTimeInput('5')).toBe(50);
  });

  it('reads the same without any punctuation', () => {
    expect(parseTimeInput('56')).toBe(560);
    expect(parseTimeInput('645')).toBe(6_450);
    expect(parseTimeInput('12344')).toBe(83_440);
    expect(parseTimeInput('0.56')).toBe(560);
    expect(parseTimeInput('6.45')).toBe(6_450);
    expect(parseTimeInput('1:23.44')).toBe(83_440);
  });

  it('does without a colon, which number keyboards lack', () => {
    expect(parseTimeInput('1.23.44')).toBe(83_440);
    expect(parseTimeInput('1,23,44')).toBe(83_440);
    expect(parseTimeInput('1:23,44')).toBe(83_440);
    expect(parseTimeInput('1.02.03.45')).toBe(3_723_450);
  });

  it('reads hours', () => {
    expect(parseTimeInput('1:02:03.45')).toBe(3_723_450);
    expect(parseTimeInput('1:02:03')).toBe(3_723_000);
    expect(parseTimeInput('1020345')).toBe(3_723_450);
    expect(parseTimeInput('23595999')).toBe(86_399_990);
  });

  it('reads back what the app writes', () => {
    for (const ms of [10, 560, 9_870, 59_990, 60_000, 83_440, 3_599_990, 3_723_450]) {
      expect(parseTimeInput(formatDuration(ms))).toBe(ms);
      expect(parseTimeInput(formatDuration(ms, 3))).toBe(ms);
    }
  });

  it('refuses what is over a minute or an hour, or a day', () => {
    expect(parseTimeInput('1:60.00')).toBeNull();
    expect(parseTimeInput('16000')).toBeNull();
    expect(parseTimeInput('1:60:00')).toBeNull();
    expect(parseTimeInput('1600000')).toBeNull();
    expect(parseTimeInput('24:00:00')).toBeNull();
    expect(parseTimeInput('24000000')).toBeNull();
    expect(parseTimeInput('999999999999')).toBeNull();
  });

  it('refuses half a time', () => {
    expect(parseTimeInput('.')).toBeNull();
    expect(parseTimeInput('12.')).toBeNull();
    expect(parseTimeInput('.5')).toBeNull();
    expect(parseTimeInput('1:')).toBeNull();
    expect(parseTimeInput('1::2')).toBeNull();
    expect(parseTimeInput('1:2:3:4')).toBeNull();
    expect(parseTimeInput('12.3456')).toBeNull();
  });

  it('refuses anything else', () => {
    expect(parseTimeInput('')).toBeNull();
    expect(parseTimeInput('abc')).toBeNull();
    expect(parseTimeInput('1:75.00')).toBeNull();
    expect(parseTimeInput('17000')).toBeNull();
    expect(parseTimeInput('0.00')).toBeNull();
    expect(parseTimeInput('-3')).toBeNull();
  });
});

describe('formatMean', () => {
  it('cuts a mean of one time, as the time itself, and rounds the others', () => {
    expect(formatMean(1266, 1)).toBe('1.26');
    expect(formatMean(1266, 2)).toBe('1.27');
    expect(formatMean(null, 0)).toBe('–');
  });
});
