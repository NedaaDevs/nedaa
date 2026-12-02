import { formatInTimeZone } from "date-fns-tz";

import { UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import type { UmrahFinish } from "@/enums/umrah";
import type { ActiveProgress, UmrahRecord } from "@/types/umrah";
import { HijriNative } from "@/utils/date";
import { clockMinutesBetween, umrahMinutes, umrahSpan } from "@/utils/umrahTime";

type RecordInput = {
  id: string;
  /** Progress whose open visit is already closed. */
  progress: ActiveProgress;
  /** When the Umrah ended, for one with no timed visit. */
  end: Date;
  finishedBy: UmrahFinish;
};

/** The record of a finished Umrah, dated by the day it began in Makkah. */
export const buildUmrahRecord = ({ id, progress, end, finishedBy }: RecordInput): UmrahRecord => {
  const legacy = progress.legacyStartedAt;
  const resumed = progress.resumedAfterAbsence === true;
  const timed = umrahSpan(progress.visits);
  const start = legacy ? new Date(legacy) : (timed?.start ?? end);
  const finish = legacy ? end : (timed?.end ?? end);
  const hijri = HijriNative.fromTimestamp(Math.floor(start.getTime() / 1000), UMRAH_TIME_ZONE);

  return {
    id,
    startedAt: start.toISOString(),
    completedAt: finish.toISOString(),
    durationMinutes: legacy
      ? clockMinutesBetween(start, finish)
      : umrahMinutes(progress.visits, resumed),
    hijriDate: `${hijri.day} ${hijri.month} ${hijri.year}`,
    gregorianDate: formatInTimeZone(start, UMRAH_TIME_ZONE, "yyyy-MM-dd"),
    visits: legacy ? null : progress.visits,
    originalVisits: null,
    correctedAt: null,
    finishedBy,
    seen: false,
    resumed,
  };
};
