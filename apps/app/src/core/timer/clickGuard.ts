/**
 * Once a finger leaves the screen, a browser follows the touch with the
 * mouse's events and a click, aimed at whatever is under the point by then.
 * The touch that stops a solve has lifted the layer over the screen by the
 * time they come, so they pressed the button underneath: a tab of the dock,
 * the header, the session's name, the cube, End in a training. A touch that
 * lands while a solve is under way is the timer's, all of it: this tells what
 * the browser made of it, so it goes nowhere.
 *
 * With a mouse the same holds, and costs nothing: its events come at once.
 */

/** How long after the timer's touch its click can still come (more where taps wait for a double tap). */
export const CLICK_AFTER_TOUCH_MS = 800;

export type MouseEventType = 'mousedown' | 'mouseup' | 'click';

export function createClickGuard(windowMs = CLICK_AFTER_TOUCH_MS) {
  /** Until when the mouse's events are the timer's touch: Infinity while it's down, -Infinity for none. */
  let until = Number.NEGATIVE_INFINITY;
  return {
    /** A pointer came down; `underWay` when a solve was (it's the timer's). */
    down(underWay: boolean) {
      // A new touch: what the browser made of an earlier one has come, or never will.
      until = underWay ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    },
    /** A pointer came up, or the browser took it over (a scroll). */
    up(at: number) {
      if (until === Number.POSITIVE_INFINITY) until = at + windowMs;
    },
    /** Whether a mouse event is the browser's for the timer's touch: then it goes nowhere. */
    swallows(type: MouseEventType, at: number): boolean {
      if (at > until) return false;
      // The click is the last of them: what comes after is someone's own.
      if (type === 'click') until = Number.NEGATIVE_INFINITY;
      return true;
    },
  };
}
