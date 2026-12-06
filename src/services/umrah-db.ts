import { z } from "zod";

import { UMRAH_FINISH, UMRAH_TIMED_RITE, type UmrahFinish } from "@/enums/umrah";
import { sharedDb } from "@/services/db";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("umrah");

export const UMRAH_HISTORY_TABLE = "umrah_history";

// Old rows predate these columns: no visits, one total, already seen, not resumed.
const ADDED_COLUMNS = {
  visits: "visits TEXT NULL",
  original_visits: "original_visits TEXT NULL",
  corrected_at: "corrected_at TEXT NULL",
  finished_by: `finished_by TEXT NOT NULL DEFAULT '${UMRAH_FINISH.COMPLETE}'`,
  seen: "seen INTEGER NOT NULL DEFAULT 1",
  resumed: "resumed INTEGER NOT NULL DEFAULT 0",
} as const;

type HistoryRow = {
  id: string;
  started_at: string;
  completed_at: string;
  duration_minutes: number;
  hijri_date: string;
  gregorian_date: string;
  visits: string | null;
  original_visits: string | null;
  corrected_at: string | null;
  finished_by: string;
  seen: number;
  resumed: number;
};

const VisitsSchema = z.array(
  z.object({
    rite: z.enum(UMRAH_TIMED_RITE),
    enteredAt: z.string(),
    leftAt: z.string(),
  })
);

const FinishSchema = z.enum(UMRAH_FINISH);

/** Unreadable visits leave the record as one total rather than lose it. */
const readVisits = (json: string | null, id: string): RiteVisit[] | null => {
  if (json === null) return null;
  try {
    return VisitsSchema.parse(JSON.parse(json));
  } catch (error) {
    log.e("DB", `visits unreadable for ${id}`, error instanceof Error ? error : undefined);
    return null;
  }
};

const writeVisits = (visits: RiteVisit[] | null): string | null =>
  visits === null ? null : JSON.stringify(visits);

const readFinish = (value: string): UmrahFinish => {
  const parsed = FinishSchema.safeParse(value);
  return parsed.success ? parsed.data : UMRAH_FINISH.COMPLETE;
};

const toRecord = (row: HistoryRow): UmrahRecord => ({
  id: row.id,
  startedAt: row.started_at,
  completedAt: row.completed_at,
  durationMinutes: row.duration_minutes,
  hijriDate: row.hijri_date,
  gregorianDate: row.gregorian_date,
  visits: readVisits(row.visits, row.id),
  originalVisits: readVisits(row.original_visits, row.id),
  correctedAt: row.corrected_at,
  finishedBy: readFinish(row.finished_by),
  seen: row.seen !== 0,
  resumed: row.resumed !== 0,
});

const initialize = () =>
  sharedDb.run(async (db) => {
    await db.execAsync(
      `CREATE TABLE IF NOT EXISTS ${UMRAH_HISTORY_TABLE} (
        id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        completed_at TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        hijri_date TEXT NOT NULL,
        gregorian_date TEXT NOT NULL
      );`
    );
    const columns = await db.getAllAsync<{ name: string }>(
      `PRAGMA table_info(${UMRAH_HISTORY_TABLE});`
    );
    const present = new Set(columns.map((column) => column.name));
    for (const [name, definition] of Object.entries(ADDED_COLUMNS)) {
      if (present.has(name)) continue;
      await db.execAsync(`ALTER TABLE ${UMRAH_HISTORY_TABLE} ADD COLUMN ${definition};`);
    }
  });

/** Rejects when the write fails, so the caller can keep the record. */
const saveRecord = (record: UmrahRecord): Promise<void> =>
  sharedDb.run(async (db) => {
    // OR IGNORE: a retry of a record that did reach the table saves nothing twice.
    await db.runAsync(
      `INSERT OR IGNORE INTO ${UMRAH_HISTORY_TABLE}
        (id, started_at, completed_at, duration_minutes, hijri_date, gregorian_date,
         visits, original_visits, corrected_at, finished_by, seen, resumed)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        record.id,
        record.startedAt,
        record.completedAt,
        record.durationMinutes,
        record.hijriDate,
        record.gregorianDate,
        writeVisits(record.visits),
        writeVisits(record.originalVisits),
        record.correctedAt,
        record.finishedBy,
        record.seen ? 1 : 0,
        record.resumed ? 1 : 0,
      ]
    );
  });

/** Writes a record's one correction; false when it already has one. Rejects when the write fails. */
const correctRecord = (record: UmrahRecord): Promise<boolean> =>
  sharedDb.run(async (db) => {
    // A record already corrected keeps its correction: it is made once.
    const { changes } = await db.runAsync(
      `UPDATE ${UMRAH_HISTORY_TABLE}
       SET started_at = ?, completed_at = ?, duration_minutes = ?, hijri_date = ?,
           gregorian_date = ?, visits = ?, original_visits = ?, corrected_at = ?
       WHERE id = ? AND corrected_at IS NULL;`,
      [
        record.startedAt,
        record.completedAt,
        record.durationMinutes,
        record.hijriDate,
        record.gregorianDate,
        writeVisits(record.visits),
        writeVisits(record.originalVisits),
        record.correctedAt,
        record.id,
      ]
    );
    return changes > 0;
  });

/** Marks a record opened; the list drops its New tag. Rejects on failure. */
const markSeen = (id: string): Promise<void> =>
  sharedDb.run(async (db) => {
    await db.runAsync(`UPDATE ${UMRAH_HISTORY_TABLE} SET seen = 1 WHERE id = ?;`, [id]);
  });

const getHistory = (): Promise<UmrahRecord[]> =>
  sharedDb.run(async (db) => {
    const rows = await db.getAllAsync<HistoryRow>(
      `SELECT * FROM ${UMRAH_HISTORY_TABLE} ORDER BY completed_at DESC;`
    );
    return rows.map(toRecord);
  });

export const UmrahDB = {
  initialize,
  saveRecord,
  correctRecord,
  markSeen,
  getHistory,
};
