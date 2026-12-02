import { UMRAH_TIMED_RITES } from "@/constants/UmrahGuide";
import type { TimedRite } from "@/enums/umrah";
import type { RiteVisit } from "@/types/umrah";

const MINUTE_MS = 60_000;

/** A start and an end, and the whole minutes between them. */
export type TimeSpan = { start: Date; end: Date; minutes: number };

/**
 * Minutes between instants cut to the minute, as the clock shows them,
 * so any times laid end to end add up to the total.
 */
export const clockMinutesBetween = (start: Date, end: Date): number =>
  Math.max(0, Math.floor(end.getTime() / MINUTE_MS) - Math.floor(start.getTime() / MINUTE_MS));

const span = (start: Date, end: Date): TimeSpan => ({
  start,
  end,
  minutes: clockMinutesBetween(start, end),
});

/** A rite's first entry to its last exit: a pause inside counts toward it. */
const riteSpan = (visits: readonly RiteVisit[], rite: TimedRite): TimeSpan | null => {
  const own = visits.filter((visit) => visit.rite === rite);
  if (own.length === 0) return null;
  const starts = own.map((visit) => new Date(visit.enteredAt).getTime());
  const ends = own.map((visit) => new Date(visit.leftAt).getTime());
  return span(new Date(Math.min(...starts)), new Date(Math.max(...ends)));
};

const riteSpans = (visits: readonly RiteVisit[]) =>
  UMRAH_TIMED_RITES.flatMap((rite) => {
    const time = riteSpan(visits, rite);
    return time ? [{ rite, ...time }] : [];
  });

/** The visits' own minutes added up, leaving out any time between them. */
export const visitsMinutes = (visits: readonly RiteVisit[]): number =>
  visits.reduce(
    (total, visit) =>
      total + clockMinutesBetween(new Date(visit.enteredAt), new Date(visit.leftAt)),
    0
  );

/** The Umrah's time: the first Tawaf entry to the last Tahallul exit. */
export const umrahSpan = (visits: readonly RiteVisit[]): TimeSpan | null => {
  const spans = riteSpans(visits);
  const first = spans[0];
  const last = spans[spans.length - 1];
  return first && last ? span(first.start, last.end) : null;
};

/** An Umrah's total: its span, or for one resumed after an absence, its visits. */
export const umrahMinutes = (visits: readonly RiteVisit[], resumed: boolean): number =>
  resumed ? visitsMinutes(visits) : (umrahSpan(visits)?.minutes ?? 0);
