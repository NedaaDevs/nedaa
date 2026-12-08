import type { QuranRef } from "@/types/quran";

/** Brackets that hold a surah's name, not its words; they stay in the text. */
export const SURAH_NAME = "surah-name" as const;

/** The basmala as 1:1 gives it: its four words, without the ayah's number. */
export const BASMALA: QuranRef = { surah: 1, from: 1, to: 1, firstWord: 1, lastWord: 4 };

/** The basmala as the rows type it, outside the brackets, before a surah. */
export const BASMALA_TYPED = "بسم الله الرحمن الرحيم";

const BASMALA_BEFORE = "basmala-before" as const;

/** A surah the row recites after typing the basmala before its brackets. */
export type BasmalaBefore = { kind: typeof BASMALA_BEFORE; verse: QuranRef };

export const basmalaBefore = (verse: QuranRef): BasmalaBefore => ({
  kind: BASMALA_BEFORE,
  verse,
});

/** What one pair of ornate brackets in a Hisn al-Muslim row holds. */
export type HisnSpan = QuranRef | typeof SURAH_NAME | BasmalaBefore;

export const isBasmalaBefore = (span: HisnSpan): span is BasmalaBefore =>
  typeof span === "object" && "kind" in span && span.kind === BASMALA_BEFORE;

/** The verse a span's brackets hold, or null for a surah's name. */
export const spanVerse = (span: HisnSpan): QuranRef | null => {
  if (span === SURAH_NAME) return null;
  return isBasmalaBefore(span) ? span.verse : span;
};

const KURSI: QuranRef = { surah: 2, from: 255, to: 255 };
const QULS: readonly QuranRef[] = [
  { surah: 112, from: 1, to: 4 },
  { surah: 113, from: 1, to: 5 },
  { surah: 114, from: 1, to: 6 },
];
const QULS_AFTER_BASMALA = QULS.map(basmalaBefore);
const RIDING: QuranRef = { surah: 43, from: 13, to: 14, firstWord: 12 };

/** Verses quoted in `assets/db/hisn-muslim.db`, by athkar row id: one entry
 *  per pair of ornate brackets in the row's Arabic, in reading order. */
export const HISN_VERSES: Readonly<Record<number, readonly HisnSpan[]>> = {
  4: [{ surah: 3, from: 190, to: 200 }],
  50: [{ surah: 23, from: 14, to: 14, firstWord: 18 }],
  70: QULS_AFTER_BASMALA,
  71: [KURSI],
  74: [{ surah: 3, from: 159, to: 159, firstWord: 19, lastWord: 26 }],
  75: [KURSI],
  76: QULS_AFTER_BASMALA,
  99: QULS_AFTER_BASMALA,
  100: [KURSI],
  101: [{ surah: 2, from: 285, to: 286 }],
  110: [SURAH_NAME],
  135: [{ surah: 57, from: 3, to: 3 }],
  206: [RIDING],
  207: [RIDING],
  235: [{ surah: 2, from: 201, to: 201, firstWord: 4 }],
  236: [{ surah: 2, from: 158, to: 158, lastWord: 6 }],
};
