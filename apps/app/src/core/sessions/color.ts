/**
 * The color a new session starts with: the first, in the picker's order, that no
 * active session has, so it can be told apart at once. With every color taken,
 * the one fewest sessions have (the first of those).
 */
export function suggestedColor<Color extends string>(
  colors: readonly Color[],
  used: readonly Color[],
): Color {
  const count = (color: Color) => used.filter((each) => each === color).length;
  let best = colors[0]!;
  for (const color of colors) {
    if (count(color) < count(best)) best = color;
  }
  return best;
}
