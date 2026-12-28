/** Each word of a page by its key, "surah:ayah:word". */
export type PageWords = ReadonlyMap<string, string>;

// The Quran text font has no glyph for the open tanween at U+08F0 to U+08F2;
// it draws the same three signs at the code points of its own word list.
const FONT_TANWEEN: Readonly<Record<string, string>> = {
  "\u08F0": "\u0657",
  "\u08F1": "\u065E",
  "\u08F2": "\u0656",
};

const inFontSpelling = (word: string): string =>
  word.replace(/[\u08F0-\u08F2]/g, (mark) => FONT_TANWEEN[mark] ?? mark);

const spellingOf = (value: unknown): string | null =>
  typeof value === "object" &&
  value !== null &&
  "qpc" in value &&
  typeof value.qpc === "string" &&
  value.qpc
    ? inFontSpelling(value.qpc)
    : null;

/** A page's words file, spelled for the Quran text font. A malformed word is
 *  left out, so a lookup never gives a wrong one. */
export const parsePageWords = (raw: unknown): PageWords => {
  const words = new Map<string, string>();
  if (typeof raw !== "object" || raw === null) return words;
  for (const [key, value] of Object.entries(raw)) {
    const spelling = spellingOf(value);
    if (spelling) words.set(key, spelling);
  }
  return words;
};
