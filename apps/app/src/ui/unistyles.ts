import { StyleSheet } from 'react-native-unistyles';

import { usePreferences } from '@/state/preferences';

import {
  fonts,
  motion,
  palettes,
  radius,
  size,
  space,
  stickers,
  type,
  BAD,
  GOOD,
  type Scheme,
} from './tokens';

/**
 * Unistyles themes. Each theme carries the palette, the sticker colors, the
 * colors of good and bad times, and the active session's color (its dot only), which is
 * swapped at runtime with `UnistylesRuntime.updateTheme` (see ThemeSync), so
 * styles follow the session without React re-renders.
 */
function makeTheme(scheme: Scheme) {
  return {
    scheme,
    colors: palettes[scheme],
    stickers: stickers[scheme],
    accent: stickers[scheme].blue,
    good: stickers[scheme][GOOD],
    bad: stickers[scheme][BAD],
    space,
    radius,
    size,
    fonts,
    type,
    motion,
  };
}

export const appThemes = {
  light: makeTheme('light'),
  dark: makeTheme('dark'),
};

export const breakpoints = {
  xs: 0,
  sm: 380,
  md: 700,
  lg: 1024,
  /** Wide desktop: the desk's stage has room for the largest number. */
  xl: 1600,
};

type AppThemes = typeof appThemes;
type AppBreakpoints = typeof breakpoints;
export type AppTheme = AppThemes['light'];

// Empty interfaces are how Unistyles' declaration merging works.
/* eslint-disable @typescript-eslint/no-empty-object-type */
declare module 'react-native-unistyles' {
  export interface UnistylesThemes extends AppThemes {}
  export interface UnistylesBreakpoints extends AppBreakpoints {}
}
/* eslint-enable @typescript-eslint/no-empty-object-type */

// Read synchronously so the first frame already uses the saved choice.
// `adaptiveThemes` and `initialTheme` can't be set together.
const savedTheme = usePreferences.getState().theme;

StyleSheet.configure({
  themes: appThemes,
  breakpoints,
  settings:
    savedTheme === 'system'
      ? { adaptiveThemes: true, nativeBreakpointsMode: 'points' }
      : { initialTheme: savedTheme, nativeBreakpointsMode: 'points' },
});
