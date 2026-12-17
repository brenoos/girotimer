/**
 * A computer (fine pointer that can hover), where the space bar drives the
 * timer, as opposed to a phone or tablet browser. Read once: the web export
 * renders on the client only.
 */
export const hasKeyboard =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;
