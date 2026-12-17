import { useEffect, useState } from 'react';

/** About a screenful, and how many more with each frame. */
const FIRST = 14;
const MORE = 10;

/** How many rows of a long list to draw by now: they come a few at a time, so none holds the screen. */
export function useGradually(count: number): number {
  const [shown, setShown] = useState(FIRST);
  useEffect(() => {
    if (shown >= count) return;
    const frame = requestAnimationFrame(() => setShown((previous) => previous + MORE));
    return () => cancelAnimationFrame(frame);
  }, [shown, count]);
  return Math.min(shown, count);
}
