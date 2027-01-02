import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

jest.mock("expo-file-system", () => ({ Directory: class {}, File: class {}, Paths: {} }));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { buildWidgetSnapshot } from "@/services/widgetSnapshotFile";
import { PLACE_TIMES_TABLE, SAVED_PLACES_TABLE } from "@/constants/DB";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import fixture from "@/utils/__tests__/fixtures/athkar-widget-periods.json";
/* eslint-enable import/first */

const read = (...path: string[]) => readFileSync(join(REPO_ROOT, ...path), "utf8");

const ANDROID_SNAPSHOT = read(
  "android/app/src/main/java/dev/nedaa/android/widgets/common/WidgetSnapshot.kt"
);
const IOS_DB_DIR = join(REPO_ROOT, "ios/NedaaWidget/Services/Database");
const IOS_DATA_SERVICES = readdirSync(IOS_DB_DIR)
  .filter((f) => f.endsWith(".swift"))
  .map((f) => readFileSync(join(IOS_DB_DIR, f), "utf8"));
const JS_PAYLOADS = read("src/services/widgetPayloads.ts");

const keysIn = (value: unknown, into = new Set<string>()): Set<string> => {
  if (Array.isArray(value)) value.forEach((v) => keysIn(v, into));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      into.add(k);
      keysIn(v, into);
    }
  return into;
};

const columnList = (sql: string) => sql.split(",").map((c) => c.trim());

// A key the widget reads but the app never writes falls back to a default without
// an error, so the widget shows zeros or stale text. Both sides are read from source.
describe("widget data the native widgets read", () => {
  test("every key the Android snapshot parser reads is in the snapshot the app writes", () => {
    const parsed = [...ANDROID_SNAPSHOT.matchAll(/\.(?:opt\w+|isNull)\("(\w+)"/g)].map((m) => m[1]);
    const snapshot = buildWidgetSnapshot({
      nowMs: Date.parse("2026-12-10T12:00:00+03:00"),
      timezone: "Asia/Riyadh",
      hijriDaysOffset: 0,
      useWesternNumerals: false,
      language: "ar",
      // Stored days, so the per-day keys and the athkar spans are written.
      prayerDays: fixture.scenarios[0].days as unknown as DayPrayerTimes[],
      hijriLabel: "",
      hijriDate: { day: 1, month: 1, year: 1448 },
      importantDays: [{ id: "", name: "", hijriLabel: "", dateISO: "" }],
      ramadan: { ramadanStartISO: "", ramadanLength: 0 },
      athkar: {
        morning: { completed: 0, total: 0, completedAt: null },
        evening: { completed: 0, total: 0, completedAt: null },
        streak: { current: 0, longest: 0 },
      },
      qadaTotals: { totalMissed: 0, totalCompleted: 0 },
      qadaCompletedToday: 0,
      places: [
        {
          id: "cairo",
          name: "Cairo",
          timezone: "Africa/Cairo",
          prayerDays: fixture.scenarios[0].days as unknown as DayPrayerTimes[],
        },
      ],
    });
    const written = keysIn(snapshot);

    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed.filter((k) => !written.has(k))).toEqual([]);
  });

  test("the iOS widgets read the saved places' tables as the app writes them", () => {
    const places = read("src/services/places-db.ts");
    const inserted = [...places.matchAll(/INTO \$\{\w+\}\s+\((.+?)\)/g)].map((m) =>
      columnList(m[1])
    );
    const database = IOS_DATA_SERVICES.join("\n");
    const [, listed, order] =
      /SELECT (.+?) FROM \\\(savedPlacesTable\) ORDER BY (\w+)/.exec(database) ?? [];

    expect(inserted).toEqual([
      ["place_id", "date", "timezone", "timings", "other_timings"],
      expect.arrayContaining([...columnList(listed), order]),
    ]);
    expect(database).toContain(`savedPlacesTable = "${SAVED_PLACES_TABLE}"`);
    expect(database).toContain(`placeTimesTable = "${PLACE_TIMES_TABLE}"`);
  });

  // Every SELECT from a widget_* table in the widget's Swift, table names resolved where
  // the query interpolates a `let name = "widget_…"` constant.
  test("every column an iOS widget selects is one the app inserts", () => {
    const selects = IOS_DATA_SERVICES.flatMap((source) => {
      const constants = new Map(
        [...source.matchAll(/let (\w+) = "(widget_\w+)"/g)].map((m) => [m[1], m[2]])
      );
      return [...source.matchAll(/SELECT (.+?) FROM (?:\\\((\w+)\)|(widget_\w+))/g)].flatMap(
        (m) => {
          const table = m[2] ? constants.get(m[2]) : m[3];
          return table ? [{ table, columns: columnList(m[1]) }] : [];
        }
      );
    });
    const inserted = (table: string) =>
      columnList(
        JS_PAYLOADS.match(new RegExp(`INSERT (?:OR REPLACE )?INTO ${table} \\((.+?)\\)`))?.[1] ?? ""
      );

    expect(selects.map((s) => s.table)).toEqual(
      expect.arrayContaining(["widget_important_days", "widget_hijri_today"])
    );
    for (const { table, columns } of selects) {
      expect({ table, missing: columns.filter((c) => !inserted(table).includes(c)) }).toEqual({
        table,
        missing: [],
      });
    }
  });
});
