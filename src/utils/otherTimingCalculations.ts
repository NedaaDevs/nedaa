import { addMinutes, parseISO } from "date-fns";

import { OTHER_TIMING, type OtherTimingId } from "@/constants/Prayer";
import type { DuhaTimePreference } from "@/types/notification";
import type { DayPrayerTimes } from "@/types/prayerTimes";

const ISHRAQ_OFFSET_MINUTES = 15;
const DUHA_FORENOON_FRACTION = 0.25;

export const calculateIshraq = (sunriseISO: string): Date => {
  const sunrise = parseISO(sunriseISO);
  return addMinutes(sunrise, ISHRAQ_OFFSET_MINUTES);
};

export const calculateDuha = (sunriseISO: string, dhuhrISO: string): Date => {
  const sunrise = parseISO(sunriseISO);
  const dhuhr = parseISO(dhuhrISO);
  const duration = dhuhr.getTime() - sunrise.getTime();
  return new Date(sunrise.getTime() + duration * DUHA_FORENOON_FRACTION);
};

/** Duha's span on a day, from Ishraq to Dhuhr; null when either time is missing. */
export const duhaWindow = (day: DayPrayerTimes): { start: Date; end: Date } | null => {
  if (!day.otherTimings.sunrise || !day.timings.dhuhr) return null;
  return { start: calculateIshraq(day.otherTimings.sunrise), end: parseISO(day.timings.dhuhr) };
};

const DAY_SHIFTS = [-1, 0, 1] as const;

/**
 * Where a device-clock hour and minute fall against a window that may cross
 * device midnight: the day that puts it inside, or the nearest edge.
 */
export const timeInWindow = (
  window: { start: Date; end: Date },
  hour: number,
  minute: number
): { at: Date; inside: boolean } => {
  const placed = DAY_SHIFTS.map((shift) => {
    const candidate = new Date(window.start);
    candidate.setDate(candidate.getDate() + shift);
    candidate.setHours(hour, minute, 0, 0);
    const at =
      candidate < window.start ? window.start : candidate > window.end ? window.end : candidate;
    return { at, off: Math.abs(candidate.getTime() - at.getTime()) };
  });
  const nearest = placed.reduce((best, next) => (next.off < best.off ? next : best));
  return { at: nearest.at, inside: nearest.off === 0 };
};

/**
 * When a time that can remind falls on a day. Duha is the chosen hour and minute, held inside
 * Ishraq to Dhuhr, or a quarter of the forenoon when none is chosen.
 */
export const otherTimingTime = (
  timingId: OtherTimingId,
  day: DayPrayerTimes,
  duhaTime: DuhaTimePreference | null = null
): Date | null => {
  switch (timingId) {
    case OTHER_TIMING.ISHRAQ:
      return day.otherTimings.sunrise ? calculateIshraq(day.otherTimings.sunrise) : null;
    case OTHER_TIMING.DUHA: {
      const window = duhaWindow(day);
      if (!window) return null;
      if (!duhaTime) return calculateDuha(day.otherTimings.sunrise, day.timings.dhuhr);
      return timeInWindow(window, duhaTime.hour, duhaTime.minute).at;
    }
    case OTHER_TIMING.MIDNIGHT:
    case OTHER_TIMING.FIRST_THIRD:
    case OTHER_TIMING.LAST_THIRD:
    case OTHER_TIMING.IMSAK:
      return day.otherTimings[timingId] ? parseISO(day.otherTimings[timingId]) : null;
    default:
      return null;
  }
};
