import { differenceInDays, differenceInHours } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";

import { LONG_ABSENCE_DAYS, UMRAH_AWAY_HOURS, UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import { UMRAH_RESUME, type UmrahResume } from "@/enums/umrah";
import type { ActiveProgress } from "@/types/umrah";
import { umrahMinutes } from "@/utils/umrahTime";

const DAY_MS = 86_400_000;

const latest = (a: string, b: string) => (new Date(a) > new Date(b) ? a : b);

/** Closes the open visit, never before it was entered. */
export const closeVisit = (progress: ActiveProgress, at: string): ActiveProgress => {
  const open = progress.openVisit;
  if (!open) return progress;
  return {
    ...progress,
    visits: [
      ...progress.visits,
      { rite: open.rite, enteredAt: open.enteredAt, leftAt: latest(at, open.enteredAt) },
    ],
    openVisit: null,
  };
};

/** Where the guide finds the person, from the time since their last step. */
export const umrahResumeOf = (progress: ActiveProgress | null, now: Date): UmrahResume => {
  if (!progress) return UMRAH_RESUME.NOT_STARTED;
  const lastStep = new Date(progress.updatedAt);
  if (differenceInDays(now, lastStep) >= LONG_ABSENCE_DAYS) return UMRAH_RESUME.LONG_ABSENCE;
  if (differenceInHours(now, lastStep) >= UMRAH_AWAY_HOURS) return UMRAH_RESUME.AWAY;
  return UMRAH_RESUME.IN_PROGRESS;
};

/** Days on Makkah's calendar between two instants: 11 PM to 1 AM is one. */
export const makkahDaysBetween = (from: Date, to: Date): number => {
  const day = (date: Date) =>
    Date.parse(`${formatInTimeZone(date, UMRAH_TIME_ZONE, "yyyy-MM-dd")}T00:00:00Z`);
  return Math.round((day(to) - day(from)) / DAY_MS);
};

/** Whether finishing at the last step saves a time above zero, as the record counts it. */
export const hasTimedSomething = (progress: ActiveProgress): boolean => {
  if (progress.legacyStartedAt !== null) return true;
  const { visits } = closeVisit(progress, progress.updatedAt);
  return umrahMinutes(visits, progress.resumedAfterAbsence === true) > 0;
};
