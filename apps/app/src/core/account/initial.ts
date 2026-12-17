/** The letter (or number) that stands for an account; null when its email has none. */
export function initialOf(email: string): string | null {
  const [first] = /[\p{L}\p{N}]/u.exec(email) ?? [];
  return first ? first.toUpperCase() : null;
}
