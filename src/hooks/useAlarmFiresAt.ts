import { useShallow } from "zustand/react/shallow";

import { FIRED_LEDGER } from "@/constants/FiredPrayerGuard";
import { type AlarmRingTime, useRingLine } from "@/hooks/useAlarmRingTime";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { readLedger } from "@/services/firedPrayerLedger";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { AlarmType, TimingConfig } from "@/types/alarm";
import {
  alarmCandidates,
  type StoredPrayerDays,
  withoutRungOccurrences,
} from "@/utils/alarmScheduler";
import { pickNextTrigger } from "@/utils/alarmTrigger";
import { toScheduledAlarmType } from "@/utils/alarmTypes";

/** The scheduler's next unrung ring with `timing`; null when none is stored. */
export const nextAlarmAt = (
  alarmType: AlarmType,
  timing: TimingConfig,
  days: StoredPrayerDays,
  now: number
): Date | null => {
  const unrung = withoutRungOccurrences(
    alarmCandidates(alarmType, days),
    timing,
    toScheduledAlarmType(alarmType),
    readLedger(FIRED_LEDGER.ALARMS, now),
    now
  );
  return pickNextTrigger(unrung, timing, now)?.triggerDate ?? null;
};

/** The next ring with `timing`, re-read each minute; null when no stored day has one. */
export const useAlarmFiresAt = (
  alarmType: AlarmType,
  timing: TimingConfig
): AlarmRingTime | null => {
  const ringLine = useRingLine();
  const now = useMinuteClock();
  const days = usePrayerTimesStore(
    useShallow(({ todayTimings, tomorrowTimings, twoWeeksTimings }) => ({
      todayTimings,
      tomorrowTimings,
      twoWeeksTimings,
    }))
  );

  const at = nextAlarmAt(alarmType, timing, days, now.getTime());
  return at ? ringLine(at, now) : null;
};
