// Draws every icon of the brand from apps/app/src/core/brand/mark.ts, with no
// dependencies: the shapes are rounded rectangles, so a small rasterizer does.
//
//   pnpm run icons
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

import {
  COVERED_STICKERS,
  FREE_STICKERS,
  HANDS,
  HANDS_INNER_RADIUS,
  HANDS_PATH,
  MARK_COLORS,
  MARK_SIZE,
  STICKER_RADIUS,
  STICKER_SIDE,
} from '../apps/app/src/core/brand/mark.ts';
import { LOCKUP } from '../apps/app/src/core/brand/lockup.ts';
import { NAME_PATH, NAME_SIZE } from './name-path.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Samples per pixel side. */
const SAMPLES = 4;

/** @param {string} color */
const channels = (color) => [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));

/**
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number, width: number, height: number }} box
 * @param {number} radius
 */
function insideRounded(x, y, { x: left, y: top, width, height }, radius) {
  if (x < left || y < top || x > left + width || y > top + height) return false;
  const distanceX = Math.max(left + radius - x, x - (left + width - radius), 0);
  const distanceY = Math.max(top + radius - y, y - (top + height - radius), 0);
  return distanceX * distanceX + distanceY * distanceY <= radius * radius;
}

/** @param {number} x @param {number} y */
function insideHands(x, y) {
  if (insideRounded(x, y, HANDS.vertical, STICKER_RADIUS)) return true;
  if (insideRounded(x, y, HANDS.horizontal, STICKER_RADIUS)) return true;
  // The inner corner is filled up to a circle outside of it.
  const cornerX = HANDS.vertical.x + HANDS.vertical.width;
  const cornerY = HANDS.horizontal.y;
  const radius = HANDS_INNER_RADIUS;
  if (x < cornerX || x > cornerX + radius || y > cornerY || y < cornerY - radius) return false;
  return Math.hypot(x - (cornerX + radius), y - (cornerY - radius)) >= radius;
}

/** Under hands that are turned, every sticker of the edge shows. */
const EDGE_STICKERS = [...FREE_STICKERS, ...COVERED_STICKERS];

/** @param {number} x @param {number} y @param {boolean} turned */
const insideStickers = (x, y, turned) =>
  (turned ? EDGE_STICKERS : FREE_STICKERS).some(([left, top]) =>
    insideRounded(
      x,
      y,
      { x: left, y: top, width: STICKER_SIDE, height: STICKER_SIDE },
      STICKER_RADIUS,
    ),
  );

/**
 * `share` is the mark's part of the side; without `paper` the rest is
 * transparent. `turned` draws the hands a quarter turn back, as the app opens.
 *
 * @param {{ size: number, share: number, paper?: string, quiet: string, hands: string, turned?: boolean }} icon
 */
function draw({ size, share, paper, quiet, hands, turned = false }) {
  const side = size * share;
  const start = (size - side) / 2;
  const handsPaint = channels(hands);
  const quietPaint = channels(quiet);
  const ground = paper ? channels(paper) : null;
  const pixels = Buffer.alloc(size * size * 4);
  const total = SAMPLES * SAMPLES;
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      let handsHits = 0;
      let quietHits = 0;
      for (let sample = 0; sample < total; sample += 1) {
        const x = column + ((sample % SAMPLES) + 0.5) / SAMPLES;
        const y = row + (Math.floor(sample / SAMPLES) + 0.5) / SAMPLES;
        const markX = ((x - start) / side) * MARK_SIZE;
        const markY = ((y - start) / side) * MARK_SIZE;
        if (markX < 0 || markY < 0 || markX > MARK_SIZE || markY > MARK_SIZE) continue;
        const onHands = turned ? insideHands(MARK_SIZE - markY, markX) : insideHands(markX, markY);
        if (onHands) handsHits += 1;
        else if (insideStickers(markX, markY, turned)) quietHits += 1;
      }
      const groundHits = ground ? total - handsHits - quietHits : 0;
      const covered = handsHits + quietHits + groundHits;
      const offset = (row * size + column) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const sum =
          handsPaint[channel] * handsHits +
          quietPaint[channel] * quietHits +
          (ground ? ground[channel] * groundHits : 0);
        pixels[offset + channel] = covered ? Math.round(sum / covered) : 0;
      }
      pixels[offset + 3] = Math.round((255 * covered) / total);
    }
  }
  return pixels;
}

