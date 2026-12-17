import { Platform } from 'react-native';
import { FadeIn, FadeInDown, FadeOut, FadeOutDown, ReduceMotion } from 'react-native-reanimated';

import { motion } from './tokens';

/**
 * For animations of opacity and color only. With the system's "reduce motion"
 * on, Reanimated ends every animation at once; fades are what should take the
 * place of movement, so they opt out: `withTiming(1, { duration, ...fading })`.
 */
export const fading = { reduceMotion: ReduceMotion.Never } as const;

/** A bar that comes from below and leaves the same way, or only fades. */
export const barEntering = (reduceMotion: boolean, duration: number) =>
  reduceMotion
    ? FadeIn.duration(duration).reduceMotion(ReduceMotion.Never)
    : FadeInDown.duration(duration);

export const barExiting = (reduceMotion: boolean, duration: number) =>
  reduceMotion
    ? FadeOut.duration(duration).reduceMotion(ReduceMotion.Never)
    : FadeOutDown.duration(duration);

/**
 * Web style of what zen mode faded out: once invisible it can't take the
 * keyboard's focus either, and it's there again as soon as it starts to come
 * back.
 */
export const away = (hidden: boolean) =>
  ({
    visibility: hidden ? 'hidden' : 'visible',
    transitionProperty: 'visibility',
    transitionDuration: hidden ? `${motion.base}ms` : '0ms',
  }) as const;

const native = Platform.OS !== 'web';

/**
 * Whether what fades away with a solve can be touched, as part of its
 * animated style: on iOS and Android it changes on the UI thread with the
 * phase, never waiting for React (busy saving the solve that just ended, it
 * let the first tap on the header be lost). `box` lets touches through to
 * what is under the view itself. On web it's the same thread, so the view
 * keeps the prop (`reachProp`).
 */
export function reach(open: boolean, box = true) {
  'worklet';
  if (!native) return {};
  return { pointerEvents: open ? (box ? 'box-none' : 'auto') : 'none' } as const;
}

/** The prop that goes with `reach`: only on web. */
export const reachProp = (open: boolean, box = true): 'box-none' | 'auto' | 'none' | undefined =>
  native ? undefined : open ? (box ? 'box-none' : 'auto') : 'none';
