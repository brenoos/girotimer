/**
 * Plain license texts are wrapped by hand at about 70 columns. On a phone,
 * in a proportional font, those breaks land mid-line, so they are joined
 * again: a line that reached the wrapping width goes on in the next one.
 * Shorter lines end where they were meant to, and so does a line before an
 * item set further in (a file in a list) or before a copyright.
 */
const WRAPPED_WIDTH = 60;

/** The paragraphs of a text, each a list of lines to show apart. */
export function paragraphs(text: string): string[][] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((block) => {
      const lines: string[] = [];
      let previous = '';
      for (const raw of block.split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        const wrapped =
          lines.length > 0 &&
          previous.trimEnd().length >= WRAPPED_WIDTH &&
          indent(raw) <= indent(previous) &&
          !line.startsWith('Copyright');
        if (wrapped) {
          lines[lines.length - 1] += ` ${line}`;
        } else {
          lines.push(line);
        }
        previous = raw;
      }
      return lines;
    })
    .filter((lines) => lines.length > 0);
}

const indent = (line: string) => line.length - line.trimStart().length;
