import { Platform, useWindowDimensions } from 'react-native';

import { deskShapeFor, hasShelfFor, isPhoneLying, type DeskShape } from '@/core/deskShape';
import { hasKeyboard as computer } from '@/ui/keyboard';

const web = Platform.OS === 'web';

/**
 * The window's layout: tabs, or the desk lying down or standing up (see
 * core/deskShape.ts). It follows the window, so turning a tablet or resizing
 * Split View switches it.
 */
export function useDeskShape(): DeskShape {
  const { width, height } = useWindowDimensions();
  return deskShapeFor({ width, height, web, computer });
}

/** Whether the desk gives the sessions a shelf of their own. */
export function useHasShelf(): boolean {
  const { width, height } = useWindowDimensions();
  return hasShelfFor({ width, height, web, computer });
}

/** A phone lying down: the timer takes the whole screen, as in zen mode. */
export function usePhoneLying(): boolean {
  const { width, height } = useWindowDimensions();
  return isPhoneLying({ width, height, web, computer });
}

/** A tablet's desk lying down. A browser's window is never turned, whatever its width. */
export function useTabletLying(): boolean {
  return useDeskShape() === 'wide' && !web;
}
