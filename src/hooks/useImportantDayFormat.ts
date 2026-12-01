import { useTranslation } from "react-i18next";

import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";

/**
 * A countdown as drawn: a word (Today and Tomorrow in a chip, or a count the
 * language says without a number), or the sentence split around its number.
 */
export type DayFigure =
  { word: string; chip: boolean } | { before: string; value: string; after: string };

/** The countdown to an occasion, spoken whole and drawn in parts. */
export const useImportantDayFormat = () => {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const useWesternNumerals = usePreferencesStore((s) => s.useWesternNumerals);

  // Whole days only: the Hijri date turns at civil midnight and awaits sighting.
  const remainingLabel = (daysRemaining: number) => {
    if (daysRemaining === 0) return t("importantDays.today");
    if (daysRemaining === 1) return t("importantDays.tomorrow");
    return t("importantDays.inDays", { count: daysRemaining });
  };

  const dayFigure = (daysRemaining: number): DayFigure => {
    if (daysRemaining <= 1) return { word: remainingLabel(daysRemaining), chip: true };
    // The translation already carries the reader's digits, so the number is
    // found in that form and the words keep the order the language writes.
    const sentence = remainingLabel(daysRemaining);
    const value = localizeDigits(String(daysRemaining), locale, useWesternNumerals);
    const at = sentence.indexOf(value);
    if (at < 0) return { word: sentence, chip: false };
    return {
      before: sentence.slice(0, at).trim(),
      value,
      after: sentence.slice(at + value.length).trim(),
    };
  };

  return { remainingLabel, dayFigure };
};
