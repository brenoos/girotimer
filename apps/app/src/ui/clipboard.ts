import { requireOptionalNativeModule } from 'expo';
import type * as ClipboardType from 'expo-clipboard';

/**
 * Loaded only if this build has it: importing it in an older one throws, and
 * copying a coupon mustn't keep a screen from opening.
 */
const Clipboard: typeof ClipboardType | null =
  requireOptionalNativeModule('ExpoClipboard') === null
    ? null
    : // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-clipboard') as typeof ClipboardType);

/** Whether this build can copy at all. */
export const canCopy = Clipboard !== null;

/** Puts the text on the clipboard. Resolves to whether it got there. */
export async function copyText(text: string): Promise<boolean> {
  if (!Clipboard) return false;
  try {
    return await Clipboard.setStringAsync(text);
  } catch (error) {
    console.warn('Copying failed:', error);
    return false;
  }
}
