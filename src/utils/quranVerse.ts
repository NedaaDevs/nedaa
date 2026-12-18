import { BASMALA_TYPED } from "@/constants/HisnVerses";
import type { QuranRef, QuranVerseEntry } from "@/types/quran";

/** The verse table's shape: one entry per ayah, keyed `surah:ayah`. */
export type QuranVerseTable = Readonly<Record<string, QuranVerseEntry>>;

type AyahAt = { surah: number; ayah: number };

/** One quoted ayah: its words as quoted, and whether the quote is whole. */
export type QuotedAyah = { ayah: number; page: number; text: string; whole: boolean };

export const ayahKey = ({ surah, ayah }: AyahAt): string => `${surah}:${ayah}`;

const SURAHS = 114;
/** Ayahs in the longest surah, al-Baqarah. */
const LONGEST_SURAH_AYAHS = 286;

/** The ayahs a reference spans; throws on a range that names none. */
export const refAyahs = (ref: QuranRef): AyahAt[] => {
  const known = (n: number) => Number.isInteger(n) && n >= 1;
  // The length is checked before the list is built: a huge `to` would hang.
  const ayahs =
    known(ref.surah) &&
    ref.surah <= SURAHS &&
    known(ref.from) &&
    known(ref.to) &&
    ref.to <= LONGEST_SURAH_AYAHS
      ? Array.from({ length: Math.max(0, ref.to - ref.from + 1) }, (_, i) => ({
          surah: ref.surah,
          ayah: ref.from + i,
        }))
      : [];
  // An empty list would draw an empty verse in place of the typed words.
  if (ayahs.length === 0) throw new Error(`no ayahs in ${ref.surah}:${ref.from}-${ref.to}`);
  return ayahs;
};

export const isWholeAyahs = (ref: QuranRef): boolean =>
  ref.firstWord === undefined && ref.lastWord === undefined;

/** An Arabic letter: a token holding one is a word; pause marks and the hizb
 *  star are not. */
export const ARABIC_LETTER = /[ء-يٱ-ۓ]/;

/** An ayah's tokens from word `first` to `last`, with the marks between. */
const sliceWords = (text: string, first: number, last: number): string => {
  const tokens = text.split(" ").filter(Boolean);
  let word = 0;
  const kept: string[] = [];
  for (const token of tokens) {
    const isWord = ARABIC_LETTER.test(token);
    if (isWord) word += 1;
    const inside = isWord ? word >= first && word <= last : word >= first && word < last;
    if (inside) kept.push(token);
  }
  return kept.join(" ");
};

const wordCount = (text: string): number =>
  text.split(" ").filter((token) => ARABIC_LETTER.test(token)).length;

/** Each ayah a reference quotes, cut to its word range where it has one;
 *  throws on an ayah the table lacks or a word range outside the ayah. */
export const verseWords = (ref: QuranRef, table: QuranVerseTable): QuotedAyah[] =>
  refAyahs(ref).map((at) => {
    const entry = table[ayahKey(at)];
    if (!entry) throw new Error(`the verse table has no ${ayahKey(at)}`);
    const words = wordCount(entry.text);
    const first = at.ayah === ref.from ? (ref.firstWord ?? 1) : 1;
    const last = at.ayah === ref.to ? (ref.lastWord ?? words) : words;
    if (
      !Number.isInteger(first) ||
      !Number.isInteger(last) ||
      first < 1 ||
      last > words ||
      first > last
    ) {
      throw new Error(`${ayahKey(at)} has ${words} words, not ${first} to ${last}`);
    }
    return {
      ayah: at.ayah,
      page: entry.page,
      text: sliceWords(entry.text, first, last),
      whole:
        (at.ayah !== ref.from || ref.firstWord === undefined) &&
        (at.ayah !== ref.to || ref.lastWord === undefined),
    };
  });

/** Quoted ayahs as one plain line, for screen readers and copying. */
export const quotedText = (quoted: readonly QuotedAyah[]): string =>
  quoted.map((part) => part.text).join(" ");

export const verseText = (ref: QuranRef, table: QuranVerseTable): string =>
  quotedText(verseWords(ref, table));

/** `verseWords`, or null when the reference does not fit the table, so the
 *  caller draws the words as typed and never a wrong verse. */
export const quoteVerse = (ref: QuranRef, table: QuranVerseTable): QuotedAyah[] | null => {
  try {
    return verseWords(ref, table);
  } catch {
    return null;
  }
};

/** The letters Mushaf and common spelling share, to match a quote to its
 *  reference: marks, alef, yaa and hamza drop, taa marbuta reads as haa. */
export const quranSkeleton = (text: string): string =>
  text
    .replace(/\u0629/g, "\u0647")
    .replace(/[^\u0628-\u063A\u0641-\u0648]/g, "")
    .replace(/(.)\1+/g, "$1");

const FATIHA = 1;
const BASMALA_WORDS = BASMALA_TYPED.split(" ").length;

/** An ayah as the content DB stores it, less the basmala the DB opens each
 *  surah's first ayah with. Al-Fatiha keeps it: there it is the ayah. The
 *  letters are compared, because surahs 95 and 97 mark it differently. */
export const withoutBasmala = ({ surah, ayah }: AyahAt, text: string): string => {
  if (ayah !== 1 || surah === FATIHA) return text;
  const tokens = text.split(" ");
  const opening = tokens.slice(0, BASMALA_WORDS).join(" ");
  return quranSkeleton(opening) === quranSkeleton(BASMALA_TYPED)
    ? tokens.slice(BASMALA_WORDS).join(" ")
    : text;
};
