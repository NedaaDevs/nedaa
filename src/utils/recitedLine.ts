import type { AyahRef } from "@/utils/mushafAddress";

export type TextLine = { text: string; y: number; height: number };

// Only tokens with a letter are words: ornaments, stop signs and verse numbers
// stand between them.
const wordsIn = (text: string): number =>
  text.split(/\s+/).filter((part) => /\p{L}/u.test(part)).length;

/**
 * The wrapped line that shows a word of an ayah, in a block that flows several
 * ayahs together. `word` counts from 1; null when the block has no such word.
 */
export const recitedLineIn = (
  lines: readonly TextLine[],
  ayahs: readonly (AyahRef & { text: string })[],
  at: AyahRef,
  word: number
): TextLine | null => {
  const own = ayahs.findIndex((a) => a.surah === at.surah && a.ayah === at.ayah);
  if (own < 0) return null;
  const before = ayahs.slice(0, own).reduce((sum, a) => sum + wordsIn(a.text), 0);
  let seen = 0;
  for (const line of lines) {
    seen += wordsIn(line.text);
    if (seen >= before + word) return line;
  }
  return null;
};
