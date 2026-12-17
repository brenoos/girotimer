/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { MARK_COLORS } from '../../apps/app/src/core/brand/mark';

/**
 * The sign-in email, as pasted in the dashboard (docs/SUPABASE.md). Supabase
 * fills it in with Go's templates; this only knows what these files use, and
 * refuses the rest: in Go, comparing something that isn't there is an error,
 * and then no email goes out at all.
 */
const read = (name: string) =>
  readFileSync(new URL(`../templates/${name}`, import.meta.url), 'utf8').trim();

/** The languages the app has, and so may ask in. */
const supportedLanguages = readdirSync(new URL('../../apps/app/src/i18n/', import.meta.url))
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.replace('.json', ''));

const CONDITION =
  /\{\{ if eq \.RedirectTo "([^"]+)" \}\}([^{]*)\{\{ else \}\}([^{]*)\{\{ end \}\}/g;

function render(template: string, redirect: string): string {
  const text = template
    .replace(CONDITION, (_, address: string, yes: string, no: string) =>
      redirect === address ? yes : no,
    )
    .replaceAll('{{ .Token }}', '305805');
  expect(text).not.toMatch(/\{\{|\}\}/);
  return text;
}

const templates = { subject: read('subject.txt'), page: read('code.html') };
const PORTUGUESE = /Seu código|você|é o seu código|lang="pt-BR"/;
const ENGLISH = /Your code|you didn't|is your Giro code|lang="en"/;

describe.each(Object.entries(templates))('the %s', (name, template) => {
  it.each(supportedLanguages)('is in one language only, asked from the app in %s', (language) => {
    const text = render(template, `giro://email/${language}`);
    const [expected, other] = language === 'pt-BR' ? [PORTUGUESE, ENGLISH] : [ENGLISH, PORTUGUESE];
    expect(text).toMatch(expected);
    expect(text).not.toMatch(other);
  });

  it.each(['', 'http://localhost:3000', 'giro://email/', 'giro://email/pt-BR/more'])(
    'is in English, asked from %j',
    (redirect) => {
      expect(render(template, redirect)).toMatch(ENGLISH);
      expect(render(template, redirect)).not.toMatch(PORTUGUESE);
    },
  );

  it('has the code once, and nothing to click or that tracks', () => {
    expect(render(template, '').split('305805')).toHaveLength(2);
    expect(template).not.toMatch(/http|href|src=|<a |<img|<script|ConfirmationURL|TokenHash/);
  });

  it(`has one line${name === 'subject' ? '' : ' at least'}`, () => {
    if (name === 'subject') expect(template).not.toContain('\n');
    else expect(template).toMatch(/^<!doctype html>/);
  });
});

/** What the person reads, in lines. */
const visible = (redirect: string) =>
  render(templates.page, redirect)
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .filter(Boolean);

it('says exactly this in Portuguese', () => {
  expect(render(templates.subject, 'giro://email/pt-BR')).toBe('305805 é o seu código do Giro');
  expect(visible('giro://email/pt-BR')).toEqual([
    'Seu código para entrar no Giro:',
    '305805',
    'Ele vale por 10 minutos. Se você não pediu, ignore este e-mail.',
  ]);
});

it('says exactly this in English', () => {
  expect(render(templates.subject, 'giro://email/en-US')).toBe('305805 is your Giro code');
  expect(visible('giro://email/en-US')).toEqual([
    'Your code to sign in to Giro:',
    '305805',
    "It works for 10 minutes. If you didn't ask for it, ignore this email.",
  ]);
});

it('has every text in both languages', () => {
  const conditions = [...templates.page.matchAll(CONDITION)];
  expect(conditions).toHaveLength(3);
  for (const [, , yes, no] of conditions) {
    expect(yes?.trim()).toBeTruthy();
    expect(no?.trim()).toBeTruthy();
    expect(yes).not.toBe(no);
  }
});

it('draws the mark with table cells, in the colors of the app', () => {
  const [mark] = /<table[\s\S]*<\/table>/.exec(templates.page) ?? [''];
  const rows = mark.match(/<tr>.*?<\/tr>/g) ?? [];
  expect(rows).toHaveLength(5);
  for (const row of rows) expect(row.match(/<td/g)).toHaveLength(5);
  // Three stickers fuse into the hands, across two gaps; six stay free.
  expect(mark.match(new RegExp(`bgcolor="${MARK_COLORS.light.hands}"`, 'g'))).toHaveLength(5);
  expect(mark.match(new RegExp(`bgcolor="${MARK_COLORS.light.quiet}"`, 'g'))).toHaveLength(6);
  // Screen readers skip it, and nothing in it reads as text.
  expect(mark).toContain('aria-hidden="true"');
  expect(mark.replace(/<[^>]+>/g, '').trim()).toBe('');
});

it('is asked with the address the app sends', () => {
  const server = readFileSync(
    new URL('../../apps/app/src/sync/server.ts', import.meta.url),
    'utf8',
  );
  expect(server).toContain('emailRedirectTo: `giro://email/${language}`');
});
