/** The languages the app is written in. Each has a file in src/i18n. */
export const supportedLanguages = ['en-US', 'pt-BR'] as const;
export type Language = (typeof supportedLanguages)[number];

/** The language for a device: any Portuguese is pt-BR, everything else en-US. */
export function languageFor(languageCode: string | null | undefined): Language {
  return languageCode?.toLowerCase() === 'pt' ? 'pt-BR' : 'en-US';
}

/**
 * The language to start in: the one saved, or the device's the first time.
 * Older versions could save "system", which counts as none.
 */
export function startingLanguage(
  saved: unknown,
  languageCode: string | null | undefined,
): Language {
  return supportedLanguages.find((language) => language === saved) ?? languageFor(languageCode);
}
