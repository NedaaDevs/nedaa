import { useTranslation } from "react-i18next";
import { parseISO } from "date-fns";

import { FAST_PRAYERS, FAST_TIMES_STATE } from "@/constants/HijriCalendar";
import { useClockTime, type ClockTime } from "@/hooks/useClockTime";
import { useHijriCalendarText } from "@/hooks/useHijriCalendarText";
import { usePlace } from "@/hooks/usePlace";
import { useStoredPrayerDay } from "@/hooks/useStoredPrayerDay";
import { useTodayClock } from "@/hooks/useTodayClock";
import type { MonthCell } from "@/utils/hijriMonthGrid";
import { isFastDay } from "@/utils/observances";
import { prayerNameKey } from "@/utils/prayerName";

export type FastDayRow = {
  id: (typeof FAST_PRAYERS)[number]["id"];
  name: string;
  /** What the time marks: the fast's beginning or its end. */
  role: string;
  /** Undefined while the day is read. */
  time?: ClockTime;
  /** The time still to come first, on today only. */
  next: boolean;
  /** The row as a screen reader says it, with the time in words. */
  label: string;
};

export type FastDay =
  | { state: typeof FAST_TIMES_STATE.READING; title: string; rows: FastDayRow[] }
  | { state: typeof FAST_TIMES_STATE.STORED; title: string; rows: FastDayRow[]; spoken: string }
  | { state: typeof FAST_TIMES_STATE.MISSING; title: string; spoken: string };

/**
 * A fast day's Fajr and Maghrib from its stored prayer day, in that day's own
 * zone; null on a day with no fast. A day with none stored shows no time.
 */
export const useFastTimes = (cell: MonthCell, month: number, isToday: boolean): FastDay | null => {
  const { t } = useTranslation();
  const clock = useClockTime();
  const { sentences } = useHijriCalendarText();
  const { city } = usePlace();
  const now = useTodayClock();
  const fast = isFastDay(cell.observances, month);
  // `cell.gregorian` carries the offset, so it keys the day the reader sees.
  const day = useStoredPrayerDay(fast ? cell.gregorian : null);
  if (!fast) return null;

  const join = (parts: string[]) =>
    parts.reduce((first, second) => t("a11y.join", { first, second }));
  const title = city
    ? t("hijriCalendar.fastTimes.title", { city })
    : t("hijriCalendar.fastTimes.titleNoCity");

  if (day === null) {
    return {
      state: FAST_TIMES_STATE.MISSING,
      title,
      spoken: sentences([title, t("hijriCalendar.fastTimes.notAvailable")]),
    };
  }

  // Only Dhuhr is renamed on a Friday, so neither name reads the weekday.
  const named = FAST_PRAYERS.map(({ id, roleKey }) => ({
    id,
    name: t(prayerNameKey(id, false)),
    role: t(roleKey),
  }));
  if (day === undefined) {
    return {
      state: FAST_TIMES_STATE.READING,
      title,
      rows: named.map((row) => ({ ...row, next: false, label: join([row.name, row.role]) })),
    };
  }

  const moments = named.map((row) => ({ ...row, moment: parseISO(day.timings[row.id]) }));
  const upcoming = isToday ? moments.find(({ moment }) => now < moment)?.id : undefined;
  const nextLabel = t("hijriCalendar.fastTimes.next");
  const rows = moments.map(({ moment, ...row }) => {
    const time = clock(moment, day.timezone);
    const next = row.id === upcoming;
    const label = join([row.name, row.role, ...(next ? [nextLabel] : []), time.spoken]);
    return { ...row, time, next, label };
  });
  return {
    state: FAST_TIMES_STATE.STORED,
    title,
    rows,
    spoken: sentences([title, ...rows.map(({ label }) => label)]),
  };
};
