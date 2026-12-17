// Writes the privacy policy's public pages, the address the stores ask for,
// from the same texts the app shows (apps/app/src/i18n, apps/app/src/core/legal):
//
//   apps/app/dist/privacy-policy.html         English
//   apps/app/dist/privacy-policy.pt-BR.html   Portuguese
//   apps/app/dist/fonts/               Manrope, served from the site itself
//
// Run by `pnpm run build:web` after the export, so nothing here is kept twice
// in the repository. Not /privacy: that is the app's own page, and hosts that
// drop ".html" (Cloudflare Pages) would serve this one there instead.
//
//   node scripts/make-privacy.mjs [output folder, apps/app/dist by default]
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  HANDS_PATH,
  FREE_STICKERS,
  MARK_SIZE,
  STICKER_RADIUS,
  STICKER_SIDE,
} from '../apps/app/src/core/brand/mark.ts';
import { LOCKUP } from '../apps/app/src/core/brand/lockup.ts';
import {
  contactAddress,
  copyrightYears,
  LEGAL,
  PRIVACY_SECTIONS,
  privacyDate,
  textParagraphs,
} from '../apps/app/src/core/legal/legal.ts';
import { PARTNER_STORE } from '../apps/app/src/core/partner.ts';
import { palettes, radius, space, stickers, type } from '../apps/app/src/ui/tokens.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireFromApp = createRequire(new URL('../apps/app/package.json', import.meta.url));
const read = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));

/** Each page: its language, the language's own name, its address and its texts. */
export const PAGES = [
  {
    language: 'en-US',
    name: 'English',
    file: 'privacy-policy.html',
    texts: read('apps/app/src/i18n/en-US.json'),
  },
  {
    language: 'pt-BR',
    name: 'Português',
    file: 'privacy-policy.pt-BR.html',
    texts: read('apps/app/src/i18n/pt-BR.json'),
  },
];

const WEIGHTS = [
  { weight: 500, name: 'Manrope_500Medium' },
  { weight: 600, name: 'Manrope_600SemiBold' },
  { weight: 700, name: 'Manrope_700Bold' },
];

/** @param {string} text */
const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** i18next's {{name}}, filled with HTML already escaped. */
const fill = (text, values) =>
  escape(text).replace(/\{\{(\w+)\}\}/g, (_match, name) => values[name] ?? '');

/** Type tokens as CSS. */
const font = ({ fontSize, lineHeight, letterSpacing }, weight) =>
  `font-weight: ${weight}; font-size: ${fontSize}px; line-height: ${lineHeight}px; letter-spacing: ${letterSpacing}px;`;

const markSvg = () => {
  const stickersPath = FREE_STICKERS.map(
    ([x, y]) =>
      `<rect x="${x}" y="${y}" width="${STICKER_SIDE}" height="${STICKER_SIDE}" rx="${STICKER_RADIUS}" />`,
  ).join('');
  return (
    `<svg class="mark" width="${LOCKUP.mark}" height="${LOCKUP.mark}" viewBox="0 0 ${MARK_SIZE} ${MARK_SIZE}" aria-hidden="true">` +
    `<g class="face">${stickersPath}</g><path class="hands" d="${HANDS_PATH}" /></svg>`
  );
};

const colors = (scheme) => {
  const palette = palettes[scheme];
  return [
    `--paper: ${palette.paper};`,
    `--ink: ${palette.ink};`,
    `--graphite: ${palette.graphite};`,
    `--rule: ${palette.rule};`,
    `--wash: ${palette.wash};`,
    `--quiet: ${palette.markQuiet};`,
    `--hands: ${stickers[scheme].blue.fill};`,
  ].join(' ');
};

