import type { PressableStateCallbackType } from 'react-native';

/** Pressable state. On web, React Native Web also reports the mouse hovering. */
export type PressState = PressableStateCallbackType & { hovered?: boolean };

/** Pressed, or hovered with a mouse: the same visual feedback for both. */
export function highlighted(state: PressState): boolean {
  return state.pressed || !!state.hovered;
}
