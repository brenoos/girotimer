import { describe, expect, it } from 'vitest';

import { PRIVACY_SECTIONS } from '../apps/app/src/core/legal/legal.ts';
import { PAGES, renderPrivacy } from './make-privacy.mjs';

describe('privacy pages', () => {
  it('have every section, with nothing left to fill', () => {
    for (const page of PAGES) {
      const html = renderPrivacy(page);
      expect(html).toContain(`<html lang="${page.language}">`);
      for (const section of PRIVACY_SECTIONS) {
        expect(html).toContain(`<h2>${page.texts.privacy.sections[section].title}</h2>`);
      }
      expect(html).not.toMatch(/\{\{|\}\}/);
    }
  });

  it('link to each other', () => {
    const [english, portuguese] = PAGES.map(renderPrivacy);
    expect(english).toContain('href="/privacy-policy.pt-BR.html"');
    expect(portuguese).toContain('href="/privacy-policy.html"');
  });

  it('escape the texts', () => {
    const page = {
      ...PAGES[0],
      texts: {
        ...PAGES[0].texts,
        privacy: { ...PAGES[0].texts.privacy, intro: '<script>alert(1)</script>' },
      },
    };
    expect(renderPrivacy(page)).not.toContain('<script>alert');
  });
});
