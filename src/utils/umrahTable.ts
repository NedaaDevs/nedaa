import { UMRAH_TIMED_RITES } from "@/constants/UmrahGuide";
import { UMRAH_TABLE_ROW, type TimedRite } from "@/enums/umrah";
import type { UmrahRecord } from "@/types/umrah";
import { correctionChanges } from "@/utils/umrahCorrection";
import {
  clockMinutesBetween,
  riteTimeOf,
  umrahMinutes,
  umrahSpan,
  type RiteTime,
  type TimeSpan,
} from "@/utils/umrahTime";

/** A rite's line, or the rest between two rites. */
export type TableRow =
  | {
      kind: typeof UMRAH_TABLE_ROW.RITE;
      rite: TimedRite;
      time: RiteTime;
      /** The record's correction moved this rite's start or end. */
      corrected: boolean;
    }
  | { kind: typeof UMRAH_TABLE_ROW.REST; after: TimedRite; before: TimedRite; minutes: number };

/** The time table of a finished Umrah: its lines, then its total. */
export type RecordTable = {
  rows: TableRow[];
  /** No range for a resumed Umrah: it would hold the days away. */
  total: { minutes: number; span: TimeSpan | null };
};

/** True when a rite starts a clock minute or more before the one before it ended. */
const overlaps = (previousEnd: Date, start: Date) => clockMinutesBetween(start, previousEnd) > 0;

/**
 * A record's rites and rests, adding up to its total; null for an old one, or
 * one whose rites overlap, where no lines could add up.
 */
// A resumed Umrah has no rests: one could hold the days away.
export const recordTable = (record: UmrahRecord): RecordTable | null => {
  const { visits, resumed } = record;
  if (visits === null) return null;
  const moved = new Set(correctionChanges(record).map((change) => change.rite));
  const rows: TableRow[] = [];
  let previous: { rite: TimedRite; end: Date } | null = null;
  for (const rite of UMRAH_TIMED_RITES) {
    const time = riteTimeOf(visits, rite, resumed);
    if (!time) continue;
    if (previous && !resumed) {
      if (overlaps(previous.end, time.start)) return null;
      const minutes = clockMinutesBetween(previous.end, time.start);
      rows.push({ kind: UMRAH_TABLE_ROW.REST, after: previous.rite, before: rite, minutes });
    }
    rows.push({ kind: UMRAH_TABLE_ROW.RITE, rite, time, corrected: moved.has(rite) });
    previous = { rite, end: time.end };
  }
  const span = resumed ? null : umrahSpan(visits);
  return { rows, total: { minutes: umrahMinutes(visits, resumed), span } };
};
