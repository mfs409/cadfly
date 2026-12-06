import type { Measure } from "./layout";

/**
 * Breaking text into lines that fit a width, for text drawn on the canvas
 * (it has no wrapping of its own that can be measured and placed).
 */

/**
 * Break text into lines no wider than a width. Lines break at spaces; a word
 * wider than the width is broken between letters. A line break in the text is
 * kept, and so is an empty line.
 *
 * @param text The text.
 * @param maxWidth The widest a line may be.
 * @param measure How wide text is.
 */
export function wrapText(text: string, maxWidth: number, measure: Measure): string[] {
  const runs: string[] = [];
  let at = 0;
  for (const paragraph of text.split("\n")) {
    let lineStart = at;
    let lineEnd = at;
    /** Close the line that is being made, starting the next at this place */
    const close = (next: number) => {
      runs.push(text.slice(lineStart, lineEnd));
      lineStart = next;
      lineEnd = next;
    };
    let wordStart = at;
    for (const word of paragraph.split(" ")) {
      const wordEnd = wordStart + word.length;
      const tried = text.slice(lineStart, wordEnd);
      if (measure(tried) <= maxWidth || lineEnd === lineStart) {
        lineEnd = wordEnd;
      } else {
        // the word does not fit after what is on the line: the line ends before the space that came before it
        close(wordStart);
        lineEnd = wordEnd;
      }
      // a word that is too wide by itself is cut where it no longer fits
      while (measure(text.slice(lineStart, lineEnd)) > maxWidth && lineEnd - lineStart > 1) {
        let n = lineEnd - lineStart - 1;
        while (n > 1 && measure(text.slice(lineStart, lineStart + n)) > maxWidth) n--;
        runs.push(text.slice(lineStart, lineStart + n));
        lineStart += n;
      }
      wordStart = wordEnd + 1;
    }
    close(at + paragraph.length);
    at += paragraph.length + 1;
  }
  return runs;
}
