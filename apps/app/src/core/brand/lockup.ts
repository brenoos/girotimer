/**
 * The mark with the name beside it, as at the top of the web's shelf. The
 * opening ends on these proportions, drawn larger.
 */
export const LOCKUP = {
  mark: 28,
  gap: 8,
  fontSize: 22,
  letterSpacing: -0.3,
  /** Advance of "Giro" in Manrope Bold at 22, with the letter spacing. */
  nameWidth: 22 * 2.0195 - 4 * 0.3,
} as const;

/** Where everything is in an opening whose mark shrinks from `start` to `end`. */
export function lockupGeometry(start: number, end: number) {
  const scale = end / LOCKUP.mark;
  const gap = LOCKUP.gap * scale;
  const nameWidth = LOCKUP.nameWidth * scale;
  const width = end + gap + nameWidth;
  /** Left edges, measured from the left of the mark at its first size. */
  const markLeft = start / 2 - width / 2;
  const nameLeft = markLeft + end + gap;
  return {
    width,
    height: end,
    nameWidth,
    nameLeft,
    nameTop: (start - end) / 2,
    fontSize: LOCKUP.fontSize * scale,
    letterSpacing: LOCKUP.letterSpacing * scale,
    markScale: end / start,
    /** How far left the middle of the mark goes. */
    markShift: width / 2 - end / 2,
    /** How far left the mark's right edge goes: it moves and shrinks at once. */
    edgeShift: start - (markLeft + end),
  };
}

/**
 * What takes a lockup centered in the window to its seat: its place in the
 * page, given by the mark there. Distances are between their middles.
 */
export function seatTravel(
  lockup: { width: number; height: number },
  seat: { x: number; y: number; size: number },
  window: { width: number; height: number },
) {
  const scale = seat.size / lockup.height;
  return {
    scale,
    x: seat.x + (lockup.width * scale) / 2 - window.width / 2,
    y: seat.y + seat.size / 2 - window.height / 2,
  };
}
