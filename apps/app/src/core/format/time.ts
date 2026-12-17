export type Penalty = 'none' | 'plus2' | 'dnf';

export type Precision = 2 | 3;

// Declared before its callers: the worklet transform turns these functions
// into constants, which are not hoisted.
function twoDigits(value: number): string {
  'worklet';
  return String(value).padStart(2, '0');
}

/**
 * Formats a duration in milliseconds the way cubers read it:
 * `9.87`, `59.40`, `1:00.18`, `1:02:03.45`.
 * Digits beyond the chosen precision are truncated, not rounded (WCA style).
 */
export function formatDuration(ms: number, precision: Precision = 2): string {
  'worklet';
  if (!Number.isFinite(ms) || ms < 0) return '–';

  const unit = precision === 3 ? 1 : 10;
  const truncated = Math.floor(ms / unit);
  const fraction = truncated % (precision === 3 ? 1000 : 100);
  const totalSeconds = Math.floor(ms / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);

  const fractionText = String(fraction).padStart(precision, '0');
  if (hours > 0) {
    return `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}.${fractionText}`;
  }
  if (minutes > 0) {
    return `${minutes}:${twoDigits(seconds)}.${fractionText}`;
  }
  return `${seconds}.${fractionText}`;
}

/** Formats a single solve including its penalty: `39.18`, `41.18+`, `DNF`. */
export function formatSolve(timeMs: number, penalty: Penalty, precision: Precision = 2): string {
  if (penalty === 'dnf') return 'DNF';
  if (penalty === 'plus2') return `${formatDuration(timeMs + 2000, precision)}+`;
  return formatDuration(timeMs, precision);
}

/**
 * Formats an average or mean. Unlike singles, WCA rounds averages to the
 * nearest unit (regulation 9f2). Infinity is a DNF; null means not enough
 * solves yet.
 */
export function formatAverage(ms: number | null, precision: Precision = 2): string {
  if (ms === null || Number.isNaN(ms)) return '–';
  if (ms === Number.POSITIVE_INFINITY) return 'DNF';
  const unit = precision === 3 ? 1 : 10;
  return formatDuration(Math.round(ms / unit) * unit, precision);
}

/** A mean of this many times; of a single one it is that time, cut as a time is. */
export function formatMean(ms: number | null, count: number, precision: Precision = 2): string {
  return ms !== null && count === 1
    ? formatDuration(Math.round(ms), precision)
    : formatAverage(ms, precision);
}

/** No solve takes a day. */
const LONGEST_TYPED_MS = 24 * 60 * 60 * 1000;

/** Milliseconds, or null when the parts don't make a time: over 59 under a larger unit, or none. */
function typedMs(hours: number, minutes: number, seconds: number, fraction: number): number | null {
  if (hours > 0 && minutes >= 60) return null;
  if ((hours > 0 || minutes > 0) && seconds >= 60) return null;
  const ms = ((hours * 60 + minutes) * 60 + seconds) * 1000 + fraction;
  return ms > 0 && ms < LONGEST_TYPED_MS ? ms : null;
}

/** Only digits, like csTimer: hundredths, seconds, minutes and hours, two by two from the end. */
function splitDigits(input: string) {
  const digits = input.padStart(3, '0');
  return {
    hours: Number(digits.slice(0, -6) || '0'),
    minutes: Number(digits.slice(-6, -4) || '0'),
    seconds: Number(digits.slice(-4, -2)),
    hundredths: digits.slice(-2),
  };
}

/**
 * Reads a time typed by hand, in milliseconds, or null when it isn't one.
 *
 * - Digits only, like csTimer: 56 is 0.56, 645 is 6.45, 12344 is 1:23.44.
 * - With separators, as written: "12.34", "12,34", "1:02.34", "1:02",
 *   "1:02:03.45". A phone's number keyboard has no colon, so points and commas
 *   do for it when there is more than one: "1.23.44" is 1:23.44.
 */
export function parseTimeInput(text: string): number | null {
  const input = text.trim();

  if (/^\d+$/.test(input)) {
    const { hours, minutes, seconds, hundredths } = splitDigits(input);
    // Two digits each, so "17000" can only mean 1:70.00, which isn't a time.
    return typedMs(hours, minutes, seconds, Number(hundredths) * 10);
  }

  // The last point or comma starts the decimals; what comes before separates.
  const match = /^(?:(?:(\d+)[:.,])?(\d+)[:.,])?(\d+)[.,](\d{1,3})$/.exec(input);
  if (match) {
    const [, hours = '0', minutes = '0', seconds = '0', fraction = ''] = match;
    const thousandths = Number(fraction.padEnd(3, '0'));
    return typedMs(Number(hours), Number(minutes), Number(seconds), thousandths);
  }

  // Without decimals only a colon separates: "1:02", "1:02:03".
  const whole = /^(?:(\d+):)?(\d+):(\d+)$/.exec(input);
  if (!whole) return null;
  const [, hours = '0', minutes = '0', seconds = '0'] = whole;
  return typedMs(Number(hours), Number(minutes), Number(seconds), 0);
}
