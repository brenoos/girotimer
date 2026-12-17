import type { ReactNode } from 'react';

import { OverlayFrame } from './OverlayFrame';

/** Web: every modal route is a transparent modal in a frame of its own (OverlayFrame). */
export function Overlay({
  title,
  children,
}: {
  title?: string;
  framed?: boolean;
  children: ReactNode;
}) {
  return <OverlayFrame title={title}>{children}</OverlayFrame>;
}
