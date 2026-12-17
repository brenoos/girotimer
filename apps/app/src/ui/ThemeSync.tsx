import { useEffect, useLayoutEffect, useRef } from 'react';
import { Appearance, Platform } from 'react-native';
import { UnistylesRuntime, useUnistyles } from 'react-native-unistyles';

import { usePreferences } from '@/state/preferences';

import { setLaunchTheme } from './launchTheme';
import { stickers, type StickerColor } from './tokens';

/** How long colors take to settle after a session or theme change (web). */
const RECOLOR_MS = 320;
let recolorTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Web: for a moment, every color on the page transitions instead of jumping
 * (see `.giro-recolor` in public/index.html), so a new session color or
 * theme washes over the app. Native switches at once.
 */
function recolor() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--giro-recolor', `${RECOLOR_MS}ms`);
  root.classList.add('giro-recolor');
  // Apply the class now, on its own: arriving in the same style update as the
  // new colors, it wouldn't start the transitions.
  void root.offsetWidth;
  clearTimeout(recolorTimer);
  recolorTimer = setTimeout(() => root.classList.remove('giro-recolor'), RECOLOR_MS + 120);
}

/**
 * Keeps Unistyles in step with the theme preference and the active session's
 * sticker color. Renders nothing; style updates happen in the native layer.
 */
export function ThemeSync({ accent }: { accent: StickerColor }) {
  const preference = usePreferences((store) => store.theme);
  const { theme } = useUnistyles();

  // Before the browser restyles: the class must be on the page when the new
  // colors land, or they jump. Not on the first render.
  const started = useRef(false);
  useLayoutEffect(() => {
    if (!started.current) {
      started.current = true;
      return;
    }
    recolor();
  }, [accent, preference]);

  // Web: the page around the app follows the theme in use (system or chosen):
  // scrollbars and form controls via color-scheme, the background behind the
  // app, and the keyboard focus ring in the ink color (see public/index.html).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = document.documentElement;
    root.style.colorScheme = theme.scheme;
    root.style.setProperty('--giro-focus', theme.colors.ink);
    root.style.setProperty('--giro-scrollbar', theme.colors.graphite);
    document.body.style.backgroundColor = theme.colors.paper;
  }, [theme.scheme, theme.colors.ink, theme.colors.graphite, theme.colors.paper]);

  // Web: what theme.js sets before the app loads, kept in step with the choice.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (preference === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = preference;
  }, [preference]);

  useEffect(() => {
    if (preference === 'system') {
      if (!UnistylesRuntime.hasAdaptiveThemes) UnistylesRuntime.setAdaptiveThemes(true);
    } else {
      if (UnistylesRuntime.hasAdaptiveThemes) UnistylesRuntime.setAdaptiveThemes(false);
      UnistylesRuntime.setTheme(preference);
    }
    // Native only: also override the system appearance so keyboards, alerts
    // and the status bar follow the in-app choice.
    if (Platform.OS !== 'web') {
      Appearance.setColorScheme(preference === 'system' ? 'unspecified' : preference);
      setLaunchTheme(preference);
    }
  }, [preference]);

  useEffect(() => {
    for (const scheme of ['light', 'dark'] as const) {
      UnistylesRuntime.updateTheme(scheme, (theme) => ({
        ...theme,
        accent: stickers[scheme][accent],
      }));
    }
  }, [accent]);

  return null;
}
