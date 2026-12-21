import { describe, expect, it } from 'vitest';

import { DOCUMENTS, PAGES, renderPage } from './make-privacy.mjs';

describe('legal pages', () => {
  it('have every section, with nothing left to fill', () => {
    for (const page of PAGES) {
      const html = renderPage(page);
      const texts = page.texts[page.document.key];
      expect(html).toContain(`<html lang="${page.language}">`);
      for (const section of page.document.sections) {
        expect(html).toContain(`<h2>${texts.sections[section].title}</h2>`);
      }
      expect(html).not.toMatch(/\{\{|\}\}/);
    }
  });

  it('are the privacy policy and the terms of use, in English and Portuguese', () => {
    expect(PAGES.map((page) => page.file)).toEqual([
      'privacy-policy.html',
      'privacy-policy.pt-BR.html',
      'terms-of-service.html',
      'terms-of-service.pt-BR.html',
    ]);
  });

  it('link each language to the same text in the other', () => {
    const render = (file) => renderPage(PAGES.find((page) => page.file === file));
    expect(render('privacy-policy.html')).toContain('href="/privacy-policy.pt-BR.html"');
    expect(render('privacy-policy.pt-BR.html')).toContain('href="/privacy-policy.html"');
    expect(render('terms-of-service.html')).toContain('href="/terms-of-service.pt-BR.html"');
    expect(render('terms-of-service.pt-BR.html')).toContain('href="/terms-of-service.html"');
  });

  it('list the sections of each text in the order of the texts', () => {
    for (const page of PAGES) {
      expect(Object.keys(page.texts[page.document.key].sections)).toEqual([
        ...page.document.sections,
      ]);
    }
    expect(DOCUMENTS.map((document) => document.key)).toEqual(['privacy', 'terms']);
  });

  it('escape the texts', () => {
    const [page] = PAGES;
    const changed = {
      ...page,
      texts: {
        ...page.texts,
        privacy: { ...page.texts.privacy, intro: '<script>alert(1)</script>' },
      },
    };
    expect(renderPage(changed)).not.toContain('<script>alert');
  });
});
