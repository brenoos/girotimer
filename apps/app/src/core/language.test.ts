/// <reference types="node" />
import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { languageFor, startingLanguage, supportedLanguages } from './language';

describe('languageFor', () => {
  it('is Portuguese for any Portuguese device, English for the rest', () => {
    expect(languageFor('pt')).toBe('pt-BR');
    expect(languageFor('PT')).toBe('pt-BR');
    expect(languageFor('en')).toBe('en-US');
    expect(languageFor('es')).toBe('en-US');
    expect(languageFor(null)).toBe('en-US');
    expect(languageFor(undefined)).toBe('en-US');
  });
});

describe('startingLanguage', () => {
  it('takes the device language the first time', () => {
    expect(startingLanguage(undefined, 'pt')).toBe('pt-BR');
    expect(startingLanguage(undefined, 'en')).toBe('en-US');
  });

  it('keeps a language already chosen, whatever the device speaks', () => {
    expect(startingLanguage('en-US', 'pt')).toBe('en-US');
    expect(startingLanguage('pt-BR', 'en')).toBe('pt-BR');
  });

  it('asks the device again for "system", from older versions, and for anything unknown', () => {
    expect(startingLanguage('system', 'pt')).toBe('pt-BR');
    expect(startingLanguage('fr-FR', 'en')).toBe('en-US');
    expect(startingLanguage(null, 'pt')).toBe('pt-BR');
    expect(startingLanguage(3, 'pt')).toBe('pt-BR');
  });
});

it('has a file of strings for every language', () => {
  const files = readdirSync(new URL('../i18n/', import.meta.url))
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.replace('.json', ''));
  expect(files.sort()).toEqual([...supportedLanguages].sort());
});
