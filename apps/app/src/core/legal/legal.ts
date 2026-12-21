/**
 * Who makes Giro and how to reach them, in one place: the About screen, the
 * privacy policy and the terms of use in the app and their public pages
 * (scripts/make-privacy.mjs) all read this file, so it stays free of imports
 * and of syntax Node can't strip.
 */
export const LEGAL: {
  /** The copyright holder, also responsible for the data (the LGPD's "controlador"): its registered name. */
  owner: string;
  /** The owner's number in Brazil's register of companies. */
  cnpj: string;
  /**
   * Where people write about Giro and their data, one address per language
   * (both reach the same inbox); read it with contactAddress.
   */
  contactEmail: { 'en-US': string; 'pt-BR': string } | null;
  /** The published site's address (https://…, no slash at the end), null until it exists. */
  site: string | null;
  /**
   * The public repository with the source of each version published in the
   * app stores, one tagged commit per version (scripts/publish-source.mjs).
   * csTimer's permission for app stores asks for one.
   */
  sourceRepository: string;
  firstYear: number;
  /** The date of the privacy policy's current text, ISO (YYYY-MM-DD). */
  privacyUpdated: string;
  /** The date of the terms of use's current text, ISO (YYYY-MM-DD). */
  termsUpdated: string;
} = {
  owner: 'BX7 Tecnologia Ltda.',
  cnpj: '60.162.993/0001-20',
  contactEmail: { 'en-US': 'contact@girotimer.com', 'pt-BR': 'contato@girotimer.com' },
  site: 'https://girotimer.app',
  sourceRepository: 'https://github.com/brenoos/girotimer',
  firstYear: 2026,
  privacyUpdated: '2026-12-18',
  termsUpdated: '2026-12-18',
};

/**
 * The source code as a zip (GPLv3 §6), written by scripts/make-source.mjs at
 * the root of the site that `npm run build:web` exports.
 */
export const SOURCE_FILE = 'giro-source.zip';

/** The contact address in a language: Portuguese gets its own, any other the English one. */
export function contactAddress(language: string): string | null {
  if (!LEGAL.contactEmail) return null;
  return language.toLowerCase().startsWith('pt')
    ? LEGAL.contactEmail['pt-BR']
    : LEGAL.contactEmail['en-US'];
}

/** The privacy policy's sections, in order. Each has a title and a body in src/i18n. */
export const PRIVACY_SECTIONS = [
  'device',
  'account',
  'updates',
  'bluetooth',
  'notDone',
  'purpose',
  'deleting',
  'rights',
  'children',
  'partner',
  'changes',
  'contact',
] as const;

export type PrivacySection = (typeof PRIVACY_SECTIONS)[number];

/** The terms of use's sections, in order. Each has a title and a body in src/i18n. */
export const TERMS_SECTIONS = [
  'service',
  'license',
  'account',
  'use',
  'data',
  'devices',
  'partner',
  'availability',
  'liability',
  'law',
  'changes',
  'contact',
] as const;

export type TermsSection = (typeof TERMS_SECTIONS)[number];

/** "2026", or "2026–2028" once the years go by. */
export function copyrightYears(now: Date): string {
  const year = now.getFullYear();
  return year > LEGAL.firstYear ? `${LEGAL.firstYear}–${year}` : `${LEGAL.firstYear}`;
}

/** An ISO date (YYYY-MM-DD) written in the language ("December 14, 2026"). */
function longDate(iso: string, language: string): string {
  // Midday, so no time zone moves it to another day.
  return new Date(`${iso}T12:00:00`).toLocaleDateString(language, { dateStyle: 'long' });
}

/** The date of the policy, written in the language. */
export const privacyDate = (language: string) => longDate(LEGAL.privacyUpdated, language);

/** The date of the terms of use, written in the language. */
export const termsDate = (language: string) => longDate(LEGAL.termsUpdated, language);

/** Paragraphs of a text from src/i18n, separated there by a blank line. */
export const textParagraphs = (text: string) => text.split(/\n\s*\n/);
