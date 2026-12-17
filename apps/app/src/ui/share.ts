import { Platform, Share } from 'react-native';

/**
 * Opens the system share sheet. On web it copies the text instead,
 * except on phones and tablets that can share it. Resolves with what happened
 * so the caller can confirm it ("Copied").
 */
export async function shareText(text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (Platform.OS === 'web') {
    // A computer's share sheet is a detour: there, text is for pasting.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (touch && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        return 'shared';
      } catch {
        return 'cancelled';
      }
    }
    await navigator.clipboard.writeText(text);
    return 'copied';
  }
  const result = await Share.share({ message: text });
  return result.action === Share.dismissedAction ? 'cancelled' : 'shared';
}
