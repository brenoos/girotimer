import { createContext, use } from 'react';

/**
 * Closes the overlay a modal route sits in: plays the panel's exit, then runs
 * `then` (which navigates away). Without an overlay (native, where the system
 * animates the sheet) it runs `then` right away.
 */
export type OverlayLeave = (then: () => void) => void;

export const OverlayLeaveContext = createContext<OverlayLeave>((then) => then());

export function useOverlayLeave(): OverlayLeave {
  return use(OverlayLeaveContext);
}

/**
 * Whether the overlay's entrance is over. Web only waits: focusing a field
 * while the panel still slides in makes the browser scroll the page to show
 * it, which swallows the slide. Native (no overlay) is always entered.
 */
export const OverlayEnteredContext = createContext(true);

export function useOverlayEntered(): boolean {
  return use(OverlayEnteredContext);
}

/**
 * Where the overlay's frame puts the route: a column on the right (`side`), a
 * sheet from the bottom (`sheet`), or no frame of ours (`null`: the system's
 * sheet on a phone or a tablet standing up). A side column runs under the
 * status bar, so the page keeps its inset.
 */
export const OverlayPlaceContext = createContext<'side' | 'sheet' | null>(null);

export function useOverlayPlace(): 'side' | 'sheet' | null {
  return use(OverlayPlaceContext);
}
