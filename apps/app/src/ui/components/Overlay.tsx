import type { ReactNode } from 'react';

import { OverlayFrame } from './OverlayFrame';

/**
 * Native: modal routes are presented by the system (a page sheet on iOS), so
 * the frame adds nothing; on a tablet lying down they are transparent modals
 * that open as a column on the right (`framed`, see OverlayFrame.tsx).
 */
export function Overlay({
  title,
  framed = false,
  children,
}: {
  title?: string;
  framed?: boolean;
  children: ReactNode;
}) {
  return framed ? <OverlayFrame title={title}>{children}</OverlayFrame> : <>{children}</>;
}
