import { useState } from 'react';
import type { NativeSyntheticEvent, TargetedEvent } from 'react-native';

import { isKeyboardNavigating } from '@/ui/keyboardNavigation';

/**
 * When a control's hover label shows: while the pointer is over it, or while
 * it has keyboard focus. Not for the focus a click leaves behind, which would
 * keep the label up after the pointer left. Spread `handlers` on the
 * Pressable; call `hide()` when pressing moves or covers the control.
 */
export function useTooltipTrigger() {
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  return {
    shown: hovered || keyboardFocus,
    hide: () => {
      setHovered(false);
      setKeyboardFocus(false);
    },
    handlers: {
      onHoverIn: () => setHovered(true),
      onHoverOut: () => setHovered(false),
      onFocus: (event: NativeSyntheticEvent<TargetedEvent>) => {
        const target = event.nativeEvent.target as unknown as HTMLElement | null;
        setKeyboardFocus(isKeyboardNavigating() && !!target?.matches?.(':focus-visible'));
      },
      onBlur: () => setKeyboardFocus(false),
    },
  };
}
