import { AppLogger } from "@/utils/appLogger";
import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";
import { Paths } from "expo-file-system";
import { z } from "zod";

// Constants
import { DB_NAME, TABLE_NAME } from "@/constants/DB";
import { appGroupId } from "@/constants/App";

// Enums
import { PlatformType } from "@/enums/app";
// Types
import {
  DayPrayerTimes,
  OtherTimings,
  PrayerTimesResponse,
  PrayerTimings,
} from "@/types/prayerTimes";

// Utils
import { timestampToDateInt } from "@/utils/date";
import { isPrayerTimings, isOtherTimings } from "@/utils/typeGuards";
import { createSerializedDatabase } from "@/utils/serializedDatabase";

const log = AppLogger.create("db");

export type PrayerTimesDBEntry = {
  date: number;
  timezone: string;
  timings: string;
  other_timings: string;
};

const PrayerTimesDBSchema = z.object({
  date: z.number(),
  timezone: z.string(),
  timings: z.string(),
  other_timings: z.string(),
});

type SuccessInsert = {
  success: boolean;
  insertedCount: number;
  error?: undefined;
};
type FailedInsert = {
  success: boolean;
  error: Error;
  insertedCount: number;
};

type InsertResult = SuccessInsert | FailedInsert;

export const getDirectory = async (): Promise<string> => {
  // for iOS make the db shared in the app group, so we can access the db from the widgets and other app extensions
  if (Platform.OS === PlatformType.IOS) {
    return Paths.appleSharedContainers?.[appGroupId]?.uri;
  }

  return SQLite.defaultDatabaseDirectory;
};

// Serialized single-connection wrapper. Every logical operation runs through
// sdb.run(db => ...) under a shared lock, so multi-statement operations are
// atomic against each other and only one physical connection ever touches the file.
const sdb = createSerializedDatabase(async () => {
  const db = await SQLite.openDatabaseAsync(
    DB_NAME,
    { useNewConnection: true },
    await getDirectory()
  );
  // The widget extension writes this file too; wait up to 2 s for its lock.
  await db.execAsync(
    `PRAGMA busy_timeout = 2000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      date INTEGER PRIMARY KEY,
      timezone TEXT NOT NULL,
      timings TEXT NOT NULL,
      other_timings TEXT NOT NULL
    );`
  );
  return db;
});

const initializeDB = () => sdb.run(async () => {});

// qada-db and umrah-db persist into THIS same database file. They route through
// the same serialized wrapper so every access to DB_NAME shares one connection
// and one lock — no second connection, no interleaving on the shared handle.
export const sharedDb = sdb;

const batchInsertPrayerTimesEntries = async (
  entries: PrayerTimesDBEntry[]
): Promise<InsertResult> => {
  if (entries.length === 0) {
    return { success: true, insertedCount: 0 };
  }

  return sdb.run(async (db) => {
    try {
      let insertedCount = 0;

      await db.withTransactionAsync(async () => {
        for (const entry of entries) {
          try {
            // Validate against schema and prepare data
            const validatedEntry = PrayerTimesDBSchema.parse(entry);

            log.d("PrayerTimes", `Inserting entry for date: ${validatedEntry.date}`);

            await db.runAsync(
              `INSERT OR REPLACE INTO ${TABLE_NAME}
             (date, timezone, timings, other_timings)
             VALUES (?, ?, ?, ?);`,
              [
                validatedEntry.date,
                validatedEntry.timezone,
                validatedEntry.timings,
                validatedEntry.other_timings,
              ]
            );
            insertedCount++;
          } catch (entryError) {
            log.e("PrayerTimes", "Error processing entry", entryError);
            throw entryError; // Abort transaction on error
          }
        }
      });

      return { success: true, insertedCount };
    } catch (error) {
      log.e("PrayerTimes", "Critical error during batch insert", error);
      return {
        success: false,
        error: error instanceof Error ? error : new Error(String(error)),
        insertedCount: 0,
      };
    }
  });
};

const processPrayerTimesData = (data: PrayerTimesResponse): PrayerTimesDBEntry[] => {
  const results: PrayerTimesDBEntry[] = [];

  try {
    const { timezone, months } = data;

    for (const monthEntries of Object.values(months)) {
      for (const entry of monthEntries) {
        // Validate date format
        const dateInt = timestampToDateInt(parseInt(entry.date), timezone);

        if (isNaN(dateInt)) {
          throw new Error(`Invalid date format: ${entry.date}`);
        }

        // Destructure timings
        const { fajr, dhuhr, asr, maghrib, isha, ...otherTimings } = entry.timings;

        // Create and validate entry
        const dbEntry = PrayerTimesDBSchema.parse({
          date: dateInt,
          timezone,
          timings: JSON.stringify({ fajr, dhuhr, asr, maghrib, isha }),
          other_timings: JSON.stringify(otherTimings),
        });

        results.push(dbEntry);
      }
    }

    return results;
  } catch (error) {
    throw new Error("Invalid prayer times data structure", { cause: error });
  }
};

