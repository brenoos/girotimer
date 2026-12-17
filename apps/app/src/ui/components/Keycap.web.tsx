import type { ReactNode } from 'react';
import { useUnistyles } from 'react-native-unistyles';

import { fonts, radius } from '../tokens';

/**
 * A key to press, inside a line of text: a real <kbd>, drawn as a small
 * keycap (a slightly deeper bottom edge, like the key's side). It's a DOM
 * element, so it takes its theme values as plain inline styles.
 */
export function Keycap({ children }: { children?: ReactNode }) {
  const { theme } = useUnistyles();
  return (
    <kbd
      style={{
        display: 'inline-block',
        margin: '0 2px',
        padding: '0 7px',
        minWidth: 20,
        fontFamily: fonts.semibold,
        fontSize: 12,
        lineHeight: '18px',
        textAlign: 'center',
        color: theme.colors.ink,
        backgroundColor: theme.colors.surface,
        // Longhands only: React warns when a shorthand (`border`) and its
        // parts change together on a re-render, such as a theme change.
        borderStyle: 'solid',
        borderColor: theme.colors.rule,
        borderTopWidth: 1,
        borderRightWidth: 1,
        borderLeftWidth: 1,
        borderBottomWidth: 2,
        borderRadius: radius.sm,
      }}
    >
      {children}
    </kbd>
  );
}
