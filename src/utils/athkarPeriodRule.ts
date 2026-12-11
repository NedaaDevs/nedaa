import { parse, parseISO, subDays } from "date-fns";
import { fromZonedTime } from "date-fns-tz";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import { PRAYER_ID } from "@/constants/Prayer";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { dateToInt, timestampToDateInt } from "@/utils/date";

// The athkar period rule on its own, with no store, so the widget snapshot can use it.

export type AthkarPeriod = typeof ATHKAR_TYPE.MORNING | typeof ATHKAR_TYPE.EVENING;

/**
 * The period on now, the day (yyyyMMdd) whose boundary opened it, and when
 * the other one starts if the times say.
 */
export type AthkarPeriodNow = {
  period: AthkarPeriod;
  day: number;
  next: { period: AthkarPeriod; at: Date } | null;
};

export const isAthkarPeriod = (value: unknown): value is AthkarPeriod =>
  value === ATHKAR_TYPE.MORNING || value === ATHKAR_TYPE.EVENING;

type Start = { period: AthkarPeriod; at: Date; day: number };

const otherPeriod = (period: AthkarPeriod): AthkarPeriod =>
  period === ATHKAR_TYPE.MORNING ? ATHKAR_TYPE.EVENING : ATHKAR_TYPE.MORNING;

const isoDate = (day: number) => {
  const digits = String(day);
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
};

const dayBefore = (day: number) =>
  dateToInt(subDays(parse(String(day), "yyyyMMdd", new Date()), 1));

const readable = (at: Date) => !Number.isNaN(at.getTime());

const DAY_MS = 24 * 60 * 60 * 1000;

// Morning opens at Fajr and evening at Asr. A day without either, as at high
// latitudes, splits at its own noon instead.
const startsOf = (day: DayPrayerTimes, timezone: string): Start[] => {
  const morning = parseISO(day.timings[PRAYER_ID.FAJR]);
  const evening = parseISO(day.timings[PRAYER_ID.ASR]);
  const byTimes = readable(morning) && readable(evening);
  const date = isoDate(day.date);
  return [
    {
      period: ATHKAR_TYPE.MORNING,
      at: byTimes ? morning : fromZonedTime(`${date}T00:00:00`, timezone),
      day: day.date,
    },
    {
      period: ATHKAR_TYPE.EVENING,
      at: byTimes ? evening : fromZonedTime(`${date}T12:00:00`, timezone),
      day: day.date,
    },
  ];
};

const sortedStarts = (days: readonly (DayPrayerTimes | null)[], timezone: string) =>
  days
    .flatMap((day) => (day ? startsOf(day, timezone) : []))
    .sort((a, b) => a.at.getTime() - b.at.getTime());

// With no prayer times, the clock's noon splits the calendar day.
const byClock = (now: Date, timezone: string): AthkarPeriodNow => {
  const day = timestampToDateInt(now.getTime() / 1000, timezone);
  const noon = fromZonedTime(`${isoDate(day)}T12:00:00`, timezone);
  return {
    period: now.getTime() < noon.getTime() ? ATHKAR_TYPE.MORNING : ATHKAR_TYPE.EVENING,
    day,
    next: null,
  };
};

/** The period at `now` by the days' Fajr and Asr; a start counts at once. */
export const athkarPeriodAt = (
  now: Date,
  days: readonly (DayPrayerTimes | null)[],
  timezone: string
): AthkarPeriodNow => {
  const starts = sortedStarts(days, timezone);
  if (starts.length === 0) return byClock(now, timezone);

  const ahead = starts.findIndex(({ at }) => at.getTime() > now.getTime());
  // Before the first start, its period holds back only to a day before the
  // second start; times that far ahead are stale and the clock decides.
  if (ahead === 0 && (starts.length < 2 || now.getTime() < starts[1].at.getTime() - DAY_MS)) {
    return byClock(now, timezone);
  }
  if (ahead === -1) {
    // The last start holds until the one before it comes round a day later;
    // past that the stored times are stale and the clock decides.
    const last = starts[starts.length - 1];
    const before = starts[starts.length - 2];
    const lapsed = before === undefined || now.getTime() >= before.at.getTime() + DAY_MS;
    return lapsed ? byClock(now, timezone) : { period: last.period, day: last.day, next: null };
  }
  const { period, at, day } = starts[ahead];
  const next = { period, at };
  if (ahead > 0) return { period: starts[ahead - 1].period, day: starts[ahead - 1].day, next };
  // Before the first known start: the night before a Fajr is the day before.
  return {
    period: otherPeriod(period),
    day: period === ATHKAR_TYPE.MORNING ? dayBefore(day) : day,
    next,
  };
};

/** A stretch of time in one period, credited to `day`; `until` is not part of it. */
export type AthkarSpan = { from: number; until: number; period: AthkarPeriod; day: number };

/**
 * The stretches over which athkarPeriodAt reads the stored times rather than the
 * clock, in order. Outside them, the clock's noon split decides.
 */
export const athkarSpans = (
  days: readonly (DayPrayerTimes | null)[],
  timezone: string
): AthkarSpan[] => {
  const starts = sortedStarts(days, timezone);
  if (starts.length < 2) return [];
  const [first, second] = starts;
  const last = starts[starts.length - 1];
  const before = starts[starts.length - 2];
  const spans: AthkarSpan[] = [
    // The night before the first start, back to a day before the second.
    {
      from: second.at.getTime() - DAY_MS,
      until: first.at.getTime(),
      period: otherPeriod(first.period),
      day: first.period === ATHKAR_TYPE.MORNING ? dayBefore(first.day) : first.day,
    },
    ...starts.slice(0, -1).map((start, i) => ({
      from: start.at.getTime(),
      until: starts[i + 1].at.getTime(),
      period: start.period,
      day: start.day,
    })),
    // The last start holds until the one before it comes round a day later.
    {
      from: last.at.getTime(),
      until: before.at.getTime() + DAY_MS,
      period: last.period,
      day: last.day,
    },
  ];
  return spans.filter((span) => span.from < span.until);
};
