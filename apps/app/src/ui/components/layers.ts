import { useEffect } from 'react';

/** Sheets and menus open over a screen right now. */
let open = 0;

/**
 * Counts a sheet or a menu while it's open. React Native Web closes a modal
 * when Escape is released, while the page under it acts on the press: the
 * count is how what's under knows the key isn't for it.
 */
export function useLayer(visible: boolean) {
  useEffect(() => {
    if (!visible) return;
    open += 1;
    return () => {
      open -= 1;
    };
  }, [visible]);
}

export const hasLayer = () => open > 0;
