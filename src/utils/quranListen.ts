import { keyboardFilter } from "miftah";

import { SURAH_NAMES, SURAH_NAMES_LATIN } from "@/constants/Quran";
import {
  MURATTAL_STYLE,
  SURAH_DOWNLOAD_STATE,
  type SurahDownloadState,
} from "@/constants/QuranListen";

/** Every surah, in order. */
export const ALL_SURAHS: readonly number[] = Array.from({ length: 114 }, (_, i) => i + 1);

const BYTES_PER_MEGABYTE = 1024 * 1024;

/** A query finds a surah by its Latin or Arabic name or its number. */
// miftah also reads Arabic-keyboard mistypes and phonetic spellings.
export const matchesSurahQuery = (surah: number, query: string): boolean =>
  keyboardFilter(SURAH_NAMES_LATIN[surah], query) ||
  keyboardFilter(SURAH_NAMES[surah], query) ||
  keyboardFilter(String(surah), query);

/** The surahs the list shows for a query, kept to the device's when asked. */
export const visibleSurahs = ({
  query,
  onDeviceOnly,
  downloaded,
}: {
  query: string;
  onDeviceOnly: boolean;
  downloaded: readonly number[];
}): number[] => {
  const onDevice = new Set(downloaded);
  const trimmed = query.trim();
  return ALL_SURAHS.filter(
    (surah) =>
      (!onDeviceOnly || onDevice.has(surah)) &&
      (trimmed === "" || matchesSurahQuery(surah, trimmed))
  );
};

/** One surah's download state; a running transfer outranks a resume point. */
export const surahDownloadState = ({
  downloaded,
  downloading,
  paused,
}: {
  downloaded: boolean;
  downloading: boolean;
  paused: boolean;
}): SurahDownloadState => {
  if (downloaded) return SURAH_DOWNLOAD_STATE.DONE;
  if (downloading) return SURAH_DOWNLOAD_STATE.DOWNLOADING;
  if (paused) return SURAH_DOWNLOAD_STATE.PAUSED;
  return SURAH_DOWNLOAD_STATE.NONE;
};

/** A 0-1 fraction as a whole percent, never past 100. */
export const wholePercent = (fraction: number | undefined): number =>
  Math.min(100, Math.max(0, Math.round((fraction ?? 0) * 100)));

/** Bytes as megabytes for speech, to one decimal place. */
export const spokenMegabytes = (bytes: number): number =>
  Math.round((Math.max(0, bytes) / BYTES_PER_MEGABYTE) * 10) / 10;

/** Whether a recitation style is Murattal, the usual one. */
export const isMurattal = (style: string): boolean => style.toLowerCase() === MURATTAL_STYLE;

/** The locale key of a recitation style, such as Murattal. */
export const recitationStyleKey = (style: string): string =>
  `quran.listen.style.${style.toLowerCase()}`;
