import { usePathname } from 'expo-router';
import { Dimensions, useWindowDimensions, type ModalProps } from 'react-native';

import { isPhoneScreen } from '@/core/deskShape';

/**
 * Whether what is in front may lie down. A tablet always may; a phone only on
 * the timer: its other screens are lists, made to stand up. The app itself is
 * free to turn (`orientation` in app.json), so each screen says its own.
 */
export function useMayLieDown(): boolean {
  // Read with the window: a phone that folds open has another screen.
  useWindowDimensions();
  const onTimer = usePathname() === '/';
  return onTimer || !isPhoneScreen(Dimensions.get('screen'));
}

const EVERY_WAY: ModalProps['supportedOrientations'] = [
  'portrait',
  'portrait-upside-down',
  'landscape',
];
const STANDING: ModalProps['supportedOrientations'] = ['portrait'];

/** The same for a `Modal`, which iOS asks apart from the screen under it. */
export function useModalOrientations(): ModalProps['supportedOrientations'] {
  return useMayLieDown() ? EVERY_WAY : STANDING;
}
