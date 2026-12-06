import {
  UMRAH_COUNTED_RITES,
  UMRAH_TIMED_RITES,
  UMRAH_TOO_LONG_HOURS,
} from "@/constants/UmrahGuide";
import type { CountedRite, StageId, TimedRite } from "@/enums/umrah";
import type { ActiveProgress, RiteVisit } from "@/types/umrah";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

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

/** True for a stage the guide times: Tawaf, Sa'i and Tahallul. */
export const isTimedRite = (id: StageId | undefined): id is TimedRite =>
  (UMRAH_TIMED_RITES as readonly (StageId | undefined)[]).includes(id);

/** The visits made to one rite. */
export const visitsOf = (visits: readonly RiteVisit[], rite: TimedRite): RiteVisit[] =>
  visits.filter((visit) => visit.rite === rite);

/** A rite's first entry to its last exit: a pause inside counts toward it. */
export const riteSpan = (visits: readonly RiteVisit[], rite: TimedRite): TimeSpan | null => {
  const own = visitsOf(visits, rite);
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

const isCountedRite = (rite: TimedRite): rite is CountedRite => UMRAH_COUNTED_RITES.includes(rite);

/** The rite under way, once its open visit has run past its limit unasked. */
// Timed from this visit's entry: no end can be set before it.
export const tooLongRite = (progress: ActiveProgress, now: Date): TimedRite | null => {
  const open = progress.openVisit;
  if (!open || open.asked) return null;
  const limit = UMRAH_TOO_LONG_HOURS[open.rite] * HOUR_MS;
  return now.getTime() - new Date(open.enteredAt).getTime() >= limit ? open.rite : null;
};

/**
 * A rite's time, and whether its clock range is shown beside it. `start` and
 * `end` are its first entry and last exit; `minutes` spans them only when
 * `ranged`, else it is the visits added up.
 */
export type RiteTime = TimeSpan & { ranged: boolean };

/**
 * A rite's time as the guide shows it. In an Umrah resumed after an absence
 * it is its visits added up, with no range: one would cross the days away.
 */
export const riteTime = (
  progress: ActiveProgress,
  visits: readonly RiteVisit[],
  rite: TimedRite
): RiteTime | null => riteTimeOf(visits, rite, progress.resumedAfterAbsence === true);

/** A rite's time from its visits alone, as a saved record keeps them. */
export const riteTimeOf = (
  visits: readonly RiteVisit[],
  rite: TimedRite,
  resumed: boolean
): RiteTime | null => {
  const whole = riteSpan(visits, rite);
  if (!whole) return null;
  if (!resumed) return { ...whole, ranged: true };
  return { ...whole, minutes: visitsMinutes(visitsOf(visits, rite)), ranged: false };
};

/** Where an end set by hand may fall, and the last lap counted to offer. */
export type EndTimeBounds = { earliest: Date; latest: Date; lastLap: Date | null };

/**
 * No end before the visit or its latest lap, nor after now; a now that
 * precedes the visit leaves the entry as the only end.
 */
export const endTimeBounds = (progress: ActiveProgress, now: Date): EndTimeBounds | null => {
  const open = progress.openVisit;
  if (!open) return null;
  const laps: readonly string[] = isCountedRite(open.rite) ? progress.laps[open.rite] : [];
  const entered = new Date(open.enteredAt);
  // Laps from an earlier visit or after now (the clock moved back) are left
  // out; of the rest the latest counts, whatever order they were kept in.
  const lastLap = laps
    .map((iso) => new Date(iso))
    .filter((at) => at >= entered && at <= now)
    .reduce<Date | null>((latest, at) => (latest === null || at > latest ? at : latest), null);
  const floor = lastLap ?? entered;
  return { earliest: floor, latest: now > floor ? now : floor, lastLap };
};

/** The time held between the bounds. */
export const clampToBounds = (at: Date, bounds: EndTimeBounds): Date => {
  if (at < bounds.earliest) return bounds.earliest;
  return at > bounds.latest ? bounds.latest : at;
};
