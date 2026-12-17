/** Downloads `content` as a file. */
export async function saveTextFile(name: string, content: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before freeing the blob.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Opens the browser's file picker and returns the chosen file's text, or
 * null if nothing was chosen. Must run from a press (user activation).
 */
export function pickTextFile(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.txt,.csv,application/json,text/plain,text/csv';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then(resolve, reject);
    };
    // Browsers that report a cancelled picker resolve with null.
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
