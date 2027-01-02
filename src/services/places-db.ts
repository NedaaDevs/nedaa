import { PLACE_TIMES_TABLE, SAVED_PLACES_TABLE } from "@/constants/DB";
import { sharedDb, toPrayerDay, type PrayerTimesDBEntry } from "@/services/db";
import type { DayPrayerTimes } from "@/types/prayerTimes";

/** A saved place as the widgets read it, named in the app's language. */
export type WidgetPlace = { id: string; name: string; timezone: string };

const storeDays = (placeId: string, rows: PrayerTimesDBEntry[]): Promise<void> =>
  sharedDb.run((db) =>
    db.withTransactionAsync(async () => {
      for (const row of rows) {
        await db.runAsync(
          `INSERT OR REPLACE INTO ${PLACE_TIMES_TABLE}
             (place_id, date, timezone, timings, other_timings) VALUES (?, ?, ?, ?, ?);`,
          [placeId, row.date, row.timezone, row.timings, row.other_timings]
        );
      }
    })
  );

/** A place's stored days from `from` to `to` (YYYYMMDD, both kept), in order. */
const readDays = (placeId: string, from: number, to: number): Promise<DayPrayerTimes[]> =>
  sharedDb.run(async (db) => {
    const rows = await db.getAllAsync<PrayerTimesDBEntry>(
      `SELECT date, timezone, timings, other_timings FROM ${PLACE_TIMES_TABLE}
        WHERE place_id = ? AND date BETWEEN ? AND ? ORDER BY date;`,
      [placeId, from, to]
    );
    return rows.map(toPrayerDay).filter((day): day is DayPrayerTimes => day !== null);
  });

/** Deletes the days of every other place, and those before `oldest` (YYYYMMDD). */
const keepOnly = (placeIds: string[], oldest: number): Promise<void> =>
  sharedDb.run(async (db) => {
    const marks = placeIds.map(() => "?").join(", ");
    await db.runAsync(
      `DELETE FROM ${PLACE_TIMES_TABLE} WHERE date < ? OR place_id NOT IN (${marks});`,
      [oldest, ...placeIds]
    );
  });

const writeWidgetPlaces = (places: WidgetPlace[]): Promise<void> =>
  sharedDb.run((db) =>
    db.withTransactionAsync(async () => {
      await db.runAsync(`DELETE FROM ${SAVED_PLACES_TABLE};`);
      for (const [sort, { id, name, timezone }] of places.entries()) {
        await db.runAsync(
          `INSERT INTO ${SAVED_PLACES_TABLE} (id, sort, name, timezone) VALUES (?, ?, ?, ?);`,
          [id, sort, name, timezone]
        );
      }
    })
  );

const readWidgetPlaces = (): Promise<WidgetPlace[]> =>
  sharedDb.run((db) =>
    db.getAllAsync<WidgetPlace>(
      `SELECT id, name, timezone FROM ${SAVED_PLACES_TABLE} ORDER BY sort;`
    )
  );

export const PlacesDB = { storeDays, readDays, keepOnly, writeWidgetPlaces, readWidgetPlaces };
