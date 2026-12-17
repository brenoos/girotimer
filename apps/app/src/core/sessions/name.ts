/**
 * A name for a session left without one: its puzzle ("3x3"), or, when a
 * session already has that name, the first number free after it ("3x3 2").
 * Names are compared as people read them: trimmed, whatever the case.
 */
export function suggestedName(puzzleLabel: string, taken: readonly string[]): string {
  const names = new Set(taken.map((name) => name.trim().toLocaleLowerCase()));
  if (!names.has(puzzleLabel.toLocaleLowerCase())) return puzzleLabel;
  let number = 2;
  while (names.has(`${puzzleLabel} ${number}`.toLocaleLowerCase())) number += 1;
  return `${puzzleLabel} ${number}`;
}
