import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

jest.mock("expo-file-system", () => ({ Directory: class {}, File: class {}, Paths: {} }));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { buildWidgetSnapshot } from "@/services/widgetSnapshotFile";
/* eslint-enable import/first */

const read = (...path: string[]) => readFileSync(join(REPO_ROOT, ...path), "utf8");

const ANDROID_SNAPSHOT = read(
  "android/app/src/main/java/dev/nedaa/android/widgets/common/WidgetSnapshot.kt"
);
const IOS_IMPORTANT_DAYS = read("ios/NedaaWidget/Services/Database/ImportantDaysDataService.swift");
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
      nowMs: Date.UTC(2027, 1, 10, 9),
      timezone: "Asia/Riyadh",
      hijriDaysOffset: 0,
      useWesternNumerals: false,
      prayerDays: [],
      hijriLabel: "",
      importantDays: [{ id: "", name: "", hijriLabel: "", dateISO: "" }],
      athkar: {
        morning: { completed: 0, total: 0, completedAt: null },
        evening: { completed: 0, total: 0, completedAt: null },
        streak: { current: 0, longest: 0 },
      },
      qadaTotals: { totalMissed: 0, totalCompleted: 0 },
      qadaCompletedToday: 0,
    });
    // prayerTimes.days is empty here, so add the per-day keys SnapshotDay declares.
    const written = keysIn(snapshot);
    ["date", "timings", "otherTimings"].forEach((k) => written.add(k));

    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed.filter((k) => !written.has(k))).toEqual([]);
  });

  test("every column the iOS Important Days widget selects is one the app inserts", () => {
    const selected = IOS_IMPORTANT_DAYS.match(/SELECT (.+?) FROM \\\(importantDaysTable\)/)?.[1];
    const inserted = JS_PAYLOADS.match(/INSERT INTO widget_important_days \((.+?)\)/)?.[1];

    expect(selected).toBeDefined();
    expect(inserted).toBeDefined();
    const columns = columnList(inserted!);
    expect(columnList(selected!).filter((c) => !columns.includes(c))).toEqual([]);
  });
});
