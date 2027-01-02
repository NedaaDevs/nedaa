import { addDays, subDays } from "date-fns";
import { toZonedTime } from "date-fns-tz";

import { PLACE_DAYS } from "@/constants/Places";
import type { useAppScheme } from "@/contexts/SchemeContext";
import { AppMode } from "@/enums/app";
import type { ManualLocation } from "@/types/location";
import type { SavedPlace } from "@/types/places";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { isDarkMode } from "@/utils/appearance";
import { dateToInt } from "@/utils/date";
import type { StoredDays } from "@/utils/phase";

/** Decimals kept of a typed point: about 100 m, where times do not differ. */
const POINT_DECIMALS = 3;

/** The same city, or the same typed point, always gets the same id. */
export const savedPlaceOf = (city: ManualLocation): SavedPlace => {
  const point = [city.latitude, city.longitude].map((at) => at.toFixed(POINT_DECIMALS)).join(",");
  return { id: city.cityId === null ? point : String(city.cityId), city };
};

/** The dates (YYYYMMDD) a place needs at `now`, from yesterday there. */
export const placeDates = (now: Date, timezone: string): number[] => {
  const today = toZonedTime(now, timezone);
  const count = PLACE_DAYS.before + 1 + PLACE_DAYS.after;
  return Array.from({ length: count }, (_, i) =>
    dateToInt(addDays(subDays(today, PLACE_DAYS.before), i))
  );
};

/** Yesterday, today and tomorrow there, out of a place's days in order. */
export const daysAround = (days: DayPrayerTimes[], now: Date, timezone: string): StoredDays => {
  const [yesterday, today, tomorrow] = placeDates(now, timezone).map(
    (date) => days.find((day) => day.date === date) ?? null
  );
  return { yesterday, today, tomorrow };
};

/** How a place is drawn: by its own day and night, unless the app is set to stay light or dark. */
export const placeMode = (mode: AppMode, scheme: ReturnType<typeof useAppScheme>): AppMode =>
  mode === AppMode.SYSTEM && !isDarkMode(mode, scheme) ? AppMode.ADAPTIVE : mode;

/** The first missing month of each year with a missing date: what to fetch. */
export const missingMonths = (
  dates: number[],
  stored: DayPrayerTimes[]
): { year: number; month: number }[] => {
  const held = new Set(stored.map((day) => day.date));
  const firstOfYear = new Map<number, number>();
  for (const date of dates) {
    const year = Math.floor(date / 10000);
    const month = Math.floor(date / 100) % 100;
    if (!held.has(date) && !firstOfYear.has(year)) firstOfYear.set(year, month);
  }
  return [...firstOfYear].map(([year, month]) => ({ year, month }));
};
