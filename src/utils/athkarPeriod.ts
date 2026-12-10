import type { Href } from "expo-router";
import { parse, parseISO, subDays } from "date-fns";
import { fromZonedTime } from "date-fns-tz";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PRAYER_ID } from "@/constants/Prayer";
import locationStore from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { currentTime, dateToInt, timestampToDateInt } from "@/utils/date";
import { waitForHydration } from "@/utils/storeHydration";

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

// A stored-times load that stalls must not hold the Athkar store for good.
const TIMES_HYDRATION_TIMEOUT_MS = 5000;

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
  const starts = days
    .flatMap((day) => (day ? startsOf(day, timezone) : []))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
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

/** Whether `at` is a day's own Fajr or Asr, not a noon split. */
export const isPrayerStart = (at: Date, days: readonly (DayPrayerTimes | null)[]) =>
  days.some(
    (day) =>
      day !== null &&
      [PRAYER_ID.FAJR, PRAYER_ID.ASR].some(
        (prayer) => parseISO(day.timings[prayer]).getTime() === at.getTime()
      )
  );

/** The athkar period now, from the stored prayer times. */
export const currentAthkarNow = (): AthkarPeriodNow => {
  const { yesterdayTimings, todayTimings, tomorrowTimings } = usePrayerTimesStore.getState();
  const { timezone } = locationStore.getState().locationDetails;
  return athkarPeriodAt(currentTime(), [yesterdayTimings, todayTimings, tomorrowTimings], timezone);
};

/** True once the stored prayer times and the place have loaded; false after the cap. */
export const athkarTimesLoaded = async (): Promise<boolean> => {
  let loaded = true;
  const options = { timeoutMs: TIMES_HYDRATION_TIMEOUT_MS, onTimeout: () => (loaded = false) };
  await Promise.all([
    waitForHydration(usePrayerTimesStore.persist, options),
    waitForHydration(locationStore.persist, options),
  ]);
  return loaded;
};

/** Calls `onChange` when the stored prayer times or the place change. */
export const subscribeAthkarTimes = (onChange: () => void): (() => void) => {
  const stops = [usePrayerTimesStore.subscribe(onChange), locationStore.subscribe(onChange)];
  return () => stops.forEach((stop) => stop());
};

/** Whether two readings name the same period, day and next start. */
export const samePeriodNow = (a: AthkarPeriodNow, b: AthkarPeriodNow) =>
  a.period === b.period && a.day === b.day && a.next?.at.getTime() === b.next?.at.getTime();

export const currentAthkarPeriod = (): AthkarPeriod => currentAthkarNow().period;

/** The day progress, completion and the streak are kept under now. */
export const currentAthkarDay = (): number => currentAthkarNow().day;

/** The Athkar tab opened on `period`; `opened` names the tap that asked. */
export const athkarPeriodHref = (period: AthkarPeriod, opened: string) =>
  ({
    pathname: BACK_DESTINATION.ATHKAR.href,
    params: { period, opened },
  }) as const satisfies Href;

export type OpenedPeriod = { period: AthkarPeriod; key: string };

/** The period a link asked the Athkar tab to open, or null. */
export const parseOpenedPeriod = (params: {
  period?: string | string[];
  opened?: string | string[];
}): OpenedPeriod | null => {
  const { period, opened } = params;
  if (!isAthkarPeriod(period) || typeof opened !== "string") return null;
  return { period, key: opened };
};
