import { ATHKAR_TEXT_VERSES, isAthkarVerseKey } from "@/constants/AthkarData";
import { DHIKR_PART, DHIKR_TEXT } from "@/constants/AthkarSession";
import { AYAH_END } from "@/constants/Quran";
import {
  BASMALA,
  BASMALA_TYPED,
  HISN_VERSES,
  isBasmalaBefore,
  SURAH_NAME,
  type HisnSpan,
} from "@/constants/HisnVerses";
import type { HisnAthkar } from "@/types/hisnMuslim";
import type { QuranRef } from "@/types/quran";
import { rawText, type DhikrText } from "@/utils/athkarText";
import { ARABIC_LETTER } from "@/utils/quranVerse";

/** A stretch of a dhikr: words as written, or a verse by reference with the
 *  words its source types for it. */
export type DhikrPart =
  | { kind: typeof DHIKR_PART.WORDS; text: string }
  | { kind: typeof DHIKR_PART.VERSE; verse: QuranRef; typed: string };

type VerseSpan = { start: number; end: number; inner: string };

/** A verse opens at ﴿ and closes at ﴾; one left open closes where the
 *  quoted saying closes, at "))", or at the end of the text. */
const SPAN = new RegExp(
  `${AYAH_END.OPEN}([^${AYAH_END.CLOSE}]*?)(${AYAH_END.CLOSE}|(?=\\)\\))|$)`,
  "g"
);

export const findVerseSpans = (text: string): VerseSpan[] =>
  [...text.matchAll(SPAN)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    inner: match[1].trim(),
  }));

const OPENER_OF: Record<string, string> = { ")": "(", "]": "[" };
const OPENERS = new Set(Object.values(OPENER_OF));

/** Drops each bracket whose partner sits in another piece, by position;
 *  a saying's "((" and "))" pair as two single brackets each. */
const dropUnpaired = (text: string): string => {
  const chars = [...text.trim()];
  const open: number[] = [];
  const unpaired = new Set<number>();
  chars.forEach((char, i) => {
    if (OPENERS.has(char)) open.push(i);
    else if (!OPENER_OF[char]) return;
    else if (chars[open.at(-1) ?? -1] === OPENER_OF[char]) open.pop();
    else unpaired.add(i);
  });
  open.forEach((i) => unpaired.add(i));
  if (unpaired.size === 0) return chars.join("");
  return chars
    .filter((_, i) => !unpaired.has(i))
    .join("")
    .replace(/ {2,}/g, " ")
    .replace(/^[\s.،]+/, "")
    .trim();
};

const words = (text: string): DhikrPart[] => {
  const kept = dropUnpaired(text);
  return ARABIC_LETTER.test(kept) ? [{ kind: DHIKR_PART.WORDS, text: kept }] : [];
};

/** A dhikr cut into words and the verses `spans` names, in order; when the
 *  brackets, the list or a listed basmala disagree, the words stay as written. */
export const dhikrParts = (arabic: string, spans: readonly HisnSpan[]): DhikrPart[] => {
  const asWritten = [{ kind: DHIKR_PART.WORDS, text: arabic }];
  const found = findVerseSpans(arabic);
  if (found.length === 0 || found.length !== spans.length) return asWritten;
  const parts: DhikrPart[] = [];
  let from = 0;
  for (const [i, span] of found.entries()) {
    const entry = spans[i];
    if (entry === SURAH_NAME) continue;
    const basmala = isBasmalaBefore(entry);
    let before = arabic.slice(from, span.start).trimEnd();
    if (basmala) {
      if (!before.endsWith(BASMALA_TYPED)) return asWritten;
      before = before.slice(0, -BASMALA_TYPED.length);
    }
    parts.push(...words(before));
    if (basmala) parts.push({ kind: DHIKR_PART.VERSE, verse: BASMALA, typed: BASMALA_TYPED });
    const verse = basmala ? entry.verse : entry;
    parts.push({ kind: DHIKR_PART.VERSE, verse, typed: span.inner });
    from = span.end;
  }
  parts.push(...words(arabic.slice(from)));
  return parts;
};

/** A Hisn al-Muslim row's words, with the verses the row quotes. */
export const hisnText = (
  row: Pick<HisnAthkar, "id" | "arabicText"> & { translation: string | null }
): DhikrText => rawText(row.arabicText, row.translation, HISN_VERSES[row.id]);

/** A dhikr's Arabic as words and verses: a built-in verse draws whole. */
export const arabicParts = (text: DhikrText, arabic: string): DhikrPart[] => {
  if (text.kind === DHIKR_TEXT.KEY) {
    return isAthkarVerseKey(text.key)
      ? [{ kind: DHIKR_PART.VERSE, verse: ATHKAR_TEXT_VERSES[text.key], typed: arabic }]
      : [{ kind: DHIKR_PART.WORDS, text: arabic }];
  }
  return dhikrParts(arabic, text.verses ?? []);
};