/** The whole page of one language. */
export function renderPrivacy(page) {
  const { language, texts } = page;
  const other = PAGES.find((candidate) => candidate !== page);
  const privacy = texts.privacy;
  const address = contactAddress(language);
  const email = address ? `<a href="mailto:${escape(address)}">${escape(address)}</a>` : '—';
  const values = {
    owner: escape(LEGAL.owner),
    cnpj: escape(LEGAL.cnpj),
    email,
    store: escape(PARTNER_STORE.name),
  };
  const sections = PRIVACY_SECTIONS.map((key) => {
    const section = privacy.sections[key];
    const body = textParagraphs(section.body)
      .map((paragraph) => `      <p>${fill(paragraph, values)}</p>`)
      .join('\n');
    return `    <section>\n      <h2>${escape(section.title)}</h2>\n${body}\n    </section>`;
  }).join('\n');
  const fontFaces = WEIGHTS.map(
    ({ weight, name }) =>
      `      @font-face { font-family: Manrope; font-weight: ${weight}; font-display: swap; src: url(/fonts/${name}.ttf) format('truetype'); }`,
  ).join('\n');

  return `<!doctype html>
<!-- Written by scripts/make-privacy.mjs from apps/app/src/i18n/${language}.json. -->
<html lang="${language}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="light dark" />
    <meta name="theme-color" content="${palettes.light.paper}" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="${palettes.dark.paper}" media="(prefers-color-scheme: dark)" />
    <title>Giro – ${escape(privacy.title)}</title>
    <link rel="alternate" hreflang="${other.language}" href="/${other.file}" />
    <link rel="icon" href="/favicon.ico" />
    <style>
${fontFaces}
      :root { ${colors('light')} }
      @media (prefers-color-scheme: dark) { :root { ${colors('dark')} } }
      body {
        margin: 0;
        background: var(--paper);
        color: var(--ink);
        font-family: Manrope, system-ui, sans-serif;
        ${font(type.body, 500)}
        -webkit-text-size-adjust: 100%;
      }
      main { max-width: 640px; margin: 0 auto; padding: ${space.xxxl}px ${space.xl}px ${space.xxxl}px; }
      header { display: flex; align-items: center; justify-content: space-between; gap: ${space.lg}px; margin-bottom: ${space.xxxl}px; }
      .lockup { display: flex; align-items: center; gap: ${LOCKUP.gap}px; color: var(--ink); text-decoration: none; ${font(type.title, 700)} }
      .mark { display: block; }
      .face { fill: var(--quiet); }
      .hands { fill: var(--hands); }
      .language { color: var(--ink); text-decoration: none; padding: ${space.sm}px ${space.lg}px; border-radius: ${radius.pill}px; background: var(--wash); ${font(type.bodyStrong, 600)} }
      h1 { margin: 0 0 ${space.sm}px; ${font(type.display, 700)} }
      .updated { margin: 0 0 ${space.xl}px; color: var(--graphite); ${font(type.caption, 500)} }
      .intro { margin: 0 0 ${space.xxxl}px; }
      section { margin-bottom: ${space.xxl}px; }
      h2 { margin: 0 0 ${space.sm}px; ${font(type.title, 700)} }
      section p { margin: 0 0 ${space.sm}px; color: var(--graphite); }
      a { color: var(--ink); }
      a:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
      footer { margin-top: ${space.xxxl}px; padding-top: ${space.lg}px; border-top: 1px solid var(--rule); color: var(--graphite); ${font(type.caption, 500)} }
    </style>
  </head>
  <body>
    <main>
    <header>
      <a class="lockup" href="/">${markSvg()}Giro</a>
      <a class="language" href="/${other.file}" hreflang="${other.language}" lang="${other.language}">${escape(other.name)}</a>
    </header>
    <h1>${escape(privacy.title)}</h1>
    <p class="updated">${escape(privacy.updated.replace('{{date}}', privacyDate(language)))}</p>
    <p class="intro">${escape(privacy.intro)}</p>
${sections}
    <footer>${escape(texts.about.copyright.replace('{{years}}', copyrightYears(new Date())).replace('{{owner}}', LEGAL.owner))}</footer>
    </main>
  </body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = path.resolve(root, process.argv[2] ?? 'apps/app/dist');
  const manropeDirectory = path.dirname(
    requireFromApp.resolve('@expo-google-fonts/manrope/package.json'),
  );
  mkdirSync(path.join(output, 'fonts'), { recursive: true });
  for (const { weight, name } of WEIGHTS) {
    const folder = `${weight}${name.replace(/^Manrope_\d+/, '')}`;
    copyFileSync(
      path.join(manropeDirectory, folder, `${name}.ttf`),
      path.join(output, 'fonts', `${name}.ttf`),
    );
  }
  for (const page of PAGES) writeFileSync(path.join(output, page.file), renderPrivacy(page));
  console.log(`Privacy policy: ${PAGES.map((page) => page.file).join(', ')} in ${output}`);
}
