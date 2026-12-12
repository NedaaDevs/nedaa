import { addDays } from "date-fns";
import { Platform } from "react-native";

import { WIDGET_ATHKAR_PERIODS_COLUMNS, WIDGET_ATHKAR_PERIODS_TABLE } from "@/constants/DB";
import { PlatformType } from "@/enums/app";
import { PrayerTimesDB, sharedDb } from "@/services/db";
import { useLocationStore } from "@/stores/location";
import { AppLogger } from "@/utils/appLogger";
import { athkarSpans } from "@/utils/athkarPeriodRule";
import type { AthkarSpan } from "@/utils/athkarPeriodRule";
import { dateToInt, timeZonedNow } from "@/utils/date";
import { reloadAthkarWidgets } from "expo-widget";

const log = AppLogger.create("widgets");

const columns = Object.keys(WIDGET_ATHKAR_PERIODS_COLUMNS);

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS ${WIDGET_ATHKAR_PERIODS_TABLE} (${Object.entries(
  WIDGET_ATHKAR_PERIODS_COLUMNS
)
  .map(([name, type]) => `${name} ${type}`)
  .join(", ")});`;

const INSERT = `INSERT INTO ${WIDGET_ATHKAR_PERIODS_TABLE} (${columns.join(", ")}) VALUES (${columns
  .map(() => "?")
  .join(",")})`;

// Spans from the stored times of yesterday through two days ahead, so the
// iOS widgets turn athkar periods at Fajr and Asr as the app does.
const athkarSpansNow = async (timezone: string): Promise<AthkarSpan[]> => {
  const today = timeZonedNow(timezone);
  const dates = [-1, 0, 1, 2].map((offset) => dateToInt(addDays(today, offset)));
  const days = await Promise.all(dates.map((date) => PrayerTimesDB.getPrayerTimesByDate(date)));
  return athkarSpans(days, timezone);
};

const writeSpans = async (): Promise<void> => {
  let spans: AthkarSpan[];
  try {
    spans = await athkarSpansNow(useLocationStore.getState().locationDetails.timezone);
  } catch (e: unknown) {
    // The table keeps the last good spans; no stored days clears it instead.
    log.e("Sync", "athkar spans read failed", e instanceof Error ? e : undefined);
    return;
  }
  try {
    await sharedDb.run(async (db) => {
      await db.execAsync(CREATE_TABLE);
      await db.withTransactionAsync(async () => {
        await db.runAsync(`DELETE FROM ${WIDGET_ATHKAR_PERIODS_TABLE}`);
        for (const span of spans) {
          await db.runAsync(INSERT, [span.from, span.until, span.period, span.day]);
        }
      });
    });
    reloadAthkarWidgets();
  } catch (e: unknown) {
    log.e("Sync", "athkar spans write failed", e instanceof Error ? e : undefined);
  }
};

// One write at a time, each reading after the last lands, so an older read
// never overwrites newer times.
let queue: Promise<void> = Promise.resolve();

// The only writer of the spans: rewrites them from the stored times, then
// reloads the athkar widgets. Runs after each store of prayer times, on each
// return to the app and with the other widget payloads.
export const syncAthkarSpans = (): Promise<void> => {
  if (Platform.OS !== PlatformType.IOS) return Promise.resolve();
  // A throw is logged and the chain goes on, so later writes still run.
  queue = queue.then(writeSpans).catch((e: unknown) => {
    log.e("Sync", "athkar spans sync failed", e instanceof Error ? e : undefined);
  });
  return queue;
};
