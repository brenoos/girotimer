import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { usePreferences } from '@/state/preferences';
import { hasLayer } from '@/ui/components/layers';

/** Without `remove`, its keys do nothing. */
type Actions = { plusTwo: () => void; dnf: () => void; remove?: () => void };

/**
 * Keys for the last solve on a computer, like its buttons under the number:
 * 2 toggles +2, D toggles DNF, Backspace or Delete removes it (with undo).
 * Plain keys, like Space: with modifiers they'd clash with the browser
 * (Alt+D opens the address bar on Windows, Ctrl/⌘+digit switches tabs).
 * Off when turned off, while typing, while timing (and for the key that stops
 * the time, which the timer keeps), without a solve to act on
 * (none made yet, or the last one deleted), and when the timer isn't the
 * screen in front.
 */
export function useSolveShortcuts(enabled: boolean, actions: Actions) {
  const screenFocused = useIsFocused();
  const turnedOn = usePreferences((store) => store.keyboardShortcuts);
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || !enabled || !turnedOn || !screenFocused) return;
    const down = (event: KeyboardEvent) => {
      // A key something else took (the one that stopped a solve) isn't for the last solve.
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.defaultPrevented)
        return;
      if (hasLayer()) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))
        return;
      if (event.code === 'Digit2' || event.code === 'Numpad2') latest.current.plusTwo();
      else if (event.code === 'KeyD') latest.current.dnf();
      else if (latest.current.remove && (event.key === 'Backspace' || event.key === 'Delete'))
        latest.current.remove();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [enabled, turnedOn, screenFocused]);
}
