import type { TFunction } from "i18next";
import appStore from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";

export const formatNumberToLocale = (str: string) =>
  localizeDigits(
    str,
    appStore.getState().locale,
    usePreferencesStore.getState().useWesternNumerals
  );

const BYTES_PER_MB = 1024 * 1024;

/** Whole megabytes in the locale's digits, without the unit. */
export const wholeMegabytes = (bytes: number): string =>
  formatNumberToLocale(String(Math.round(bytes / BYTES_PER_MB)));

/** A size in whole megabytes, with its unit. */
export const wholeMegabytesLabel = (bytes: number, t: TFunction): string =>
  t("quran.download.sizeMB", { size: wholeMegabytes(bytes) });

// File size with localized digits and unit label (e.g. "12.3 م ب" in Arabic).
export const formatFileSizeLocale = (bytes: number, t: TFunction): string => {
  const units = ["bytes", "kb", "mb", "gb"] as const;
  if (bytes <= 0) return `${formatNumberToLocale("0")} ${t("common.units.bytes")}`;
  const k = 1024;
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const value = parseFloat((bytes / Math.pow(k, i)).toFixed(2));
  return `${formatNumberToLocale(String(value))} ${t(`common.units.${units[i]}`)}`;
};
