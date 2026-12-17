import { usePathname } from 'expo-router';
import { useLayoutEffect, useRef } from 'react';
import { Dimensions, Platform, useWindowDimensions } from 'react-native';

import { useZen } from '@/state/zen';

import { useTabletLying } from './shape';

/**
 * A tablet laid down, or opened lying down, goes into zen mode by itself, and
 * stood up comes out of it; the zen button brings the desk at any time. Only
 * turning the tablet counts, not a window that grows beside another app, and
 * only with the timer in front: nothing folds away from who is reading the
 * cases or the settings.
 *
 * `settled` is false while the layout still has to change for the window (a
 * solve is under way): the timer that leaves takes zen mode with it, so the
 * turn counts once the one that stays is there.
 */
export function useZenByTurning(settled: boolean) {
  useWindowDimensions();
  const { width, height } = Dimensions.get('screen');
  const lying = width > height;
  const desk = useTabletLying();
  const timerInFront = /^\/(history|stats|sessions)?$/.test(usePathname());
  /** How the tablet was held when this last looked; null before the first time. */
  const held = useRef<boolean | null>(null);

  useLayoutEffect(() => {
    if (Platform.OS === 'web' || !settled || held.current === lying) return;
    held.current = lying;
    const { lieDown, standUp } = useZen.getState();
    if (!lying) standUp();
    else if (desk && timerInFront) lieDown();
  }, [settled, lying, desk, timerInFront]);
}
