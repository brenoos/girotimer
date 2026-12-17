import type { ReactNode } from 'react';

import { Text } from './Text';

/** A key to press, inside a line of text. Native has no keyboard hints; see Keycap.web.tsx. */
export function Keycap({ children }: { children?: ReactNode }) {
  return <Text variant="caption">{children}</Text>;
}
