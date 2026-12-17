/**
 * What the timer's number needs to fit its room: the layout's type (the
 * largest it may be), the width it has, and any scale its wrapper applies.
 */
export type NumberFit = {
  fontSize: number;
  letterSpacing: number;
  /** The layout's minimum width for the number, never more than `width`. */
  minWidth: number;
  /** Room for the number, without the column's padding; 0 before it is measured. */
  width: number;
  /** Largest scale the wrapper applies to the number (1.02 when ready). */
  scale?: number;
};
