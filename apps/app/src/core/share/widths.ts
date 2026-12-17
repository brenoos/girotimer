/**
 * How wide each character of Manrope SemiBold is, in thousandths of its size,
 * from the space to "~". The other weights of the card are never much wider.
 */
const ADVANCES = [
  200, 345, 442, 928, 615, 901, 663, 245, 444, 444, 456, 574, 291, 420, 287, 418, 642, 422, 587,
  572, 603, 584, 622, 523, 602, 622, 328, 331, 630, 750, 630, 544, 911, 659, 625, 731, 691, 580,
  517, 723, 710, 265, 489, 630, 526, 851, 707, 741, 627, 741, 651, 644, 604, 714, 629, 963, 639,
  593, 647, 418, 418, 418, 677, 660, 523, 570, 608, 569, 609, 597, 371, 608, 615, 265, 276, 524,
  265, 882, 615, 610, 608, 609, 387, 536, 423, 615, 538, 791, 545, 549, 533, 439, 285, 439, 698,
] as const;
const FIRST_CODE = 32;
export const ELLIPSIS = '…';
const ELLIPSIS_ADVANCE = 684;
/** The only turn whose letters the font brings together: "L'" is narrower than an L and a "'". */
export const KERNED = "L'";
export const KERNING = 0.12;
/** What isn't listed is taken as wide as it's tall. */
const UNKNOWN_ADVANCE = 1000;

/** The width of a text as a share of its size, the same on every device. */
export function widthOf(text: string): number {
  // An accent takes no room of its own.
  const letters = text.normalize('NFD').replace(/\p{Mark}/gu, '');
  const advances = [...letters].map((letter) =>
    letter === ELLIPSIS
      ? ELLIPSIS_ADVANCE
      : (ADVANCES[letter.codePointAt(0)! - FIRST_CODE] ?? UNKNOWN_ADVANCE),
  );
  return advances.reduce((sum: number, advance) => sum + advance, 0) / 1000;
}
