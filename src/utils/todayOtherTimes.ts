import { parseISO } from "date-fns";

import {
  OTHER_TIMING,
  PRAYER_ID,
  TODAY_NIGHT_TIMES,
  type OtherTimingName,
} from "@/constants/Prayer";
import type { DayPrayerTimes } from "@/types/prayerTimes";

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
