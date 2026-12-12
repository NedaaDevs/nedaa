import { UMRAH_TIMED_RITES, UMRAH_TOO_LONG_HOURS } from "@/constants/UmrahGuide";
import { UMRAH_TIME_EDGE, type TimedRite, type UmrahTimeEdge } from "@/enums/umrah";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";
import { riteSpan } from "@/utils/umrahTime";

const MINUTE_MS = 60_000;

/** Minutes each rite's start and end move by; a rite left out stays put. */
export type CorrectionEdits = Partial<Record<TimedRite, Record<UmrahTimeEdge, number>>>;

/** How far, in minutes, one time may move: never across a neighbouring rite. */
export type EdgeBounds = { min: number; max: number };

/** A time a correction moved. */
export type CorrectionChange = { rite: TimedRite; edge: UmrahTimeEdge; from: Date; to: Date };

const at = (iso: string) => new Date(iso).getTime();

/** Where a rite's first entry and last exit sit among the visits. */
const edgeIndexes = (visits: readonly RiteVisit[], rite: TimedRite) => {
  let first = -1;
  let last = -1;
  visits.forEach((visit, index) => {
    if (visit.rite !== rite) return;
    if (first < 0 || at(visit.enteredAt) < at(visits[first].enteredAt)) first = index;
    if (last < 0 || at(visit.leftAt) > at(visits[last].leftAt)) last = index;
  });
  return first < 0 ? null : { first, last };
};

const shifted = (iso: string, minutes: number) =>
  new Date(at(iso) + minutes * MINUTE_MS).toISOString();

/** The visits with each rite's first entry and last exit moved. */
export const correctedVisits = (
  visits: readonly RiteVisit[],
  edits: CorrectionEdits
): RiteVisit[] => {
  const moved = visits.map((visit) => ({ ...visit }));
  for (const rite of UMRAH_TIMED_RITES) {
    const edit = edits[rite];
    const edges = edgeIndexes(visits, rite);
    if (!edit || !edges) continue;
    const { first, last } = edges;
    moved[first].enteredAt = shifted(visits[first].enteredAt, edit[UMRAH_TIME_EDGE.START]);
    moved[last].leftAt = shifted(visits[last].leftAt, edit[UMRAH_TIME_EDGE.END]);
  }
  return moved;
};

const neighbour = (visits: readonly RiteVisit[], rite: TimedRite, step: -1 | 1) => {
  const order = UMRAH_TIMED_RITES;
  for (let index = order.indexOf(rite) + step; index >= 0 && index < order.length; index += step) {
    const span = riteSpan(visits, order[index]);
    if (span) return span;
  }
  return null;
};

/** How far a rite's first start or last end moves: to a neighbour or now. */
// With no neighbour on that side, it reaches as far as the rite's time limit.
export const edgeBounds = (
  visits: readonly RiteVisit[],
  edits: CorrectionEdits,
  rite: TimedRite,
  edge: UmrahTimeEdge,
  now: Date
): EdgeBounds => {
  const edges = edgeIndexes(visits, rite);
  if (!edges) return { min: 0, max: 0 };
  const moved = correctedVisits(visits, edits);
  const reach = UMRAH_TOO_LONG_HOURS[rite] * 60 * MINUTE_MS;
  const current = edits[rite]?.[edge] ?? 0;
  const start = edge === UMRAH_TIME_EDGE.START;
  const original = start ? at(visits[edges.first].enteredAt) : at(visits[edges.last].leftAt);
  const before = neighbour(moved, rite, -1)?.end.getTime();
  const after = neighbour(moved, rite, 1)?.start.getTime();
  const low = start ? (before ?? original - reach) : at(moved[edges.last].enteredAt);
  const high = Math.min(
    start ? at(moved[edges.first].leftAt) : (after ?? original + reach),
    now.getTime()
  );
  // A time already past a neighbour stays where it is allowed to be.
  return {
    min: Math.min(Math.ceil((low - original) / MINUTE_MS), current),
    max: Math.max(Math.floor((high - original) / MINUTE_MS), current),
  };
};

/** Each start or end the record's correction moved, in the rites' order. */
export const correctionChanges = (record: UmrahRecord): CorrectionChange[] => {
  const { originalVisits, visits } = record;
  if (!originalVisits || !visits) return [];
  return UMRAH_TIMED_RITES.flatMap((rite) => {
    const was = riteSpan(originalVisits, rite);
    const now = riteSpan(visits, rite);
    if (!was || !now) return [];
    const changes: CorrectionChange[] = [];
    if (was.start.getTime() !== now.start.getTime()) {
      changes.push({ rite, edge: UMRAH_TIME_EDGE.START, from: was.start, to: now.start });
    }
    if (was.end.getTime() !== now.end.getTime()) {
      changes.push({ rite, edge: UMRAH_TIME_EDGE.END, from: was.end, to: now.end });
    }
    return changes;
  });
};

/** A record with rite times, not yet corrected: it may be corrected once. */
export const isCorrectable = (record: UmrahRecord): boolean =>
  record.visits !== null && record.visits.length > 0 && record.correctedAt === null;
