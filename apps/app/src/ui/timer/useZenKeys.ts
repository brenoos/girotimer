import { useIsFocused } from 'expo-router';
import { useEffect, useLayoutEffect } from 'react';
import { BackHandler, Platform } from 'react-native';

import { useFocusMode } from '@/state/focus';
import { usePreferences } from '@/state/preferences';
import { useZen } from '@/state/zen';
import { hasLayer } from '@/ui/components/layers';

import { TIME_ENTRY_ID } from './timeEntryFocus';

/**
 * Zen mode from the keyboard: Z goes in and comes back, Escape comes back
 * (Escape always, even with the shortcuts turned off).
 * Android's back button comes back too, and so does anything that takes the
 * timer off the screen, so nobody is left without the tabs.
 *
 * Call it before the timer's own keys: during a solve they are the timer's,
 * and this has to see the solve before they end it.
 */
export function useZenKeys() {
  const screenFocused = useIsFocused();
  const active = useZen((store) => store.active);

  useEffect(() => {
    if (Platform.OS !== 'web' || !screenFocused) return;
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (event.defaultPrevented) return;
      if (useFocusMode.getState().active || hasLayer()) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const field =
        target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      // A time has no letters, so in its field Z is still the key. Escape first
      // clears what is in it (see timeEntryFocus.web.ts).
      if (field && target.id !== TIME_ENTRY_ID) return;
      const zen = useZen.getState();
      if (event.code === 'KeyZ' && usePreferences.getState().keyboardShortcuts) {
        // The character must not reach the field.
        event.preventDefault();
        zen.toggle();
      } else if (
        event.key === 'Escape' &&
        zen.active &&
        !(target as HTMLInputElement | null)?.value
      ) {
        event.preventDefault();
        zen.leave();
      }
    };
    window.addEventListener('keydown', down, { capture: true });
    return () => window.removeEventListener('keydown', down, { capture: true });
  }, [screenFocused]);

  useEffect(() => {
    if (!active || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      useZen.getState().leave();
      return true;
    });
    return () => subscription.remove();
  }, [active]);

  // In the layout phase: when turning a small tablet changes this timer for the
  // desk's, it leaves before `useZenByTurning` lies the new one down.
  useLayoutEffect(() => {
    if (!screenFocused) return;
    return () => useZen.getState().leave();
  }, [screenFocused]);
}
