import type Svg from 'react-native-svg';

import { CARD_HEIGHT, CARD_WIDTH, type CardShape } from '@/core/share/card';

import { fonts } from '../tokens';

const SCALE = 1080 / CARD_WIDTH;

/** The image is drawn on a canvas: no drawing of its own in the page. */
export const IMAGE_DRAWING_WIDTH: number | null = null;

/** Phones and Safari share files; elsewhere the image is downloaded. */
export const canShareImages =
  typeof navigator !== 'undefined' &&
  typeof navigator.canShare === 'function' &&
  typeof File !== 'undefined' &&
  navigator.canShare({ files: [new File([], 'giro.png', { type: 'image/png' })] });

function draw(context: CanvasRenderingContext2D, shape: CardShape) {
  if (shape.kind === 'rect') {
    context.fillStyle = shape.fill;
    context.beginPath();
    context.roundRect(shape.x, shape.y, shape.width, shape.height, shape.radius);
    context.fill();
    return;
  }
  if (shape.kind === 'path') {
    const [x, y, scale] = shape.place;
    const path = new Path2D(shape.d);
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    if (shape.fill) {
      context.fillStyle = shape.fill;
      context.fill(path);
    }
    if (shape.stroke && shape.strokeWidth > 0) {
      context.strokeStyle = shape.stroke;
      context.lineWidth = shape.strokeWidth;
      context.stroke(path);
    }
    context.restore();
    return;
  }
  context.fillStyle = shape.fill;
  context.font = `${shape.size}px ${fonts[shape.weight]}`;
  context.textAlign = shape.anchor === 'end' ? 'right' : 'left';
  // Not in every browser; without it the letters only sit a little wider.
  if ('letterSpacing' in context) context.letterSpacing = `${shape.letterSpacing}px`;
  context.fillText(shape.text, shape.x, shape.y);
}

async function imageOf(shapes: readonly CardShape[]): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH * SCALE;
  canvas.height = CARD_HEIGHT * SCALE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas');
  context.scale(SCALE, SCALE);
  await document.fonts.ready;
  for (const shape of shapes) draw(context, shape);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image is empty'))),
      'image/png',
    ),
  );
}

/** Shares the card's image, or downloads it where files can't be shared. */
export async function shareCard(
  _drawing: Svg | null,
  shapes: readonly CardShape[],
  name: string,
): Promise<'shared' | 'saved' | 'cancelled'> {
  const blob = await imageOf(shapes);
  if (canShareImages) {
    try {
      await navigator.share({ files: [new File([blob], name, { type: 'image/png' })] });
      return 'shared';
    } catch (error) {
      if ((error as { name?: string }).name === 'AbortError') return 'cancelled';
      throw error;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}
