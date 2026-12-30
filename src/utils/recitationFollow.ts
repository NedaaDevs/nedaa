import type { Highlight as EngineHighlight } from "@quran.ws/qvp-react-native";

import { ENGINE_BAND, RECITATION_GLIDE_MS } from "@/constants/QuranEngine";
import type { AyahRef, PageIndex } from "@/utils/mushafAddress";
import { pagesOfSpread, spreadOf } from "@/utils/readerSpread";
import { ayahKey } from "@/utils/quranVerse";
import { recitationStyle, type RecitedWordMark } from "@/utils/recitedWordStyle";

/** The recited word: its ayah and its 1-based number in that ayah. */
export type RecitedWord = { ayah: AyahRef; index: number };

/** The last word number of each ayah a page prints, by ayah key. */
export type PageLastWords = ReadonlyMap<string, number>;

// The engine's word key: the ayah's key and the word's 1-based number.
export const engineWordKey = (ayah: AyahRef, word: number): string => `${ayahKey(ayah)}:${word}`;

/** The last word each ayah has on a page, from the engine's word list. */
export const pageLastWords = (
  words: readonly { ayahKey: string; word: number }[]
): PageLastWords => {
  const last = new Map<string, number>();
  for (const { ayahKey: key, word } of words) {
    if (word > (last.get(key) ?? 0)) last.set(key, word);
  }
  return last;
};

type BandInputs = {
  playing: AyahRef | null;
  page: number;
  index: PageIndex;
  colour: string;
  // The band jumps to the next ayah: Reduce Motion, or a page slow to draw.
  still: boolean;
  word?: RecitedWord | null;
  // The page's words, once the engine has read them.
  lastWords?: PageLastWords | null;
  // True for a word under a bar: it gets no mark, so its place stays hidden.
  isWordHidden?: (word: RecitedWord) => boolean;
  // How a word is marked; the ayah keeps its band.
  wordMark?: RecitedWordMark;
};

/** Whether a line told for `told` is still the recited ayah's. */
export const isStillRecited = (
  told: AyahRef,
  word: RecitedWord | null,
  playing: AyahRef | null
): boolean => {
  const now = word?.ayah ?? playing;
  return now?.surah === told.surah && now.ayah === told.ayah;
};

/** Whether the page prints any of the ayah. */
export const printsAyah = (index: PageIndex, page: number, ayah: AyahRef) =>
  index.ayahsOn(page).some((at) => at.surah === ayah.surah && at.ayah === ayah.ayah);

// The word's target here: null where it is on another page, undefined where
// no word applies. A number past the ayah's last word marks the last word.
const wordTarget = (
  word: RecitedWord,
  page: number,
  index: PageIndex,
  lastWords: PageLastWords
): number | null | undefined => {
  if (!printsAyah(index, page, word.ayah)) return undefined;
  const last = lastWords.get(ayahKey(word.ayah));
  if (last == null) return undefined;
  if (word.index <= last) return word.index;
  return printsAyah(index, page + 1, word.ayah) ? null : last;
};

// The iOS view caches drawn ink by band ids, not places, so a band that jumps
// under one id is not drawn again: each target gets a band of its own.
const ownBandId = (target: string) => `${ENGINE_BAND.RECITATION}:${target}`;

// One native band tracks the recited word, or the recited ayah where no word
// applies. The ayah's band is drawn by the page that starts it.
export const recitationBand = ({
  playing,
  page,
  index,
  colour,
  still,
  word,
  lastWords,
  isWordHidden,
  wordMark,
}: BandInputs): EngineHighlight | null => {
  const style = (ms: number, mark?: RecitedWordMark) => recitationStyle({ wash: colour, ms, mark });
  const onWord = word && lastWords ? wordTarget(word, page, index, lastWords) : undefined;
  if (onWord === null) return null;
  if (word && onWord !== undefined) {
    if (isWordHidden?.({ ayah: word.ayah, index: onWord })) return null;
    const target = engineWordKey(word.ayah, onWord);
    return { id: ownBandId(target), target, style: style(0, wordMark) };
  }
  if (!playing || index.pageOf(playing.surah, playing.ayah) !== page) return null;
  const target = ayahKey(playing);
  return still
    ? { id: ownBandId(target), target, style: style(0) }
    : { id: ENGINE_BAND.RECITATION, target, style: style(RECITATION_GLIDE_MS) };
};

// The pages on screen: the page alone, or both pages of its spread.
export const shownPagesOf = (page: number, spread: boolean): number[] =>
  spread ? pagesOfSpread(spreadOf(page)) : [page];

// Where a play of the pages on screen starts: the first ayah of the page, or
// of a spread's right page, the earlier one. Null for a page the index lacks.
export const firstAyahShown = (index: PageIndex, page: number, spread: boolean) =>
  index.firstAyahOn(shownPagesOf(page, spread)[0]);

// The page to turn to so the recited ayah is on screen; null if it is.
export const followPageFor = ({
  playing,
  shown,
  index,
}: {
  playing: AyahRef | null;
  shown: readonly number[];
  index: PageIndex;
}): number | null => {
  if (!playing) return null;
  const page = index.pageOf(playing.surah, playing.ayah);
  return page == null || shown.includes(page) ? null : page;
};
