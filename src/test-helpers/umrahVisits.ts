import { UMRAH_TIMED_RITES } from "@/constants/UmrahGuide";
import type { RiteVisit } from "@/types/umrah";

const ms = (iso: string) => new Date(iso).getTime();

/** Each visit ends after it starts, and no rite crosses into the next. */
export const isOrderedVisits = (visits: readonly RiteVisit[]): boolean => {
  if (visits.some((visit) => ms(visit.leftAt) < ms(visit.enteredAt))) return false;
  const spans = UMRAH_TIMED_RITES.flatMap((rite) => {
    const own = visits.filter((visit) => visit.rite === rite);
    if (own.length === 0) return [];
    return [
      {
        start: Math.min(...own.map((visit) => ms(visit.enteredAt))),
        end: Math.max(...own.map((visit) => ms(visit.leftAt))),
      },
    ];
  });
  return spans.every((current, index) => !index || spans[index - 1].end <= current.start);
};
