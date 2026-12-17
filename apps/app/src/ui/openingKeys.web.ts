import { useOpening } from '@/state/opening';

/**
 * Keys wait for the opening too: the space bar would start a solve under it,
 * and Enter press a button nobody sees. Listens from the moment the file is
 * loaded, before any screen, so it hears a key first. What the browser does
 * with its own shortcuts isn't touched.
 */
if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (event) => {
      if (!useOpening.getState().showing) return;
      event.stopImmediatePropagation();
      if (event.key === ' ' || event.key === 'Enter') event.preventDefault();
    },
    { capture: true },
  );
}
