import { useEffect, useRef, type RefObject } from 'react';

import { hasLayer } from '@/ui/components/layers';
import { hasKeyboard } from '@/ui/keyboard';
import { isKeyboardNavigating } from '@/ui/keyboardNavigation';

/** The field where times are typed, for the keys that must reach it or pass it. */
export const TIME_ENTRY_ID = 'giro-time-entry';

const isField = (element: Element | null) =>
  element instanceof HTMLElement &&
  (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName));

/**
 * On a computer the field always has the focus while its screen is in front:
 * from the start, after a click anywhere, once a sheet or a panel closes, and
 * coming back to the window. It never takes it from another field, from a
 * sheet or a panel, or from someone moving with Tab; a digit typed then still
 * lands in it. Escape clears it.
 */
export function useTimeEntryFocus(
  input: RefObject<{ focus: () => void } | null>,
  active: boolean,
  clear: () => void,
) {
  const latest = useRef(clear);
  useEffect(() => {
    latest.current = clear;
  });

  useEffect(() => {
    if (!active || !hasKeyboard) return;
    const take = () => {
      if (!hasLayer() && !isField(document.activeElement)) input.current?.focus();
    };
    // Once what was clicked has had its turn.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!isKeyboardNavigating()) take();
      }, 0);
    };
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // The character itself then goes to the field that just got the focus.
      if (/^[\d.,:]$/.test(event.key)) take();
      else if (event.key === 'Escape' && event.target instanceof HTMLInputElement) {
        if (event.target.id !== TIME_ENTRY_ID || !event.target.value) return;
        // Spent here: it doesn't also leave zen mode.
        event.preventDefault();
        latest.current();
      }
    };
    soon();
    window.addEventListener('pointerup', soon);
    window.addEventListener('focus', soon);
    document.addEventListener('focusin', soon);
    document.addEventListener('focusout', soon);
    window.addEventListener('keydown', down, { capture: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerup', soon);
      window.removeEventListener('focus', soon);
      document.removeEventListener('focusin', soon);
      document.removeEventListener('focusout', soon);
      window.removeEventListener('keydown', down, { capture: true });
    };
  }, [input, active]);
}
