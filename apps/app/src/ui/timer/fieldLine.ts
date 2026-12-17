import { Platform } from 'react-native';

/** Manrope's own line, over its size. */
const FONT_LINE_EMS = 1.366;

/**
 * The line of a number drawn in a field (`TimerDigits`). iOS draws a field's
 * text too high in a line lower than the font's own: there the line is the
 * font's, and the margins give back what it is over the one laid out.
 */
export function fieldLine({ fontSize, lineHeight }: { fontSize: number; lineHeight: number }) {
  if (Platform.OS !== 'ios') return { lineHeight, marginVertical: 0 };
  const line = Math.round(fontSize * FONT_LINE_EMS);
  return { lineHeight: line, marginVertical: (lineHeight - line) / 2 };
}
