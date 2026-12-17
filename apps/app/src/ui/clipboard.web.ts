/** Whether this build can copy at all. */
export const canCopy = true;

/** Puts the text on the clipboard. Resolves to whether it got there. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    console.warn('Copying failed:', error);
    return false;
  }
}
