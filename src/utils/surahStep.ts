import { QURAN_PLAY_ERROR } from "@/constants/QuranListen";
import { type QuranPlayError } from "@/types/quran-audio";

export const SURAH_COUNT = 114;

/** The nearest surah on in `step`'s direction that can play, if any. */
export const adjacentSurah = (
  from: number,
  step: 1 | -1,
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
