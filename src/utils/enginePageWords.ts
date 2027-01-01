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

// The words file's spellings: the Quran text font's, and the plain one an
// Arabic voice reads correctly.
const SPELLING = { FONT: "qpc", PLAIN: "rasm_imlai" } as const;

const spellingOf = (
  value: unknown,
  spelling: (typeof SPELLING)[keyof typeof SPELLING]
): string | null => {
  if (typeof value !== "object" || value === null) return null;
  const text: unknown = Reflect.get(value, spelling);
  return typeof text === "string" && text ? text : null;
};

/** A page's words file, spelled for the Quran text font. A malformed word is
 *  left out, so a lookup never gives a wrong one. */
export const parsePageWords = (raw: unknown): PageWords => {
  const words = new Map<string, string>();
  if (typeof raw !== "object" || raw === null) return words;
  for (const [key, value] of Object.entries(raw)) {
    const spelling = spellingOf(value, SPELLING.FONT);
    if (spelling) words.set(key, inFontSpelling(spelling));
  }
  return words;
};

/** What a screen reader speaks for each ayah of a page, by "surah:ayah": its
 *  words here in the plain spelling. An ayah with a malformed word is left
 *  out. */
export const parseSpokenAyahs = (raw: unknown): ReadonlyMap<string, string> => {
  const ayahs = new Map<string, { word: number; text: string | null }[]>();
  if (typeof raw !== "object" || raw === null) return new Map();
  for (const [key, value] of Object.entries(raw)) {
    const [surah, ayah, word] = key.split(":");
    const ayahKey = `${surah}:${ayah}`;
    const words = ayahs.get(ayahKey) ?? [];
    words.push({ word: Number(word), text: spellingOf(value, SPELLING.PLAIN) });
    ayahs.set(ayahKey, words);
  }
  const spoken = new Map<string, string>();
  for (const [key, words] of ayahs) {
    if (words.some(({ text }) => text === null)) continue;
    const inOrder = words.sort((a, b) => a.word - b.word);
    spoken.set(key, inOrder.map(({ text }) => text).join(" "));
  }
  return spoken;
};
