import { safeLogEvent } from "@/utils/safeLogEvent";
import { LOG_EVENT } from "@/constants/LogEvents";
import { z } from "zod";
import type { SQLiteDatabase } from "expo-sqlite";

// Constants
import { SQLITE_BEGIN_IMMEDIATE } from "@/constants/DB";
import { QADA_ENTRY_STATUS, QADA_ENTRY_TYPE, QADA_WIDGET_OP } from "@/constants/Qada";
import type { QadaWidgetOpKind } from "@/constants/Qada";

// Utils
import { sharedDb } from "@/services/db";

// Table names
export const QADA_FASTS_TABLE = "qada_fasts" as const;
export const QADA_HISTORY_TABLE = "qada_history" as const;
export const QADA_SETTINGS_TABLE = "qada_settings" as const;
export const QADA_WIDGET_OPS_TABLE = "qada_widget_ops" as const;

// Schemas
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const QadaFastSchema = z.object({
  id: z.number(),
  total_missed: z.number(),
  total_completed: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const QadaHistorySchema = z.object({
  id: z.number(),
  count: z.number(),
  type: z.enum(QADA_ENTRY_TYPE),
  status: z.enum(QADA_ENTRY_STATUS),
  notes: z.string().optional().nullable(),
  /** The Hijri year of the Ramadan a batch's days were missed in; rows from older builds hold none. */
  ramadan_year: z.number().optional().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const QadaSettingsSchema = z.object({
  id: z.number(),
  reminder_type: z.enum(["none", "ramadan", "custom"]),
  reminder_days: z.number().nullable(),
  custom_date: z.string().nullable(),
  privacy_mode: z.number(), // SQLite stores boolean as 0/1
  created_at: z.string(),
  updated_at: z.string(),
});

// Types
export type QadaFast = z.infer<typeof QadaFastSchema>;
export type QadaHistory = z.infer<typeof QadaHistorySchema>;
export type QadaSettings = z.infer<typeof QadaSettingsSchema>;

// ---------------------------------------------------------------------------
// Internal helpers — take the connection so they can be composed inside a single
// sharedDb.run() without re-entering the (non-reentrant) shared lock.
// ---------------------------------------------------------------------------

// Row 1 is the singleton these tables hold; the schema does not constrain it, and every
// write targets `id = 1`, so the reads name it too rather than taking whatever row comes first.
// Completing days mutates the original `added` entry — a partial completion only
// decrements its count — so the entry itself never records when the days were made up.
// This ledger row is that record, and it is what "completed today" is counted from.
// Returns the row's id.
const recordCompletionWith = async (
  db: SQLiteDatabase,
  days: number,
  now: string
): Promise<number> => {
  const { lastInsertRowId } = await db.runAsync(
    `INSERT INTO ${QADA_HISTORY_TABLE} (count, type, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);`,
    [days, QADA_ENTRY_TYPE.COMPLETED, QADA_ENTRY_STATUS.COMPLETED, null, now, now]
  );
  return lastInsertRowId;
};

const getQadaFastWith = async (db: SQLiteDatabase): Promise<QadaFast | null> => {
  const result = await db.getFirstAsync<QadaFast>(
    `SELECT * FROM ${QADA_FASTS_TABLE} WHERE id = 1;`
  );
  return result || null;
};

/** Holds SQLite's write lock across the transaction's reads and writes. */
const withWriteLock = async <T>(db: SQLiteDatabase, task: () => Promise<T>): Promise<T> => {
  await db.execAsync(SQLITE_BEGIN_IMMEDIATE);
  try {
    const result = await task();
    await db.execAsync("COMMIT;");
    return result;
  } catch (error) {
    try {
      if (db.isInTransactionSync()) await db.execAsync("ROLLBACK;");
    } catch (rollbackError) {
      safeLogEvent(LOG_EVENT.QADA_DB_ROLLBACK_FAILED, {}, rollbackError);
    }
    throw error;
  }
};

/** Neither total is stored below zero. */
const updateQadaFastWith = async (
  db: SQLiteDatabase,
  totalMissed: number,
  totalCompleted: number,
  now: string
): Promise<void> => {
  await db.runAsync(
    `UPDATE ${QADA_FASTS_TABLE} SET total_missed = MAX(0, ?), total_completed = MAX(0, ?), updated_at = ? WHERE id = 1;`,
    [totalMissed, totalCompleted, now]
  );
};

/** Subtract only stored days so completion and deletion keep totals nonnegative. */
const removeMissedWith = async (
  db: SQLiteDatabase,
  totals: QadaFast,
  count: number,
  totalCompleted: number,
  now: string
): Promise<number> => {
  const remaining = Math.max(0, totals.total_missed - count);
  await updateQadaFastWith(db, remaining, totalCompleted, now);
  return totals.total_missed - remaining;
};

const getSettingsWith = async (db: SQLiteDatabase): Promise<QadaSettings | null> => {
  const result = await db.getFirstAsync<QadaSettings>(
    `SELECT * FROM ${QADA_SETTINGS_TABLE} WHERE id = 1;`
  );
  return result || null;
};

/** History columns newer than the table, by name, with their definitions. */
const ADDED_HISTORY_COLUMNS = { ramadan_year: "ramadan_year INTEGER" } as const;

const getHistoryColumns = async (db: SQLiteDatabase) => {
  const columns = await db.getAllAsync<{ name: string }>(
    `PRAGMA table_info(${QADA_HISTORY_TABLE});`
  );
  return new Set(columns.map(({ name }) => name));
};

const isInitialized = async (db: SQLiteDatabase): Promise<boolean> => {
  const tables = [QADA_FASTS_TABLE, QADA_HISTORY_TABLE, QADA_SETTINGS_TABLE];
  const result = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM sqlite_schema WHERE type = 'table' AND name IN (?, ?, ?);",
    tables
  );
  if (result?.count !== tables.length) return false;
  const columns = await getHistoryColumns(db);
  if (!Object.keys(ADDED_HISTORY_COLUMNS).every((name) => columns.has(name))) return false;
  return Boolean((await getQadaFastWith(db)) && (await getSettingsWith(db)));
};

/**
 * Initialize Qada database tables
 */
const initializeDB = () =>
  sharedDb
    .run(async (db) => {
      // Widget writes leave the schema and singleton rows in place.
      if (await isInitialized(db)) return;

      await withWriteLock(db, async () => {
        // Create qada_fasts table
        await db.execAsync(
          `CREATE TABLE IF NOT EXISTS ${QADA_FASTS_TABLE} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            total_missed INTEGER NOT NULL DEFAULT 0,
            total_completed INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );`
        );

        // Create qada_history table
        await db.execAsync(
          `CREATE TABLE IF NOT EXISTS ${QADA_HISTORY_TABLE} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            count INTEGER NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('completed', 'added', 'removed')),
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'completed', 'deleted')),
            notes TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );`
        );

        // Columns added after the first release; an existing table gains them empty.
        const present = await getHistoryColumns(db);
        for (const [name, definition] of Object.entries(ADDED_HISTORY_COLUMNS)) {
          if (present.has(name)) continue;
          await db.execAsync(`ALTER TABLE ${QADA_HISTORY_TABLE} ADD COLUMN ${definition};`);
        }

        // Create qada_settings table
        await db.execAsync(
          `CREATE TABLE IF NOT EXISTS ${QADA_SETTINGS_TABLE} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reminder_type TEXT NOT NULL DEFAULT 'none' CHECK(reminder_type IN ('none', 'ramadan', 'custom')),
            reminder_days INTEGER,
            custom_date TEXT,
            privacy_mode INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );`
        );

        // Initialize default records if they don't exist
        const existingFast = await getQadaFastWith(db);
        const existingSettings = await getSettingsWith(db);
        if (existingFast && existingSettings) return;

        const now = new Date().toISOString();
        if (!existingFast) {
          await db.runAsync(
            `INSERT INTO ${QADA_FASTS_TABLE} (id, total_missed, total_completed, created_at, updated_at) VALUES (1, ?, ?, ?, ?);`,
            [0, 0, now, now]
          );
        }

        if (!existingSettings) {
          await db.runAsync(
            `INSERT INTO ${QADA_SETTINGS_TABLE} (id, reminder_type, reminder_days, custom_date, privacy_mode, created_at, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?);`,
            ["none", null, null, 0, now, now]
          );
        }
      });
    })
    .then(() => {})
    .catch((error: unknown) => {
      safeLogEvent(LOG_EVENT.QADA_DB_INITIALIZE_FAILED, {}, error);
      throw error;
    });

/**
 * Get current Qada fast data
 */
const getQadaFast = (): Promise<QadaFast | null> =>
  sharedDb.run(async (db) => {
    try {
      return await getQadaFastWith(db);
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_TOTALS_READ_FAILED, {}, error);
      return null;
    }
  });

/**
 * Add missed fasts
 */
const addMissedFasts = (count: number, notes?: string, ramadanYear?: number): Promise<boolean> =>
  sharedDb.run(async (db) => {
    try {
      return await withWriteLock(db, async () => {
        const now = new Date().toISOString();
        const currentData = await getQadaFastWith(db);
        if (!currentData) {
          safeLogEvent(LOG_EVENT.QADA_DB_TOTALS_MISSING, { count });
          return false;
        }
        await updateQadaFastWith(
          db,
          currentData.total_missed + count,
          currentData.total_completed,
          now
        );
        await db.runAsync(
          `INSERT INTO ${QADA_HISTORY_TABLE} (count, type, status, notes, ramadan_year, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            count,
            QADA_ENTRY_TYPE.ADDED,
            QADA_ENTRY_STATUS.PENDING,
            notes || null,
            ramadanYear ?? null,
            now,
            now,
          ]
        );
        return true;
      });
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_ADD_FAILED, { count }, error);
      return false;
    }
  });

/**
 * Get Qada history entries
 */
const getHistory = (limit?: number): Promise<QadaHistory[]> =>
  sharedDb.run(async (db) => {
    try {
      // Completion ledger rows are bookkeeping, not entries the user created, so the
      // visible history lists only what they added.
      const query = limit
        ? `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE type = ? ORDER BY created_at DESC LIMIT ?;`
        : `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE type = ? ORDER BY created_at DESC;`;

      const results = limit
        ? await db.getAllAsync<QadaHistory>(query, [QADA_ENTRY_TYPE.ADDED, limit])
        : await db.getAllAsync<QadaHistory>(query, [QADA_ENTRY_TYPE.ADDED]);

      return results || [];
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_HISTORY_READ_FAILED, {}, error);
      return [];
    }
  });

/**
 * Get Qada settings
 */
const getSettings = (): Promise<QadaSettings | null> =>
  sharedDb.run(async (db) => {
    try {
      return await getSettingsWith(db);
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_SETTINGS_READ_FAILED, {}, error);
      return null;
    }
  });

/**
 * Update Qada settings
 */
const updateSettings = (
  settings: Partial<Omit<QadaSettings, "id" | "created_at" | "updated_at">>
): Promise<boolean> =>
  sharedDb.run(async (db) => {
    try {
      return await withWriteLock(db, async () => {
        const now = new Date().toISOString();

        const currentSettings = await getSettingsWith(db);
        if (!currentSettings) {
          safeLogEvent(LOG_EVENT.QADA_DB_SETTINGS_MISSING, {
            count: Object.keys(settings ?? {}).length,
          });
          return false;
        }

        const updates: string[] = [];
        const values: (string | number | null)[] = [];

        if (settings.reminder_type !== undefined) {
          updates.push("reminder_type = ?");
          values.push(settings.reminder_type);
        }
        if (settings.reminder_days !== undefined) {
          updates.push("reminder_days = ?");
          values.push(settings.reminder_days);
        }
        if (settings.custom_date !== undefined) {
          updates.push("custom_date = ?");
          values.push(settings.custom_date);
        }
        if (settings.privacy_mode !== undefined) {
          updates.push("privacy_mode = ?");
          values.push(settings.privacy_mode ? 1 : 0);
        }

        if (updates.length === 0) {
          return true; // Nothing to update
        }

        updates.push("updated_at = ?");
        values.push(now);

        const query = `UPDATE ${QADA_SETTINGS_TABLE} SET ${updates.join(", ")} WHERE id = 1;`;
        await db.runAsync(query, values);

        return true;
      });
    } catch (error) {
      safeLogEvent(
        LOG_EVENT.QADA_DB_SETTINGS_FAILED,
        { count: Object.keys(settings ?? {}).length },
        error
      );
      return false;
    }
  });

/** A stale tap on a closed or empty batch: the record writes nothing. */
class NoOpenDay extends Error {}

/** Takes one day off an open batch inside a write lock, stamped [now]; returns the ledger id. */
const completeOneDayWith = async (db: SQLiteDatabase, id: number, now: string): Promise<number> => {
  const open = [id, QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.PENDING];
  // Row-relative writes preserve changes committed by another process.
  const shortened = await db.runAsync(
    `UPDATE ${QADA_HISTORY_TABLE} SET count = count - 1, updated_at = ? WHERE id = ? AND type = ? AND status = ? AND count > 1;`,
    [now, ...open]
  );
  if (shortened.changes === 0) {
    const closed = await db.runAsync(
      `UPDATE ${QADA_HISTORY_TABLE} SET status = ?, updated_at = ? WHERE id = ? AND type = ? AND status = ? AND count = 1;`,
      [QADA_ENTRY_STATUS.COMPLETED, now, ...open]
    );
    if (closed.changes === 0) throw new NoOpenDay();
  }
  const totals = await db.runAsync(
    `UPDATE ${QADA_FASTS_TABLE} SET total_missed = MAX(0, total_missed - 1), total_completed = total_completed + 1, updated_at = ? WHERE id = 1;`,
    [now]
  );
  if (totals.changes !== 1) throw new Error("No Qada totals row");
  return recordCompletionWith(db, 1, now);
};

/**
 * Complete one day from an entry; resolves to the recorded day's ledger id, or null.
 */
const completeOneDayFromEntry = (id: number): Promise<number | null> =>
  sharedDb.run(async (db) => {
    try {
      return await withWriteLock(db, () => completeOneDayWith(db, id, new Date().toISOString()));
    } catch (error) {
      if (!(error instanceof NoOpenDay)) {
        safeLogEvent(LOG_EVENT.QADA_DB_COMPLETE_ONE_FAILED, { id, count: 1 }, error);
      }
      return null;
    }
  });

/**
 * Records every day left on an open batch at once; resolves to the ledger id, or null.
 */
const completeAllDaysFromEntry = (id: number): Promise<number | null> =>
  sharedDb.run(async (db) => {
    try {
      // The batch, totals, and ledger commit together.
      return await withWriteLock(db, async () => {
        const now = new Date().toISOString();
        const entry = await db.getFirstAsync<QadaHistory>(
          `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE id = ?;`,
          [id]
        );
        const totals = await getQadaFastWith(db);
        // A stale tap on a closed batch records nothing.
        if (
          !entry ||
          !totals ||
          entry.type !== QADA_ENTRY_TYPE.ADDED ||
          entry.status !== QADA_ENTRY_STATUS.PENDING
        ) {
          return null;
        }
        await db.runAsync(
          `UPDATE ${QADA_HISTORY_TABLE} SET status = ?, updated_at = ? WHERE id = ?;`,
          [QADA_ENTRY_STATUS.COMPLETED, now, id]
        );
        await removeMissedWith(db, totals, entry.count, totals.total_completed + entry.count, now);
        return recordCompletionWith(db, entry.count, now);
      });
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_COMPLETE_BATCH_FAILED, { id }, error);
      return null;
    }
  });

export type DeletedQadaEntry = {
  entry: QadaHistory;
  deletedAt: string;
  removed: number;
};

/** Capture and delete under the shared lock so Undo owns exactly this write. */
const deleteEntryWithUndo = (id: number): Promise<DeletedQadaEntry | null> =>
  sharedDb
    .run((db) =>
      withWriteLock(db, async () => {
        const entry = await db.getFirstAsync<QadaHistory>(
          `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE id = ?;`,
          [id]
        );
        const totals = await getQadaFastWith(db);
        if (
          !entry ||
          !totals ||
          entry.type !== QADA_ENTRY_TYPE.ADDED ||
          entry.status !== QADA_ENTRY_STATUS.PENDING
        )
          return null;
        const now = new Date().toISOString();
        await db.runAsync(
          `UPDATE ${QADA_HISTORY_TABLE} SET status = ?, updated_at = ? WHERE id = ?;`,
          [QADA_ENTRY_STATUS.DELETED, now, id]
        );
        const removed = await removeMissedWith(
          db,
          totals,
          entry.count,
          totals.total_completed,
          now
        );
        return { entry, deletedAt: now, removed };
      })
    )
    .catch((error: unknown) => {
      safeLogEvent(LOG_EVENT.QADA_DB_DELETE_FAILED, { id }, error);
      throw error;
    });

/** Restore the original row without replacing other writes or its sort position. */
const restoreDeletedEntry = (deleted: DeletedQadaEntry): Promise<boolean> =>
  sharedDb
    .run((db) =>
      withWriteLock(db, async () => {
        const { entry, deletedAt } = deleted;
        const row = await db.getFirstAsync<QadaHistory>(
          `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE id = ?;`,
          [entry.id]
        );
        const totals = await getQadaFastWith(db);
        if (
          !row ||
          !totals ||
          row.status !== QADA_ENTRY_STATUS.DELETED ||
          row.updated_at !== deletedAt
        )
          return false;
        const now = new Date().toISOString();
        await db.runAsync(
          `UPDATE ${QADA_HISTORY_TABLE} SET status = ?, updated_at = ? WHERE id = ?;`,
          [entry.status, entry.updated_at, entry.id]
        );
        await updateQadaFastWith(
          db,
          totals.total_missed + deleted.removed,
          totals.total_completed,
          now
        );
        return true;
      })
    )
    .catch((error: unknown) => {
      safeLogEvent(
        LOG_EVENT.QADA_DB_RESTORE_DELETED_FAILED,
        { id: deleted.entry.id, count: deleted.removed },
        error
      );
      throw error;
    });

/** What an edit sets on an open batch: its days left and the name it goes by. */
export type QadaEntryChange = { count: number; notes: string | null; ramadanYear: number | null };

export type EditedQadaEntry = {
  /** The batch as it was before the edit. */
  entry: QadaHistory;
  change: QadaEntryChange;
  editedAt: string;
};

/** Is the row still an open batch holding exactly these values, untouched since? */
const stillHolds = (row: QadaHistory, held: QadaEntryChange, updatedAt: string) =>
  row.type === QADA_ENTRY_TYPE.ADDED &&
  row.status === QADA_ENTRY_STATUS.PENDING &&
  row.updated_at === updatedAt &&
  row.count === held.count &&
  (row.notes ?? null) === held.notes &&
  (row.ramadan_year ?? null) === held.ramadanYear;

/**
 * Rewrite an open batch, moving the days owed by the change in its days left.
 * Refuses when the batch has changed since `opened` was read, as a recorded or
 * returned day would, so the edit never writes over a count it did not see.
 */
const updateEntry = (
  opened: QadaHistory,
  change: QadaEntryChange
): Promise<EditedQadaEntry | null> =>
  sharedDb
    .run((db) =>
      withWriteLock(db, async () => {
        const entry = await db.getFirstAsync<QadaHistory>(
          `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE id = ?;`,
          [opened.id]
        );
        const totals = await getQadaFastWith(db);
        const seen = {
          count: opened.count,
          notes: opened.notes ?? null,
          ramadanYear: opened.ramadan_year ?? null,
        };
        if (!entry || !totals || !stillHolds(entry, seen, opened.updated_at) || change.count < 1)
          return null;
        const now = new Date().toISOString();
        await db.runAsync(
          `UPDATE ${QADA_HISTORY_TABLE} SET count = ?, notes = ?, ramadan_year = ?, updated_at = ? WHERE id = ?;`,
          [change.count, change.notes, change.ramadanYear, now, entry.id]
        );
        await updateQadaFastWith(
          db,
          totals.total_missed + change.count - entry.count,
          totals.total_completed,
          now
        );
        return { entry, change, editedAt: now };
      })
    )
    .catch((error: unknown) => {
      safeLogEvent(LOG_EVENT.QADA_DB_EDIT_FAILED, { id: opened.id, count: change.count }, error);
      throw error;
    });

/** Put an edited batch back, unless a later write has changed it since. */
const restoreEditedEntry = (edited: EditedQadaEntry): Promise<boolean> =>
  sharedDb
    .run((db) =>
      withWriteLock(db, async () => {
        const { entry, change } = edited;
        const row = await db.getFirstAsync<QadaHistory>(
          `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE id = ?;`,
          [entry.id]
        );
        const totals = await getQadaFastWith(db);
        if (!row || !totals || !stillHolds(row, change, edited.editedAt)) return false;
        const now = new Date().toISOString();
        await db.runAsync(
          `UPDATE ${QADA_HISTORY_TABLE} SET count = ?, notes = ?, ramadan_year = ?, updated_at = ? WHERE id = ?;`,
          [entry.count, entry.notes ?? null, entry.ramadan_year ?? null, entry.updated_at, entry.id]
        );
        await updateQadaFastWith(
          db,
          totals.total_missed + entry.count - change.count,
          totals.total_completed,
          now
        );
        return true;
      })
    )
    .catch((error: unknown) => {
      safeLogEvent(
        LOG_EVENT.QADA_DB_RESTORE_EDITED_FAILED,
        { id: edited.entry.id, count: edited.entry.count },
        error
      );
      throw error;
    });

/**
 * Get pending entries only
 */
const getPendingEntries = (): Promise<QadaHistory[]> =>
  sharedDb.run(async (db) => {
    try {
      const results = await db.getAllAsync<QadaHistory>(
        `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE status = ? ORDER BY created_at DESC;`,
        [QADA_ENTRY_STATUS.PENDING]
      );
      return results || [];
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_PENDING_READ_FAILED, {}, error);
      return [];
    }
  });

/**
 * Recorded days, newest first: the completion ledger. Rejects when the read
 * fails, so a caller can tell a failure from an empty ledger.
 */
const getCompletions = (limit?: number): Promise<QadaHistory[]> =>
  sharedDb.run(async (db) => {
    try {
      const query = `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE type = ? ORDER BY id DESC${limit ? " LIMIT ?" : ""};`;
      const params = limit ? [QADA_ENTRY_TYPE.COMPLETED, limit] : [QADA_ENTRY_TYPE.COMPLETED];
      return (await db.getAllAsync<QadaHistory>(query, params)) || [];
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_COMPLETIONS_READ_FAILED, {}, error);
      throw error;
    }
  });

// The days go back to the named batch while it is kept; the ledger row names no
// batch, so otherwise they go to the oldest open batch, else back into the batch
// finished last, else into a new batch.
const returnDaysWith = async (
  db: SQLiteDatabase,
  days: number,
  now: string,
  batchId?: number
): Promise<void> => {
  const named =
    batchId === undefined
      ? null
      : await db.getFirstAsync<QadaHistory>(
          `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE id = ? AND type = ? AND status != ?;`,
          [batchId, QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.DELETED]
        );
  if (named) {
    const open = named.status === QADA_ENTRY_STATUS.PENDING;
    await db.runAsync(
      `UPDATE ${QADA_HISTORY_TABLE} SET count = ?, status = ?, updated_at = ? WHERE id = ?;`,
      [open ? named.count + days : days, QADA_ENTRY_STATUS.PENDING, now, named.id]
    );
    return;
  }
  const open = await db.getFirstAsync<QadaHistory>(
    `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE type = ? AND status = ? ORDER BY created_at ASC, id ASC LIMIT 1;`,
    [QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.PENDING]
  );
  if (open) {
    await db.runAsync(`UPDATE ${QADA_HISTORY_TABLE} SET count = ?, updated_at = ? WHERE id = ?;`, [
      open.count + days,
      now,
      open.id,
    ]);
    return;
  }
  const finished = await db.getFirstAsync<QadaHistory>(
    `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE type = ? AND status = ? ORDER BY updated_at DESC, id DESC LIMIT 1;`,
    [QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.COMPLETED]
  );
  if (finished) {
    await db.runAsync(
      `UPDATE ${QADA_HISTORY_TABLE} SET count = ?, status = ?, updated_at = ? WHERE id = ?;`,
      [days, QADA_ENTRY_STATUS.PENDING, now, finished.id]
    );
    return;
  }
  await db.runAsync(
    `INSERT INTO ${QADA_HISTORY_TABLE} (count, type, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);`,
    [days, QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.PENDING, null, now, now]
  );
};

/**
 * The id of the day recorded last; ids grow with each insert, unlike the device clock.
 */
const getNewestCompletionId = (): Promise<number | null> =>
  sharedDb.run(async (db) => {
    try {
      const row = await db.getFirstAsync<{ id: number }>(
        `SELECT id FROM ${QADA_HISTORY_TABLE} WHERE type = ? ORDER BY id DESC LIMIT 1;`,
        [QADA_ENTRY_TYPE.COMPLETED]
      );
      return row?.id ?? null;
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_COMPLETION_ID_READ_FAILED, {}, error);
      return null;
    }
  });

/** Thrown inside the restore transaction to roll it back. */
class RestoreMissed extends Error {}

/**
 * Unrecords a day: drops its ledger row and owes its days again, all or nothing.
 * `batchId` names the batch the days came off. That is an Undo, which writes
 * only while nothing changed the counts or the batch since the record.
 */
const restoreCompletion = (completionId: number, batchId?: number): Promise<boolean> =>
  sharedDb.run(async (db) => {
    try {
      return await withWriteLock(db, () =>
        restoreCompletionWith(db, completionId, batchId, new Date().toISOString())
      );
    } catch (error) {
      if (!(error instanceof RestoreMissed)) {
        safeLogEvent(
          LOG_EVENT.QADA_DB_RESTORE_COMPLETION_FAILED,
          { completion_id: completionId, batch_id: batchId ?? 0 },
          error
        );
      }
      return false;
    }
  });

/** The body of [restoreCompletion], inside a write lock, stamped [now]. */
const restoreCompletionWith = async (
  db: SQLiteDatabase,
  completionId: number,
  batchId: number | undefined,
  now: string
): Promise<boolean> => {
  const row = await db.getFirstAsync<QadaHistory>(
    `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE id = ? AND type = ?;`,
    [completionId, QADA_ENTRY_TYPE.COMPLETED]
  );
  const totals = await getQadaFastWith(db);
  if (!row || !totals) return false;
  // The record stamped the totals and the batch with the row's time.
  if (batchId !== undefined) {
    const held = await db.getFirstAsync<{ id: number }>(
      `SELECT id FROM ${QADA_HISTORY_TABLE} WHERE id = ? AND type = ? AND status != ? AND updated_at = ?;`,
      [batchId, QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.DELETED, row.created_at]
    );
    if (!held || totals.updated_at !== row.created_at) return false;
  }
  const { changes } = await db.runAsync(
    `DELETE FROM ${QADA_HISTORY_TABLE} WHERE id = ? AND type = ?;`,
    [completionId, QADA_ENTRY_TYPE.COMPLETED]
  );
  if (changes !== 1) throw new RestoreMissed();
  await returnDaysWith(db, row.count, now, batchId);
  await updateQadaFastWith(
    db,
    totals.total_missed + row.count,
    totals.total_completed - row.count,
    now
  );
  return true;
};

/**
 * Reset all Qada data
 */
const resetAll = (): Promise<boolean> =>
  sharedDb.run(async (db) => {
    try {
      return await withWriteLock(db, async () => {
        const now = new Date().toISOString();
        await updateQadaFastWith(db, 0, 0, now);
        await db.runAsync(`DELETE FROM ${QADA_HISTORY_TABLE};`);
        return true;
      });
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_RESET_FAILED, {}, error);
      return false;
    }
  });

/**
 * Days still owed, read from the database rather than the store.
 * A failed read rejects: the reminder sync skips the run instead of
 * taking it for zero days and cancelling the reminder.
 */
const getRemainingCount = (): Promise<number> =>
  sharedDb.run(async (db) => {
    const qadaFast = await getQadaFastWith(db);
    return Math.max(0, qadaFast?.total_missed ?? 0);
  });

// Days made up between two UTC instants. `updated_at` is written with
// `toISOString()`, so ISO bounds compare correctly as text. Sums the days, not the
// rows: completing a multi-day entry writes one ledger row carrying its whole count.
export const getCompletedCountBetweenWith = async (
  db: SQLiteDatabase,
  startIso: string,
  endIso: string
): Promise<number> => {
  const row = await db.getFirstAsync<{ total: number | null }>(
    `SELECT COALESCE(SUM(count), 0) AS total FROM ${QADA_HISTORY_TABLE}
     WHERE type = ? AND updated_at >= ? AND updated_at < ?;`,
    [QADA_ENTRY_TYPE.COMPLETED, startIso, endIso]
  );
  return row?.total ?? 0;
};

const getCompletedCountBetween = (startIso: string, endIso: string): Promise<number> =>
  sharedDb.run((db) => getCompletedCountBetweenWith(db, startIso, endIso));

// ---------------------------------------------------------------------------
// Android widget taps. The widget never opens this database: it journals each tap
// and the app writes them here, once each, stamped with the tap's time.
// ---------------------------------------------------------------------------

/** One tap from the widget's journal (QadaJournal.kt). */
export type QadaWidgetOp = {
  id: number;
  kind: QadaWidgetOpKind;
  at: number;
  record: number | null;
};

/** The rows the widget's record rule reads: [id, count, type, status, createdAt, updatedAt]. */
export type QadaWidgetRow = [number, number, string, string, string, string];

export type QadaWidgetLedger = {
  totals: { missed: number; completed: number; updatedAt: string } | null;
  rows: QadaWidgetRow[];
  lastId: number;
  /** The newest widget tap written here. */
  applied: number;
};

/** A tap that fails this many times in a row is logged and skipped. */
export const QADA_WIDGET_OP_TRIES = 3;

// applied: the newest tap written; stuck and tries: the tap that last failed.
const ensureWidgetOpsWith = (db: SQLiteDatabase) =>
  db.execAsync(
    `CREATE TABLE IF NOT EXISTS ${QADA_WIDGET_OPS_TABLE} (id INTEGER PRIMARY KEY, applied INTEGER NOT NULL, stuck INTEGER, tries INTEGER NOT NULL DEFAULT 0);
     INSERT OR IGNORE INTO ${QADA_WIDGET_OPS_TABLE} (id, applied, tries) VALUES (1, 0, 0);`
  );

const appliedWith = async (db: SQLiteDatabase): Promise<number> =>
  (
    await db.getFirstAsync<{ applied: number }>(
      `SELECT applied FROM ${QADA_WIDGET_OPS_TABLE} WHERE id = 1;`
    )
  )?.applied ?? 0;

// The same choice as useRecordDay and QadaRecordRule.kt: the oldest open batch.
const oldestOpenBatchWith = (db: SQLiteDatabase) =>
  db.getFirstAsync<QadaHistory>(
    `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE type = ? AND status = ? ORDER BY created_at ASC, id ASC LIMIT 1;`,
    [QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.PENDING]
  );

// An Undo finds its record by the stamp the record wrote, as the widget does.
// Among rows with that stamp the highest id is the record, as in QadaRecordRule.kt.
const undoWidgetRecordWith = async (db: SQLiteDatabase, record: number, now: string) => {
  const stamp = new Date(record).toISOString();
  const row = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM ${QADA_HISTORY_TABLE} WHERE type = ? AND created_at = ? ORDER BY id DESC LIMIT 1;`,
    [QADA_ENTRY_TYPE.COMPLETED, stamp]
  );
  const batch = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM ${QADA_HISTORY_TABLE} WHERE type = ? AND status != ? AND updated_at = ? ORDER BY id DESC LIMIT 1;`,
    [QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.DELETED, stamp]
  );
  if (row && batch) await restoreCompletionWith(db, row.id, batch.id, now);
};

const applyWidgetOpWith = async (db: SQLiteDatabase, op: QadaWidgetOp) => {
  const now = new Date(op.at).toISOString();
  if (op.kind === QADA_WIDGET_OP.RECORD) {
    const batch = await oldestOpenBatchWith(db);
    if (batch && (await getQadaFastWith(db))) await completeOneDayWith(db, batch.id, now);
  } else if (op.record !== null) {
    await undoWidgetRecordWith(db, op.record, now);
  }
};

const markAppliedWith = (db: SQLiteDatabase, id: number) =>
  db.runAsync(
    `UPDATE ${QADA_WIDGET_OPS_TABLE} SET applied = ?, stuck = NULL, tries = 0 WHERE id = 1;`,
    [id]
  );

/** Counts a failed tap; true once it has failed [QADA_WIDGET_OP_TRIES] times. */
const failedWith = async (db: SQLiteDatabase, id: number): Promise<boolean> =>
  withWriteLock(db, async () => {
    await db.runAsync(
      `UPDATE ${QADA_WIDGET_OPS_TABLE} SET tries = CASE WHEN stuck = ? THEN tries + 1 ELSE 1 END, stuck = ? WHERE id = 1;`,
      [id, id]
    );
    const row = await db.getFirstAsync<{ tries: number }>(
      `SELECT tries FROM ${QADA_WIDGET_OPS_TABLE} WHERE id = 1;`
    );
    if ((row?.tries ?? 0) < QADA_WIDGET_OP_TRIES) return false;
    await markAppliedWith(db, id);
    return true;
  });

/** Writes one tap and its mark in one transaction; true when the tables changed. */
const applyWidgetOpOnceWith = (db: SQLiteDatabase, op: QadaWidgetOp): Promise<boolean> =>
  withWriteLock(db, async () => {
    if (op.id <= (await appliedWith(db))) return false;
    const before = await db.getFirstAsync<{ n: number }>("SELECT total_changes() AS n;");
    try {
      await applyWidgetOpWith(db, op);
    } catch (error) {
      // Both are thrown before any write: a tap with nothing left to write is consumed.
      if (!(error instanceof NoOpenDay) && !(error instanceof RestoreMissed)) throw error;
    }
    const after = await db.getFirstAsync<{ n: number }>("SELECT total_changes() AS n;");
    await markAppliedWith(db, op.id);
    return (after?.n ?? 0) !== (before?.n ?? 0);
  });

/**
 * Writes the widget's taps the database lacks, in id order, each with its mark in
 * one transaction, so a tap is written once. A failed tap stops the run, so later
 * taps wait for it; after [QADA_WIDGET_OP_TRIES] failures it is skipped.
 * Resolves to whether any tap changed the tables.
 */
const applyWidgetOps = (ops: QadaWidgetOp[]): Promise<boolean> =>
  sharedDb.run(async (db) => {
    let changed = false;
    try {
      await ensureWidgetOpsWith(db);
      const applied = await appliedWith(db);
      const fresh = ops.filter(({ id }) => id > applied).sort((a, b) => a.id - b.id);
      for (const op of fresh) {
        try {
          changed = (await applyWidgetOpOnceWith(db, op)) || changed;
        } catch (error) {
          const skipped = await failedWith(db, op.id);
          safeLogEvent(LOG_EVENT.QADA_DB_WIDGET_TAP_FAILED, { id: op.id, skipped }, error);
          if (!skipped) break;
        }
      }
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_WIDGET_BATCH_FAILED, { count: ops.length }, error);
    }
    return changed;
  });

/** The tables the widget draws and records against, and its newest tap written, in one read. */
const getWidgetLedger = (): Promise<QadaWidgetLedger | null> =>
  sharedDb.run(async (db) => {
    try {
      await ensureWidgetOpsWith(db);
      return await withWriteLock(db, async () => {
        const totals = await getQadaFastWith(db);
        const batches = await db.getAllAsync<QadaHistory>(
          `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE type = ? AND status != ?;`,
          [QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.DELETED]
        );
        // Undo reverses only the newest record: a later one ends the offer.
        const newest = await db.getFirstAsync<QadaHistory>(
          `SELECT * FROM ${QADA_HISTORY_TABLE} WHERE type = ? ORDER BY id DESC LIMIT 1;`,
          [QADA_ENTRY_TYPE.COMPLETED]
        );
        const last = await db.getFirstAsync<{ id: number | null }>(
          `SELECT MAX(id) AS id FROM ${QADA_HISTORY_TABLE};`
        );
        const rows = [...batches, ...(newest ? [newest] : [])].map((row): QadaWidgetRow => [
          row.id,
          row.count,
          row.type,
          row.status,
          row.created_at,
          row.updated_at,
        ]);
        return {
          totals: totals && {
            missed: totals.total_missed,
            completed: totals.total_completed,
            updatedAt: totals.updated_at,
          },
          rows,
          lastId: last?.id ?? 0,
          applied: await appliedWith(db),
        };
      });
    } catch (error) {
      safeLogEvent(LOG_EVENT.QADA_DB_WIDGET_LEDGER_READ_FAILED, {}, error);
      return null;
    }
  });

export const QadaDB = {
  initialize: initializeDB,
  getQadaFast,
  addMissedFasts,
  getHistory,
  getPendingEntries,
  completeAllDaysFromEntry,
  deleteEntryWithUndo,
  restoreDeletedEntry,
  updateEntry,
  restoreEditedEntry,
  completeOneDayFromEntry,
  getNewestCompletionId,
  getCompletions,
  restoreCompletion,
  getSettings,
  updateSettings,
  resetAll,
  getRemainingCount,
  getCompletedCountBetween,
  applyWidgetOps,
  getWidgetLedger,
};
