import type { TFunction } from "i18next";

import { ALARM_TIMING_MODE, ALARM_TYPE } from "@/constants/Alarm";
import type { AlarmType, TimingConfig } from "@/types/alarm";

/** When the alarm rings, in a sentence: at the prayer or so many minutes before. */
export const alarmTimingSummary = (type: AlarmType, timing: TimingConfig, t: TFunction) => {
  if (type === ALARM_TYPE.FRIDAY) {
    return t("prayerDetail.alarm.summary.fridayBefore", { count: timing.minutesBefore });
  }
  return timing.mode === ALARM_TIMING_MODE.AT_PRAYER_TIME
    ? t("prayerDetail.alarm.summary.atPrayer")
    : t("prayerDetail.alarm.summary.before", { count: timing.minutesBefore });
};
