import * as ExpoAlarm from "expo-alarm";

import type { AppMode } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { lightSpans } from "@/utils/phase";

type LookTimes = {
  yesterdayTimings: DayPrayerTimes | null;
  todayTimings: DayPrayerTimes | null;
  tomorrowTimings: DayPrayerTimes | null;
  twoWeeksTimings: DayPrayerTimes[] | null;
};

/** What the Android overlay needs to draw in the app's theme; moments in ms. */
export type AlarmLook = { mode: AppMode; from: number; until: number; light: number[] };

/** Every stored day once, in date order: Adaptive reaches days ahead. */
export const lookDays = (times: LookTimes): DayPrayerTimes[] => {
  const ahead = times.twoWeeksTimings ?? [times.todayTimings, times.tomorrowTimings];
  const byDate = new Map<number, DayPrayerTimes>();
  for (const day of [times.yesterdayTimings, ...ahead]) {
    if (day && !byDate.has(day.date)) byDate.set(day.date, day);
  }
  return [...byDate.values()].sort((a, b) => a.date - b.date);
};

export const buildAlarmLook = (mode: AppMode, days: readonly DayPrayerTimes[]): AlarmLook => {
  const spans = lightSpans(days);
  return {
    mode,
    from: spans?.from ?? 0,
    until: spans?.until ?? 0,
    light: spans?.light.flat() ?? [],
  };
};

/** Saves the look from the stores as they are now. */
export const syncAlarmLook = (): void => {
  const look = buildAlarmLook(
    useAppStore.getState().mode,
    lookDays(usePrayerTimesStore.getState())
  );
  ExpoAlarm.setAlarmLook(look.mode, look.from, look.until, look.light);
};

const timesChanged = (now: LookTimes, before: LookTimes): boolean =>
  now.yesterdayTimings !== before.yesterdayTimings ||
  now.todayTimings !== before.todayTimings ||
  now.tomorrowTimings !== before.tomorrowTimings ||
  now.twoWeeksTimings !== before.twoWeeksTimings;

let isRegistered = false;

// Saves the look now and after every theme or prayer-times change.
export const registerAlarmLookSync = (): void => {
  syncAlarmLook();
  if (isRegistered) return;
  isRegistered = true;
  useAppStore.subscribe((now, before) => {
    if (now.mode !== before.mode) syncAlarmLook();
  });
  usePrayerTimesStore.subscribe((now, before) => {
    if (timesChanged(now, before)) syncAlarmLook();
  });
};
