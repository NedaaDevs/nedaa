import type { TFunction } from "i18next";
import { keyboardFilter } from "miftah";

import { SURAH_NAMES, SURAH_NAMES_LATIN } from "@/constants/Quran";
import {
  MURATTAL_STYLE,
  SURAH_DOWNLOAD_STATE,
  type SurahDownloadState,
} from "@/constants/QuranListen";
import type { QuranRecitation } from "@/types/quran-audio";
import { formatNumberToLocale } from "@/utils/number";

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
  queued = false,
  heldForWifi = false,
  failed = false,
  paused,
}: {
  downloaded: boolean;
  downloading: boolean;
  queued?: boolean;
  heldForWifi?: boolean;
  failed?: boolean;
  paused: boolean;
}): SurahDownloadState => {
  if (downloaded) return SURAH_DOWNLOAD_STATE.DONE;
  if (downloading) return SURAH_DOWNLOAD_STATE.DOWNLOADING;
  if (queued) return heldForWifi ? SURAH_DOWNLOAD_STATE.WAITING_WIFI : SURAH_DOWNLOAD_STATE.WAITING;
  if (failed) return SURAH_DOWNLOAD_STATE.FAILED;
  if (paused) return SURAH_DOWNLOAD_STATE.PAUSED;
  return SURAH_DOWNLOAD_STATE.NONE;
};

/** Whether a tap on the control would start, resume or retry a download. */
export const canStartDownload = (state: SurahDownloadState): boolean =>
  state === SURAH_DOWNLOAD_STATE.NONE ||
  state === SURAH_DOWNLOAD_STATE.PAUSED ||
  state === SURAH_DOWNLOAD_STATE.FAILED;

/** A surah's file size from its recitation; 0 when it is not known. */
export const surahBytesOf = (
  recitation: QuranRecitation | null | undefined,
  surah: number
): number => Math.max(0, recitation?.surahBytes?.[surah - 1] ?? 0);

/** A 0-1 fraction as a whole percent, never past 100. */
export const wholePercent = (fraction: number | undefined): number =>
  Math.min(100, Math.max(0, Math.round((fraction ?? 0) * 100)));

/** Bytes as megabytes for speech, to one decimal place. */
export const spokenMegabytes = (bytes: number): number =>
  Math.round((Math.max(0, bytes) / BYTES_PER_MEGABYTE) * 10) / 10;

/** A size for speech: megabytes under a gigabyte, gigabytes from one. */
export const spokenSize = (t: TFunction, bytes: number): string => {
  const gigabytes = Math.max(0, bytes) / (BYTES_PER_MEGABYTE * 1024);
  return gigabytes >= 1
    ? t("a11y.quran.listen.sizeGigabytes", {
        size: formatNumberToLocale(String(Math.round(gigabytes * 10) / 10)),
      })
    : t("a11y.quran.listen.sizeMegabytes", {
        size: formatNumberToLocale(String(spokenMegabytes(bytes))),
      });
};

/** "Download Al-Kahf, 24 megabytes": the spoken label of a surah's download. */
export const downloadSpokenLabel = (t: TFunction, name: string, bytes: number): string =>
  bytes > 0
    ? t("a11y.quran.listen.downloadSurahNamed", {
        name,
        size: formatNumberToLocale(String(spokenMegabytes(bytes))),
      })
    : t("a11y.quran.listen.downloadSurahUnsized", { name });

/** Whether a recitation style is Murattal, the usual one. */
export const isMurattal = (style: string): boolean => style.toLowerCase() === MURATTAL_STYLE;

/** The locale key of a recitation style, such as Murattal. */
export const recitationStyleKey = (style: string): string =>
  `quran.listen.style.${style.toLowerCase()}`;

/** A recitation style's name in the app's language, or as recorded when it has none. */
export const styleLabel = (t: TFunction, style: string): string =>
  t(recitationStyleKey(style), style);

/** "Reciter · style", or the style alone while the reciter is unknown. */
export const voiceLine = (t: TFunction, name: string, style: string): string => {
  const label = styleLabel(t, style);
  return name ? t("quran.listen.downloads.voice", { name, style: label }) : label;
};

/** Spoken parts joined in order, the empty ones left out. */
export const joinSpoken = (t: TFunction, parts: readonly (string | null | undefined)[]): string => {
  const [head = "", ...rest] = parts.filter((part): part is string => Boolean(part));
  return rest.reduce((first, second) => t("a11y.join", { first, second }), head);
};

/** "N surahs on this device": the one wording of a saved count. */
export const surahsOnDevice = (t: TFunction, count: number): string =>
  t("quran.listen.surahsOnDevice", { count });

/** A transfer's line and its spoken form; none when saved or idle. */
export const downloadStateLine = (
  t: TFunction,
  state: SurahDownloadState,
  fraction: number | undefined
): { line: string; spoken: string } | null => {
  const percent = formatNumberToLocale(String(wholePercent(fraction)));
  switch (state) {
    case SURAH_DOWNLOAD_STATE.DOWNLOADING:
      return {
        line: t("quran.listen.rowState.downloading", { percent }),
        spoken: t("a11y.quran.listen.state.downloading", { percent }),
      };
    // After a relaunch a paused surah's fraction is not known; 0% would be false.
    case SURAH_DOWNLOAD_STATE.PAUSED:
      return fraction === undefined
        ? {
            line: t("quran.listen.rowState.pausedNoPercent"),
            spoken: t("a11y.quran.listen.state.pausedNoPercent"),
          }
        : {
            line: t("quran.listen.rowState.paused", { percent }),
            spoken: t("a11y.quran.listen.state.paused", { percent }),
          };
    case SURAH_DOWNLOAD_STATE.WAITING:
      return {
        line: t("quran.listen.rowState.waiting"),
        spoken: t("a11y.quran.listen.state.waiting"),
      };
    case SURAH_DOWNLOAD_STATE.WAITING_WIFI:
      return {
        line: t("quran.listen.rowState.waitingWifi"),
        spoken: t("a11y.quran.listen.state.waitingWifi"),
      };
    case SURAH_DOWNLOAD_STATE.FAILED:
      return {
        line: t("quran.listen.rowState.failed"),
        spoken: t("a11y.quran.listen.state.failed"),
      };
    default:
      return null;
  }
};
