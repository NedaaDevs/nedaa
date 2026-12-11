import type { Href } from "expo-router";
import { parseISO } from "date-fns";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PRAYER_ID } from "@/constants/Prayer";
import locationStore from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { athkarPeriodAt, isAthkarPeriod } from "@/utils/athkarPeriodRule";
import type { AthkarPeriod, AthkarPeriodNow } from "@/utils/athkarPeriodRule";
import { currentTime } from "@/utils/date";
import { waitForHydration } from "@/utils/storeHydration";

// A stored-times load that stalls must not hold the Athkar store for good.
const TIMES_HYDRATION_TIMEOUT_MS = 5000;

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
