import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { PixelRatio, Platform } from 'react-native';
import type Svg from 'react-native-svg';

import { CARD_HEIGHT, CARD_WIDTH, type CardShape } from '@/core/share/card';

/** The image is 1080 pixels wide, whatever the size on screen. */
const IMAGE_WIDTH = 1080;

/**
 * `toDataURL` draws a view at the size it has, so the image is taken from a
 * drawing of its own, this wide, out of sight.
 */
export const IMAGE_DRAWING_WIDTH: number | null = IMAGE_WIDTH / PixelRatio.get();

/** iOS takes the size in points and multiplies it by the screen's scale. */
const REQUESTED_WIDTH = Platform.OS === 'ios' ? IMAGE_WIDTH / PixelRatio.get() : IMAGE_WIDTH;

export const canShareImages = true;

/** Hands the card's image to the system's share sheet. */
export async function shareCard(
  drawing: Svg | null,
  _shapes: readonly CardShape[],
  name: string,
): Promise<'shared' | 'saved' | 'cancelled'> {
  if (!drawing) throw new Error('The card is not on screen');
  const base64 = await new Promise<string>((resolve, reject) => {
    // It never calls back if the view is gone.
    const timer = setTimeout(() => reject(new Error('The image took too long')), 5_000);
    drawing.toDataURL(
      (data) => {
        clearTimeout(timer);
        if (data) resolve(data.replace(/\s/g, ''));
        else reject(new Error('The image is empty'));
      },
      { width: REQUESTED_WIDTH, height: (REQUESTED_WIDTH * CARD_HEIGHT) / CARD_WIDTH },
    );
  });
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(base64, { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
  return 'shared';
}