const insertPrayerTimes = async (data: PrayerTimesResponse) => {
  try {
    const processedEntries = PrayerTimesDB.processPrayerTimesData(data);
    const result = await PrayerTimesDB.batchInsertPrayerTimesEntries(processedEntries);

    if (!result.success) {
      throw result.error;
    }

    return result;
  } catch (error) {
    log.e("PrayerTimes", "Insertion process failed", error);
    throw error;
  }
};

const getPrayerTimesByDate = (date: number): Promise<DayPrayerTimes | null> =>
  sdb.run(async (db) => {
    try {
      const result = await db.getFirstAsync<PrayerTimesDBEntry>(
        `SELECT * FROM ${TABLE_NAME} WHERE date = ?;`,
        [date]
      );

      if (!result) {
        return null;
      }

      const parsedTimings = JSON.parse(result.timings) as PrayerTimings;
      const parsedOtherTimings = JSON.parse(result.other_timings) as OtherTimings;

      // Validate parsed data matches our types
      if (!isPrayerTimings(parsedTimings)) {
        log.e("PrayerTimes", "Invalid prayer timings format");
        return null;
      }

      if (!isOtherTimings(parsedOtherTimings)) {
        log.e("PrayerTimes", "Invalid other timings format");
        return null;
      }

      const timings: PrayerTimings = parsedTimings;
      const otherTimings: OtherTimings = parsedOtherTimings;

      return {
        date: result.date,
        timezone: result.timezone,
        timings,
        otherTimings,
      };
    } catch (dbError) {
      log.e("PrayerTimes", "Error accessing database", dbError);
      return null;
    }
  });

/**
 * Get prayer times for a range of dates
 * @param {number} startDate - Start date in format YYYYMMDD
 * @param {number} endDate - End date in format YYYYMMDD (inclusive)
 * @returns {Promise<DayPrayerTimes[]>} - Array of prayer times sorted by date
 */
const getPrayerTimesByDateRange = async (
  startDate: number,
  endDate: number
): Promise<DayPrayerTimes[]> => {
  if (!startDate || !endDate || startDate > endDate) {
    log.e("PrayerTimes", `Invalid date range: ${startDate} to ${endDate}`);
    return [];
  }

  return sdb.run(async (db) => {
    try {
      const query = `SELECT * FROM ${TABLE_NAME} WHERE date BETWEEN ? AND ? ORDER BY date ASC;`;
      const results = await db.getAllAsync(query, [startDate, endDate]);

      if (!results || results.length === 0) {
        return [];
      }

      const prayerTimes: DayPrayerTimes[] = [];

      for (const result of results as PrayerTimesDBEntry[]) {
        try {
          const parsedTimings = JSON.parse(result.timings) as PrayerTimings;
          const parsedOtherTimings = JSON.parse(result.other_timings) as OtherTimings;

          // Validate parsed data
          if (!isPrayerTimings(parsedTimings) || !isOtherTimings(parsedOtherTimings)) {
            log.e("PrayerTimes", `Invalid timings format for date ${result.date}`);
            continue;
          }

          prayerTimes.push({
            date: result.date,
            timezone: result.timezone,
            timings: parsedTimings,
            otherTimings: parsedOtherTimings,
          });
        } catch (parseError) {
          log.e("PrayerTimes", `Error parsing timings for date ${result.date}`, parseError);
        }
      }

      return prayerTimes;
    } catch (dbError) {
      log.e("PrayerTimes", "Error accessing database for date range", dbError);
      return [];
    }
  });
};

/**
 * Delete prayer times data older than the specified cutoff date
 * @param {number} cutoffDate - Delete data older than this date (in YYYYMMDD format)
 * @returns {Promise<boolean>} - Success or failure of the cleanup operation
 */
const cleanData = (cutoffDate: number): Promise<boolean> =>
  sdb.run(async (db) => {
    try {
      log.i("PrayerTimes", `Cleaning up prayer times data older than ${cutoffDate}`);

      // Delete records older than the cutoff date
      const query = `DELETE FROM ${TABLE_NAME} WHERE date < ?`;
      await db.runAsync(query, [cutoffDate]);

      log.i("PrayerTimes", "Cleanup completed successfully");
      return true;
    } catch (error) {
      log.e("PrayerTimes", "Error cleaning up old data", error);
      return false;
    }
  });

/** Deletes the days after `lastKeptDate` (YYYYMMDD); false on failure. */
const deleteDaysAfter = (lastKeptDate: number): Promise<boolean> =>
  sdb.run(async (db) => {
    try {
      await db.runAsync(`DELETE FROM ${TABLE_NAME} WHERE date > ?`, [lastKeptDate]);
      return true;
    } catch (error) {
      log.e("PrayerTimes", "Error deleting prayer times after a date", error);
      return false;
    }
  });

export const PrayerTimesDB = {
  run: sdb.run,
  initialize: initializeDB,
  batchInsertPrayerTimesEntries,
  processPrayerTimesData,
  insertPrayerTimes,
  getPrayerTimesByDate,
  getPrayerTimesByDateRange,
  cleanData,
  deleteDaysAfter,
};
