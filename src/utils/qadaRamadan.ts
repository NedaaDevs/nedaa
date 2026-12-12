import { RAMADAN_MONTH } from "@/constants/Hijri";
import { hijriDateAtPlace } from "@/utils/hijriDay";

/**
 * The latest Ramadan that has begun, then the one before it, as Hijri years.
 * Today is the Hijri day the app shows: the place's day, moved by the user's
 * adjustment. During Ramadan the first is the Ramadan under way.
 */
export const recentRamadanYears = (args: {
  now: Date;
  timezone: string;
  hijriDaysOffset: number;
}): readonly [number, number] => {
  const { now, timezone, hijriDaysOffset } = args;
  const today = hijriDateAtPlace(now, timezone, hijriDaysOffset);
  const latest = today.month >= RAMADAN_MONTH ? today.year : today.year - 1;
  return [latest, latest - 1];
};
