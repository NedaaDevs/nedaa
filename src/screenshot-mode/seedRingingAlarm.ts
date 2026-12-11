import * as ExpoAlarm from "expo-alarm";

import { ALARM_TYPE } from "@/constants/Alarm";
import { forgetAlarmHandled } from "@/hooks/useAlarmDeepLink";
import { ScheduledAlarmType } from "@/enums/alarm";
import type { ReliableAlarmsSeed } from "@/screenshot-mode/presets/reliable-alarms";
import { SCREENSHOT_ALARM_ID } from "@/screenshot-mode/shotAlarm";
import { useAlarmStore } from "@/stores/alarm";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { DEFAULT_SNOOZE_CONFIG } from "@/types/alarm";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { PRAYER_ID } from "@/constants/Prayer";

// A minute late, so the alarm route counts it as ringing on any clock; the
// shot's status bar shows the ringing time this much on.
export const RANG_FOR_MS = 60_000;

/**
 * Leaves a Fajr alarm ringing for the alarm route to open: a record whose
 * trigger has passed, carrying the seeded prayer moment, and Fajr settings
 * that ask for the seeded task. Returns the alarm's id.
 */
export const seedRingingAlarm = (seed: ReliableAlarmsSeed, now: number): string => {
  // An earlier shot may have stopped it; the alarm screen would then go home.
  forgetAlarmHandled(SCREENSHOT_ALARM_ID);
  useAlarmStore.setState((state) => ({
    scheduledAlarms: {
      ...state.scheduledAlarms,
      [SCREENSHOT_ALARM_ID]: {
        alarmId: SCREENSHOT_ALARM_ID,
        alarmType: ScheduledAlarmType.FAJR,
        title: "",
        triggerTime: now - RANG_FOR_MS,
        liveActivityId: null,
        snoozeCount: 0,
        prayerMoment: { at: seed.ringsAt, timezone: seed.timezone },
      },
    },
  }));
  useAlarmSettingsStore.getState().updateSettings(ALARM_TYPE.FAJR, {
    tasks: [seed.task],
    snooze: DEFAULT_SNOOZE_CONFIG,
  });
  return SCREENSHOT_ALARM_ID;
};

/** The seed, ringing at the Fajr of the day loaded for the shot. */
export const ringingAtFajr = (
  seed: ReliableAlarmsSeed,
  day: DayPrayerTimes
): ReliableAlarmsSeed => ({
  ...seed,
  ringsAt: Date.parse(day.timings[PRAYER_ID.FAJR]),
  timezone: day.timezone,
});

/** Drops the seeded alarm, so a shot of another screen does not open on it. */
export const clearRingingAlarm = (): void => {
  if (useAlarmStore.getState().scheduledAlarms[SCREENSHOT_ALARM_ID] === undefined) return;
  // The iOS alarm screen leaves its looping sound playing when it closes.
  ExpoAlarm.stopAllAlarmEffects();
  useAlarmStore.setState((state) => {
    const { [SCREENSHOT_ALARM_ID]: _seeded, ...rest } = state.scheduledAlarms;
    return { scheduledAlarms: rest };
  });
};
