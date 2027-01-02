import { format } from "date-fns";
import { toZonedTime } from "date-fns-tz";
import { useTranslation } from "react-i18next";

import { useShownPlace } from "@/contexts/ShownPlaceContext";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { getDateLocale } from "@/utils/date";
import { localizeDigits } from "@/utils/digits";
import { hijriDateAtPlace } from "@/utils/hijriDay";

/** Today's two dates as the app writes them. */
export type TodayDates = {
  hijri: string;
  /** The Hijri day and month, without the year. */
  hijriDay: string;
  gregorian: string;
};

/** Today's Hijri and Gregorian dates in the shown place's day, Hijri moved by
 * `offset` days, or by the saved correction when none is given. */
export const useTodayDates = (offset?: number): TodayDates => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const savedOffset = useAppStore((state) => state.hijriDaysOffset);
  const useWesternNumerals = usePreferencesStore((state) => state.useWesternNumerals);
  const ownTimezone = useLocationStore((state) => state.locationDetails.timezone);
  const timezone = useShownPlace()?.city.timezone ?? ownTimezone;
  // Re-renders on the minute so the dates turn over at midnight; a store
  // screenshot holds its seeded moment instead.
  const now = useTodayClock();

  const days = offset ?? savedOffset;
  const digits = (text: string) => localizeDigits(text, locale, useWesternNumerals);
  const zonedNow = toZonedTime(now, timezone);
  const dateLocale = getDateLocale(locale);

  const hijri = hijriDateAtPlace(now, timezone, days);

  const hijriDay = `${hijri.day} ${t(`hijriMonths.${hijri.month - 1}`)}`;

  return {
    hijri: digits(`${hijriDay} ${hijri.year}`),
    hijriDay: digits(hijriDay),
    gregorian: t("today.gregorianDate", {
      day: format(zonedNow, "EEEE", { locale: dateLocale }),
      date: digits(format(zonedNow, "d MMMM yyyy", { locale: dateLocale })),
    }),
  };
};
