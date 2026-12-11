import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { isPrayerStart } from "@/utils/athkarPeriod";
import { athkarPeriodAt, type AthkarPeriod } from "@/utils/athkarPeriodRule";

/**
 * When the period after the session shown starts, by the rule that opens it.
 * Undefined when the session shown is not the current period, or when the
 * next start is not a real Fajr or Asr.
 */
export const useAthkarNextLine = (shown: AthkarPeriod): string | undefined => {
  const { t } = useTranslation();
  const now = useMinuteClock();
  const days = usePrayerTimesStore(
    useShallow((state) => [state.yesterdayTimings, state.todayTimings, state.tomorrowTimings])
  );
  const timezone = useLocationStore((state) => state.locationDetails.timezone);
  const { period, next } = athkarPeriodAt(now, days, timezone);
  if (period !== shown || !next || !isPrayerStart(next.at, days)) return undefined;
  return t(
    next.period === ATHKAR_TYPE.MORNING ? "athkar.done.nextMorning" : "athkar.done.nextEvening"
  );
};
