import { parseISO } from "date-fns";

import {
  OTHER_TIMING,
  PRAYER_ID,
  TODAY_NIGHT_TIMES,
  type OtherTimingName,
} from "@/constants/Prayer";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { isRamadanAt } from "@/utils/hijriDay";

const MINUTE_MS = 60_000;

const minuteOf = (iso: string) => Math.floor(parseISO(iso).getTime() / MINUTE_MS);

/**
 * The other times Today lists under its prayers. Sunset leads only when the
 * method sets Maghrib apart from it; in the same minute it repeats Maghrib's card.
 */
export const todayOtherTimes = (day: DayPrayerTimes): OtherTimingName[] => {
  const sunset = minuteOf(day.otherTimings[OTHER_TIMING.SUNSET]);
  const maghrib = minuteOf(day.timings[PRAYER_ID.MAGHRIB]);
  return sunset === maghrib ? [...TODAY_NIGHT_TIMES] : [OTHER_TIMING.SUNSET, ...TODAY_NIGHT_TIMES];
};

/** One other time, by name, at its ISO instant, read in its own day's zone. */
export type LeadOtherTime = {
  name: typeof OTHER_TIMING.SUNRISE | typeof OTHER_TIMING.IMSAK;
  at: string;
  timezone: string;
};

/**
 * The time the closed list shows: sunrise, or from Isha to Fajr before a day of
 * Ramadan, that day's Imsak. The fast's own day decides, so the eve of the first
 * fast shows it and the night after the last does not.
 */
export const leadOtherTime = (
  day: DayPrayerTimes,
  following: DayPrayerTimes | null,
  now: Date,
  hijriOffset: number
): LeadOtherTime => {
  const imsak = following?.otherTimings[OTHER_TIMING.IMSAK];
  const night = now >= parseISO(day.timings[PRAYER_ID.ISHA]);
  if (night && imsak && isRamadanAt(parseISO(imsak), following.timezone, hijriOffset)) {
    return { name: OTHER_TIMING.IMSAK, at: imsak, timezone: following.timezone };
  }
  return {
    name: OTHER_TIMING.SUNRISE,
    at: day.otherTimings[OTHER_TIMING.SUNRISE],
    timezone: day.timezone,
  };
};
