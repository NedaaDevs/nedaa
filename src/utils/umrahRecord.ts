import { formatInTimeZone } from "date-fns-tz";

import { UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import type { UmrahFinish } from "@/enums/umrah";
import type { ActiveProgress, RiteVisit, UmrahRecord } from "@/types/umrah";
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

/** The Hijri and Gregorian day an Umrah began on, in Makkah. */
const makkahDates = (start: Date) => {
  const hijri = HijriNative.fromTimestamp(Math.floor(start.getTime() / 1000), UMRAH_TIME_ZONE);
  return {
    hijriDate: `${hijri.day} ${hijri.month} ${hijri.year}`,
    gregorianDate: formatInTimeZone(start, UMRAH_TIME_ZONE, "yyyy-MM-dd"),
  };
};

/** The record of a finished Umrah, dated by the day it began in Makkah. */
export const buildUmrahRecord = ({ id, progress, end, finishedBy }: RecordInput): UmrahRecord => {
  const legacy = progress.legacyStartedAt;
  const resumed = progress.resumedAfterAbsence === true;
  const timed = umrahSpan(progress.visits);
  const start = legacy ? new Date(legacy) : (timed?.start ?? end);
  const finish = legacy ? end : (timed?.end ?? end);

  return {
    id,
    startedAt: start.toISOString(),
    completedAt: finish.toISOString(),
    durationMinutes: legacy
      ? clockMinutesBetween(start, finish)
      : umrahMinutes(progress.visits, resumed),
    ...makkahDates(start),
    visits: legacy ? null : progress.visits,
    originalVisits: null,
    correctedAt: null,
    finishedBy,
    seen: false,
    resumed,
  };
};

/** The record with its times corrected; its first times are kept beside. */
export const correctUmrahRecord = (
  record: UmrahRecord,
  visits: RiteVisit[],
  at: Date
): UmrahRecord => {
  const span = umrahSpan(visits);
  const start = span?.start ?? new Date(record.startedAt);
  return {
    ...record,
    startedAt: start.toISOString(),
    completedAt: (span?.end ?? new Date(record.completedAt)).toISOString(),
    durationMinutes: umrahMinutes(visits, record.resumed),
    ...makkahDates(start),
    visits,
    originalVisits: record.visits,
    correctedAt: at.toISOString(),
  };
};
