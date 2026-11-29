import { useTranslation } from "react-i18next";
import { format } from "date-fns";

import { HIJRI_MONTHS_PER_YEAR } from "@/constants/Hijri";
import { MOON_PHASE_NAME_KEY } from "@/constants/MoonPhase";
import { OBSERVANCE_MARK } from "@/constants/ObservanceMarks";
import type { ObservanceDef } from "@/constants/Observances";
import { useDayMonth } from "@/hooks/useDayMonth";
import { I18N_NAMESPACE } from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { getDateLocale } from "@/utils/date";
import { localizeDigits } from "@/utils/digits";
import { isSightingDay, moonPhaseOfDay } from "@/utils/moonPhase";
import { isWeekly } from "@/utils/observances";
import type { MonthCell } from "@/utils/hijriMonthGrid";

type HijriDayMonth = { day: number; month: number };

/** The calendar's dates and spoken names, in the reader's digits. */
export const useHijriCalendarText = () => {
  const { t, i18n } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const western = usePreferencesStore((s) => s.useWesternNumerals);
  const dayMonth = useDayMonth();

  const digits = (value: number | string) => localizeDigits(String(value), locale, western);
  const dated = (date: Date, pattern: string) =>
    localizeDigits(format(date, pattern, { locale: getDateLocale(locale) }), locale, western);
  const monthName = (month: number) => t(`hijriMonths.${month - 1}`);
  // Read without fallback: a locale lacking the list keeps its own month names.
  const inDate: readonly string[] | undefined = i18n.getResource(
    locale,
    I18N_NAMESPACE,
    "hijriMonthsInDate"
  );
  /** The month's name as written after a day number. */
  const monthInDate = (month: number) => inDate?.[month - 1] ?? monthName(month);
  const weekday = (date: Date) => dated(date, "EEEE");
  const yearAh = (year: number) => t("hijriCalendar.yearAh", { year: digits(year) });
  const spokenYearAh = (year: number) => t("a11y.hijriCalendar.yearAh", { year: digits(year) });
  // The template ends each sentence, so a part's own full stop is dropped.
  const sentences = (parts: string[]) =>
    parts.length === 0
      ? ""
      : parts.reduce((first, second) =>
          t("a11y.sentences", { first: first.replace(/\.\s*$/, ""), second })
        );
  const marked = (observance: ObservanceDef) =>
    t("hijriCalendar.markedAs", {
      mark: t(OBSERVANCE_MARK[observance.observanceClass].labelKey),
      name: t(observance.nameKey),
    });

  const phaseName = (hijriDay: number) => t(MOON_PHASE_NAME_KEY[moonPhaseOfDay(hijriDay)]);
  /** The sighting line on a month's 29th, naming the month after it. */
  const sightingLine = (month: number) =>
    t("hijriCalendar.moon.sightingLine", {
      month: monthInDate((month % HIJRI_MONTHS_PER_YEAR) + 1),
    });
  /** A cell's spoken name: its date, today, the marks drawn on it, its moon. */
  const cellLabel = (cell: MonthCell, month: number, isToday: boolean) =>
    sentences([
      t("a11y.hijriCalendar.cellDate", {
        weekday: weekday(cell.gregorian),
        day: digits(cell.hijriDay),
        month: monthInDate(month),
        gregorian: dayMonth(cell.gregorian),
      }),
      ...(isToday ? [t("hijriCalendar.today")] : []),
      ...cell.observances.filter((o) => !isWeekly(o)).map(marked),
      phaseName(cell.hijriDay),
      ...(isSightingDay(cell.hijriDay) ? [t("hijriCalendar.moon.sighting")] : []),
    ]);

  /** A Hijri date with its weekday, the year as `year` writes it. */
  const dateTitle = (gregorian: Date, { day, month }: HijriDayMonth, year: string) =>
    t("hijriCalendar.dayTitle", {
      weekday: weekday(gregorian),
      day: digits(day),
      month: monthInDate(month),
      year,
    });
  const dayTitle = (cell: MonthCell, month: number, year: string) =>
    dateTitle(cell.gregorian, { day: cell.hijriDay, month }, year);
  /** A Hijri date without its weekday, the year as `year` writes it. */
  const hijriDate = ({ day, month }: HijriDayMonth, year: string) =>
    t("hijriConverter.dateLine", { day: digits(day), month: monthInDate(month), year });
  const gregorianDate = (date: Date) => dated(date, "d MMMM yyyy");
  const gregorianTitle = (date: Date) => dated(date, "EEEE d MMMM yyyy");

  return {
    digits,
    dated,
    monthName,
    yearAh,
    spokenYearAh,
    sentences,
    marked,
    cellLabel,
    dayTitle,
    dateTitle,
    hijriDate,
    gregorianDate,
    gregorianTitle,
    phaseName,
    sightingLine,
  };
};