/** @param {string} type @param {Buffer} data */
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

/**
 * An opaque icon has no alpha channel: the App Store refuses one.
 *
 * @param {Buffer} pixels
 * @param {number} size
 * @param {boolean} opaque
 */
function encode(pixels, size, opaque) {
  const bytes = opaque ? 3 : 4;
  const stride = size * bytes + 1;
  const rows = Buffer.alloc(size * stride);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const source = (row * size + column) * 4;
      pixels.copy(rows, row * stride + 1 + column * bytes, source, source + bytes);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, opaque ? 2 : 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const { light, dark, tinted } = MARK_COLORS;
const lightOnly = { quiet: light.quiet, hands: light.hands };
const darkOnly = { quiet: dark.quiet, hands: dark.hands };
/** iOS masks little; Android's circle keeps only the middle 61%. */
const IOS_SHARE = 0.6;
const ANDROID_SHARE = 0.42;

/** @type {Record<string, { size: number, share: number, paper?: string, quiet: string, hands: string, turned?: boolean }>} */
const ICONS = {
  'apps/app/assets/icon.png': { size: 1024, share: IOS_SHARE, ...light },
  'apps/app/assets/android-icon-foreground.png': { size: 1024, share: ANDROID_SHARE, ...lightOnly },
  'apps/app/assets/android-icon-monochrome.png': {
    size: 1024,
    share: ANDROID_SHARE,
    quiet: '#000000',
    hands: '#000000',
  },
  // The opening takes over from the splash and turns the hands to 3:00.
  'apps/app/assets/splash-icon.png': { size: 1024, share: 1, turned: true, ...lightOnly },
  'apps/app/assets/splash-icon-dark.png': { size: 1024, share: 1, turned: true, ...darkOnly },
  'apps/app/assets/favicon.png': { size: 48, share: 1, ...lightOnly },
  'apps/app/public/icon-192.png': { size: 192, share: IOS_SHARE, ...light },
  'apps/app/public/icon-512.png': { size: 512, share: IOS_SHARE, ...light },
  'apps/app/public/icon-maskable-512.png': { size: 512, share: ANDROID_SHARE, ...light },
};

for (const [file, icon] of Object.entries(ICONS)) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, encode(draw(icon), icon.size, Boolean(icon.paper)));
  console.log(`${file}  ${icon.size} x ${icon.size}`);
}

/** @param {string} color */
const solid = (color) =>
  `srgb:${channels(color)
    .map((channel) => (channel / 255).toFixed(5))
    .join(',')},1.00000`;

/**
 * A layer's color in each of the icon's appearances.
 *
 * @param {'quiet' | 'hands'} part
 */
const fills = (part) => [
  { value: { solid: solid(light[part]) } },
  { appearance: 'dark', value: { solid: solid(dark[part]) } },
  { appearance: 'tinted', value: { solid: solid(tinted[part]) } },
];

/**
 * A group with one layer and none of iOS 26's glass: from a plain PNG the
 * system cuts the pieces out and gives them relief, shadow and shine, which
 * makes the gray stickers look like metal.
 *
 * @param {string} name
 * @param {'quiet' | 'hands'} part
 */
const flatGroup = (name, part) => ({
  layers: [
    { name, 'image-name': `${name}.svg`, glass: false, 'fill-specializations': fills(part) },
  ],
  'blur-material': null,
  lighting: 'individual',
  shadow: { kind: 'none', opacity: 0 },
  specular: false,
  translucency: { enabled: false, value: 0 },
});

