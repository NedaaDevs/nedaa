import { QURAN_PLAY_ERROR, SURAH_STEP, type SurahStep } from "@/constants/QuranListen";
import { type QuranPlayError } from "@/types/quran-audio";

export const SURAH_COUNT = 114;

/** The nearest surah on in `step`'s direction that can play, if any. */
export const adjacentSurah = (
  from: number,
  step: SurahStep,
  playable: (surah: number) => boolean
): number | null => {
  for (let surah = from + step; surah >= 1 && surah <= SURAH_COUNT; surah += step) {
    if (playable(surah)) return surah;
  }
  return null;
};

/** A failed saved file is the download's fault; a stream, the connection's. */
export const playErrorOf = (url: string): QuranPlayError =>
  url.startsWith("file:") ? QURAN_PLAY_ERROR.DOWNLOAD : QURAN_PLAY_ERROR.STREAM;

/**
 * The step a move between two tracks of a looping queue took: the shorter way
 * round. In a queue of two the move reads the same both ways, as a step on.
 */
export const stepBetween = (from: number, to: number, length: number): SurahStep =>
  (to - from + length) % length <= length / 2 ? SURAH_STEP.NEXT : SURAH_STEP.PREVIOUS;
