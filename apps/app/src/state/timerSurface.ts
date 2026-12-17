import type { useManualGesture } from 'react-native-gesture-handler';
import { create } from 'zustand';

/** Who draws the layer: the tabs (over the timer and the dock) or the training page. */
export type SurfaceHost = 'tabs' | 'drill';

type Surface = { host: SurfaceHost; gesture: ReturnType<typeof useManualGesture> };

/**
 * While a solve is under way the whole screen is the timer's, not only the
 * area around the number: what faded away (header, scramble, averages, the
 * dock) still takes room and would swallow the touch that stops it. The timer
 * that is timing puts its gesture here, and `TimerSurface` lays it over the
 * whole screen of its host.
 */
export const useTimerSurface = create<{ surface: Surface | null }>(() => ({ surface: null }));
