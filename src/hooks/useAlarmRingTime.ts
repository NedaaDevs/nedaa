import { useTranslation } from "react-i18next";

import { useAlarmNextRing } from "@/hooks/useAlarmArmed";
import { useAlarmOn } from "@/hooks/useAlarmOn";
import { useClockTime, type ClockFace, type ClockTime } from "@/hooks/useClockTime";
import type { AlarmType } from "@/types/alarm";
import { deviceTimeZone } from "@/utils/date";

const DAY_MS = 24 * 60 * 60 * 1000;

/** When an alarm next rings: its day, its clock time, and both as one line. */
export type AlarmRingTime = {
  /** Today, Tomorrow, or the weekday. */
  day: string;
  /** The clock time alone, drawn and spoken. */
  time: ClockFace;
  /** The day and the time together, drawn and spoken. */
  line: ClockTime;
};

/** Midnight at the start of `date`'s day on the device's clock. */
const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** Draws any ring moment as its day, its clock time, and both as one line; the day counts from `now`. */
export const useRingLine = () => {
  const { t, i18n } = useTranslation();
  const clock = useClockTime();

  return (rings: Date, now = new Date()): AlarmRingTime => {
    const days = Math.round((startOfDay(rings) - startOfDay(now)) / DAY_MS);
    const day =
      days === 0
        ? t("alarm.settings.today")
        : days === 1
          ? t("alarm.settings.tomorrow")
          : rings.toLocaleDateString(i18n.language, { weekday: "long" });

    const time = clock(rings, deviceTimeZone());
    return {
      day,
      time,
      line: {
        shown: t("alarm.settings.firesAt", { day, time: time.shown }),
        spoken: t("alarm.settings.firesAt", { day, time: time.spoken }),
      },
    };
  };
};

/** An On alarm's next real ring on the device clock; null if off or unarmed. */
export const useAlarmRingTime = (type: AlarmType): AlarmRingTime | null => {
  const on = useAlarmOn(type);
  const ringLine = useRingLine();
  const next = useAlarmNextRing(type, new Date().getTime());
  if (!on || next === null) return null;
  return ringLine(new Date(next));
};
