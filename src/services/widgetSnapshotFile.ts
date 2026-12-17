import { addDays, startOfDay } from "date-fns";
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { Directory, File, Paths } from "expo-file-system";

import { athkarPeriodAt, athkarSpans } from "@/utils/athkarPeriodRule";
import type { AthkarSpan } from "@/utils/athkarPeriodRule";
import { dateToInt } from "@/utils/date";
import { writeFileSync } from "@/utils/writeFileSync";

import type { AthkarWidgetSnapshotData } from "@/services/athkar-db";
import type { QadaWidgetLedger } from "@/services/qada-db";
import type { HijriDateParts, WidgetImportantDay, WidgetRamadan } from "@/services/widgetPayloads";
import type { DayPrayerTimes, OtherTimings, PrayerTimings } from "@/types/prayerTimes";

export const WIDGET_SNAPSHOT_VERSION = 1 as const;
export const SNAPSHOT_DIR = "widgets";
export const SNAPSHOT_FILE = "snapshot.json";
const SNAPSHOT_TMP = "snapshot.json.tmp";

export type SnapshotDay = { date: number; timings: PrayerTimings; otherTimings: OtherTimings };

// The document the Android widgets read. Every today-keyed group carries the YYYYMMDD
// it was computed for, in `config.timezone`, so a widget waking after midnight can tell
// the values are yesterday's.
export type WidgetSnapshot = {
  version: typeof WIDGET_SNAPSHOT_VERSION;
  writtenAt: number;
  config: {
    useWesternNumerals: boolean;
    timezone: string;
    hijriDaysOffset: number;
    /** The language the snapshot's text is written in. */
    language: string;
  };
  prayerTimes: { timezone: string; days: SnapshotDay[] };
  hijriToday: { date: number; hijriLabel: string } & HijriDateParts;
  importantDays: WidgetImportantDay[];
  /** The current Ramadan, or the next one outside it; null until the app computes it. */
  ramadan: WidgetRamadan | null;
  /**
   * `date` is the calendar day. The counts belong to `creditedDay`, the day the period
   * at the write credits. `periods` lets the widget turn at Fajr and Asr on its own.
   */
  athkar: { date: number; creditedDay: number; periods: AthkarSpan[] } & AthkarWidgetSnapshotData;
  qada: {
    date: number;
    totalMissed: number;
    totalCompleted: number;
    completedToday: number;
    /** The tables the widget's record rule reads (QadaRecordRule.kt); null when unread. */
    ledger: Omit<QadaWidgetLedger, "applied"> | null;
    /** The newest widget tap the database holds, so the widget drops it from its journal. */
    widgetOpsApplied: number;
  };
  /** The place the times are for, as the app names it; empty when unknown. */
  city: string;
};

export type WidgetSnapshotInputs = {
  nowMs: number;
  timezone: string;
  hijriDaysOffset: number;
  useWesternNumerals: boolean;
  language: string;
  prayerDays: DayPrayerTimes[];
  hijriLabel: string;
  hijriDate: HijriDateParts;
  importantDays: WidgetImportantDay[];
  ramadan?: WidgetRamadan;
  athkar: AthkarWidgetSnapshotData;
  qadaTotals: { totalMissed: number; totalCompleted: number };
  qadaCompletedToday: number;
  qadaLedger?: QadaWidgetLedger | null;
  city?: string;
};

const qadaLedgerGroup = (ledger: QadaWidgetLedger | null | undefined) => {
  if (!ledger) return { ledger: null, widgetOpsApplied: 0 };
  const { applied, ...tables } = ledger;
  return { ledger: tables, widgetOpsApplied: applied };
};

/** The day the athkar period at `nowMs` credits, by the app's own rule. */
export const athkarDayAt = (
  nowMs: number,
  prayerDays: DayPrayerTimes[],
  timezone: string
): number => athkarPeriodAt(new Date(nowMs), prayerDays, timezone).day;

// Yesterday, so an Isha count-up runs on past midnight; then today and enough days to
// survive a full day with no app run plus one failed background refresh. Days absent
// from the database are left out, not fabricated. Readers look a day up by its date.
export const buildWidgetSnapshot = (input: WidgetSnapshotInputs): WidgetSnapshot => {
  const zonedNow = toZonedTime(input.nowMs, input.timezone);
  const today = dateToInt(zonedNow);
  const wanted = [-1, 0, 1, 2].map((n) => dateToInt(addDays(zonedNow, n)));
  const byDate = new Map(input.prayerDays.map((d) => [d.date, d]));
  return {
    version: WIDGET_SNAPSHOT_VERSION,
    writtenAt: input.nowMs,
    config: {
      useWesternNumerals: input.useWesternNumerals,
      timezone: input.timezone,
      hijriDaysOffset: input.hijriDaysOffset,
      language: input.language,
    },
    prayerTimes: {
      timezone: input.timezone,
      days: wanted.flatMap((date) => {
        const d = byDate.get(date);
        return d ? [{ date, timings: d.timings, otherTimings: d.otherTimings }] : [];
      }),
    },
    hijriToday: { date: today, hijriLabel: input.hijriLabel, ...input.hijriDate },
    importantDays: input.importantDays,
    ramadan: input.ramadan ?? null,
    athkar: {
      date: today,
      creditedDay: athkarDayAt(input.nowMs, input.prayerDays, input.timezone),
      // Every stored day, yesterday included, so the night before today's Fajr is covered.
      periods: athkarSpans(input.prayerDays, input.timezone),
      ...input.athkar,
    },
    qada: {
      date: today,
      ...input.qadaTotals,
      completedToday: input.qadaCompletedToday,
      ...qadaLedgerGroup(input.qadaLedger),
    },
    city: input.city ?? "",
  };
};

// The local calendar day in `timezone`, as the UTC instants `updated_at` is compared to.
export const todayUtcBounds = (
  nowMs: number,
  timezone: string
): { startIso: string; endIso: string } => {
  const start = startOfDay(toZonedTime(nowMs, timezone));
  return {
    startIso: fromZonedTime(start, timezone).toISOString(),
    endIso: fromZonedTime(addDays(start, 1), timezone).toISOString(),
  };
};

// Written in full to a temp file first, so Kotlin never reads a torn document.
// expo-file-system's overwrite move deletes the target, then renames, in one native
// call; Kotlin retries a read that finds no file. Awaited: the move runs off-thread.
export const writeSnapshotFile = async (snapshot: WidgetSnapshot): Promise<void> => {
  const dir = new Directory(Paths.document, SNAPSHOT_DIR);
  if (!dir.exists) dir.create();
  const tmp = new File(dir, SNAPSHOT_TMP);
  if (tmp.exists) tmp.delete();
  tmp.create();
  writeFileSync(tmp, JSON.stringify(snapshot));
  const target = new File(dir, SNAPSHOT_FILE);
  await tmp.move(target, { overwrite: true });
};
