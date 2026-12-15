import type { Mask } from "@quran.ws/qvp-react-native";

import { HIDE_ACTION, HIDE_MASK_MODE } from "@/enums/quranReader";
import { mix } from "@/utils/colourContrast";
import type { EngineThemeColors } from "@/utils/engineTheme";
import type { AyahRef } from "@/utils/mushafAddress";

// How much of the ink a hidden word's bar takes: seen, yet quieter than text.
const HIDDEN_INK_SHARE = 0.12;

// A hidden word's bar: the page's ink thinned into its paper.
export const hiddenWordColor = ({ paperColor, defaultInk }: EngineThemeColors): string =>
  mix(paperColor, defaultInk, HIDDEN_INK_SHARE);

// A word by its place in the mushaf; the word counts from 1 in its ayah.
export type WordKey = { surah: number; ayah: number; word: number };
// A word of one engine page, with its index on that page.
export type PageWord = WordKey & { index: number };

// The first hidden word; every word after it is hidden too. Null: not hiding.
export type HideState = { cursor: WordKey } | null;

export type HideAction =
  | { type: typeof HIDE_ACTION.START; from: AyahRef }
  | { type: typeof HIDE_ACTION.NEXT_WORD; words: readonly WordKey[] }
  | { type: typeof HIDE_ACTION.NEXT_AYAH; words: readonly WordKey[] }
  | { type: typeof HIDE_ACTION.SHOW_ALL };

// Reading order across the whole mushaf.
const compare = (a: WordKey, b: WordKey) => a.surah - b.surah || a.ayah - b.ayah || a.word - b.word;

const firstFrom = <W extends WordKey>(words: readonly W[], cursor: WordKey) =>
  words.reduce<W | null>(
    (best, w) => (compare(w, cursor) >= 0 && (!best || compare(w, best) < 0) ? w : best),
    null
  );

// Moves the cursor past the first hidden word in view.
const nextWord = (cursor: WordKey, words: readonly WordKey[]): WordKey | null => {
  const shown = firstFrom(words, cursor);
  if (!shown) return null;
  const past = { ...shown, word: shown.word + 1 };
  return firstFrom(words, past) ?? past;
};

// Moves the cursor to the next ayah, or just past the last word in view.
const nextAyah = (cursor: WordKey, words: readonly WordKey[]): WordKey | null => {
  const shown = firstFrom(words, cursor);
  if (!shown) return null;
  const next = { surah: shown.surah, ayah: shown.ayah + 1, word: 1 };
  const last = words.reduce((a, b) => (compare(a, b) >= 0 ? a : b));
  return compare(next, last) > 0 ? { ...last, word: last.word + 1 } : next;
};

// The "surah:ayah" keys of the ayahs with a hidden word in view.
export const coveredAyahs = (state: HideState, words: readonly WordKey[]): Set<string> =>
  new Set(
    state
      ? words.filter((w) => compare(state.cursor, w) <= 0).map((w) => `${w.surah}:${w.ayah}`)
      : []
  );

// The first hidden word in view; null when none is hidden or not hiding.
export const firstHidden = <W extends WordKey>(state: HideState, words: readonly W[]): W | null =>
  state ? firstFrom(words, state.cursor) : null;

// Whether a word is under a bar: the first hidden word or any after it.
export const wordHidden = (state: HideState, word: WordKey): boolean =>
  state !== null && compare(state.cursor, word) <= 0;

// Whether any word of the ayah is still hidden, wherever it is printed;
// `lastWord` is its last word where known, else any later word may hide.
export const ayahHidden = (state: HideState, ref: AyahRef, lastWord?: number): boolean =>
  state !== null &&
  compare(state.cursor, { ...ref, word: lastWord ?? Number.MAX_SAFE_INTEGER }) <= 0;

// Whether a word in view is still hidden.
export const hiddenInView = (state: HideState, words: readonly WordKey[]): boolean =>
  firstHidden(state, words) !== null;

export const hideReducer = (state: HideState, action: HideAction): HideState => {
  switch (action.type) {
    case HIDE_ACTION.START:
      return { cursor: { ...action.from, word: 1 } };
    case HIDE_ACTION.SHOW_ALL:
      return null;
    case HIDE_ACTION.NEXT_WORD: {
      if (!state) return state;
      const cursor = nextWord(state.cursor, action.words);
      return cursor ? { cursor } : state;
    }
    case HIDE_ACTION.NEXT_AYAH: {
      if (!state) return state;
      const cursor = nextAyah(state.cursor, action.words);
      return cursor ? { cursor } : state;
    }
  }
};

// A page's mask: a bar over each word from the first hidden one on.
export const hideMask = (state: HideState, words: readonly PageWord[]): Mask | null => {
  if (!state) return null;
  const first = firstFrom(words, state.cursor);
  return first ? { from: first.index, mode: HIDE_MASK_MODE } : null;
};

// A page's mask before its words are known: all of it under bars, unless
// its last ayah comes before the first hidden word.
export const coveredMask = (state: HideState, lastAyah: AyahRef | null): Mask | null =>
  state && (!lastAyah || ayahHidden(state, lastAyah)) ? { from: 0, mode: HIDE_MASK_MODE } : null;