/** The iOS icon, in layers (Icon Composer's format). Only the shapes come from the SVGs. */
function writeLayeredIcon() {
  const folder = path.join(root, 'apps/app/assets/AppIcon.icon');
  const side = 1024;
  const scale = (side * IOS_SHARE) / MARK_SIZE;
  const start = (side * (1 - IOS_SHARE)) / 2;
  /** @param {string} shapes */
  const drawing = (shapes) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}">` +
    `<g transform="translate(${start} ${start}) scale(${scale})" fill="#000000">${shapes}</g></svg>\n`;
  const stickers = FREE_STICKERS.map(
    ([x, y]) =>
      `<rect x="${x}" y="${y}" width="${STICKER_SIDE}" height="${STICKER_SIDE}" rx="${STICKER_RADIUS}"/>`,
  ).join('');
  const description = {
    'fill-specializations': [
      { value: { solid: solid(light.paper) } },
      { appearance: 'dark', value: { solid: solid(dark.paper) } },
    ],
    groups: [flatGroup('hands', 'hands'), flatGroup('stickers', 'quiet')],
    'supported-platforms': { squares: ['iOS'] },
  };
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(path.join(folder, 'Assets'), { recursive: true });
  writeFileSync(path.join(folder, 'Assets/stickers.svg'), drawing(stickers));
  writeFileSync(path.join(folder, 'Assets/hands.svg'), drawing(`<path d="${HANDS_PATH}"/>`));
  writeFileSync(path.join(folder, 'icon.json'), `${JSON.stringify(description, null, 2)}\n`);
  console.log('apps/app/assets/AppIcon.icon  layers');
}

writeLayeredIcon();

/** How much larger than at the top of the shelf the banner draws the mark and the name. */
const BANNER_SCALE = 6;
const BANNER = { width: 1280, height: 400, radius: 28 };
/** Where the name's baseline falls, as a share of the mark's side. */
const BASELINE = 0.8;

/**
 * The README's banner: the mark and the name, in their usual proportions. The
 * hands make their quarter turn once, unless motion is reduced.
 *
 * @param {{ paper: string, quiet: string, hands: string }} colors
 * @param {string} ink
 */
function banner(colors, ink) {
  const side = LOCKUP.mark * BANNER_SCALE;
  const left = (BANNER.width - side - (LOCKUP.gap + LOCKUP.nameWidth) * BANNER_SCALE) / 2;
  const top = (BANNER.height - side) / 2;
  const markScale = side / MARK_SIZE;
  const nameScale = (LOCKUP.fontSize * BANNER_SCALE) / NAME_SIZE;
  const nameLeft = left + side + LOCKUP.gap * BANNER_SCALE;
  const stickers = [...FREE_STICKERS, ...COVERED_STICKERS]
    .map(
      ([x, y]) =>
        `<rect x="${x}" y="${y}" width="${STICKER_SIDE}" height="${STICKER_SIDE}" rx="${STICKER_RADIUS}"/>`,
    )
    .join('');
  const middle = MARK_SIZE / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BANNER.width} ${BANNER.height}" width="${BANNER.width}" height="${BANNER.height}" role="img" aria-label="Giro">
<style>
.hands { transform-origin: ${middle}px ${middle}px; }
@media (prefers-reduced-motion: no-preference) {
  .hands { animation: turn 520ms cubic-bezier(0.3, 1.25, 0.4, 1) 600ms backwards; }
}
@keyframes turn { from { transform: rotate(-90deg); } }
</style>
<rect width="${BANNER.width}" height="${BANNER.height}" rx="${BANNER.radius}" fill="${colors.paper}"/>
<g transform="translate(${left.toFixed(2)} ${top}) scale(${markScale})">
<g fill="${colors.quiet}">${stickers}</g>
<path class="hands" fill="${colors.hands}" d="${HANDS_PATH}"/>
</g>
<path transform="translate(${nameLeft.toFixed(2)} ${(top + side * BASELINE).toFixed(2)}) scale(${nameScale})" fill="${ink}" d="${NAME_PATH}"/>
</svg>
`;
}

mkdirSync(path.join(root, 'docs/images'), { recursive: true });
writeFileSync(path.join(root, 'docs/images/banner-light.svg'), banner(light, dark.paper));
writeFileSync(path.join(root, 'docs/images/banner-dark.svg'), banner(dark, light.paper));
console.log('docs/images/banner-light.svg, banner-dark.svg');
