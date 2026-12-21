import { describe, expect, it } from 'vitest';

import enUS from '@/i18n/en-US.json';
import ptBR from '@/i18n/pt-BR.json';

import {
  contactAddress,
  copyrightYears,
  LEGAL,
  PRIVACY_SECTIONS,
  privacyDate,
  SOURCE_FILE,
  TERMS_SECTIONS,
  termsDate,
} from './legal';

describe('legal', () => {
  it('lists every section of the privacy policy, in the order of the texts', () => {
    for (const texts of [enUS, ptBR]) {
      expect(Object.keys(texts.privacy.sections)).toEqual([...PRIVACY_SECTIONS]);
    }
  });

  it('lists every section of the terms of use, in the order of the texts', () => {
    for (const texts of [enUS, ptBR]) {
      expect(Object.keys(texts.terms.sections)).toEqual([...TERMS_SECTIONS]);
    }
  });

  it('counts the copyright years from the first one', () => {
    expect(copyrightYears(new Date(2026, 11, 3))).toBe('2026');
    expect(copyrightYears(new Date(2028, 0, 1))).toBe('2026–2028');
  });

  it('writes the policy’s date in each language', () => {
    expect(privacyDate('en-US')).toBe('December 18, 2026');
    expect(privacyDate('pt-BR')).toBe('18 de dezembro de 2026');
    expect(termsDate('en-US')).toBe('December 18, 2026');
    expect(termsDate('pt-BR')).toBe('18 de dezembro de 2026');
  });

  it('gives each language its own contact address', () => {
    expect(contactAddress('pt-BR')).toBe('contato@girotimer.com');
    expect(contactAddress('pt')).toBe('contato@girotimer.com');
    expect(contactAddress('en-US')).toBe('contact@girotimer.com');
    expect(contactAddress('es')).toBe('contact@girotimer.com');
  });

  it('keeps the source in a public repository, and the zip at the root of the site', () => {
    expect(SOURCE_FILE).toMatch(/^[\w-]+\.zip$/);
    expect(LEGAL.sourceRepository).toMatch(/^https:\/\/github\.com\/[\w-]+\/[\w-]+$/);
  });
});
