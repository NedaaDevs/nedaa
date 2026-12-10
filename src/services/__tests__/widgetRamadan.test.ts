type HijriDate = { year: number; month: number; day: number };

// A small Hijri calendar: 30-day months are enough for the offsets tested here.
let mockToday: HijriDate = { year: 1447, month: 9, day: 12 };
const mockStarts: Record<number, [number, number, number]> = {
  1447: [2026, 2, 18],
  1448: [2027, 2, 8],
};
const mockLengths: Record<number, number> = { 1447: 30, 1448: 29 };
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: {
    today: () => mockToday,
    addDays: (d: HijriDate, days: number): HijriDate => {
      const n = d.year * 360 + (d.month - 1) * 30 + (d.day - 1) + days;
      return {
        year: Math.floor(n / 360),
        month: Math.floor((n % 360) / 30) + 1,
        day: (n % 30) + 1,
      };
    },
    toGregorian: (year: number) => {
      const [y, m, d] = mockStarts[year];
      return { year: y, month: m, day: d };
    },
    getDaysInMonth: (_month: number, year: number) => mockLengths[year],
  },
}));

// The writer's SQL runs on Node's SQLite, so the migration and the insert execute.
type NodeDb = {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    run: (...params: unknown[]) => unknown;
    get: (...params: unknown[]) => unknown;
  };
};
const { DatabaseSync } = jest.requireActual<{ DatabaseSync: new (path: string) => NodeDb }>(
  "node:sqlite"
);
let mockNodeDb: NodeDb = new DatabaseSync(":memory:");
jest.mock("@/services/db", () => ({
  sharedDb: {
    run: (fn: (db: unknown) => Promise<void>) =>
      fn({
        execAsync: async (sql: string) => mockNodeDb.exec(sql),
        runAsync: async (sql: string, params: unknown[] = []) =>
          mockNodeDb.prepare(sql).run(...params),
        withTransactionAsync: async (write: () => Promise<void>) => write(),
      }),
  },
}));
jest.mock("expo-widget", () => ({ reloadAllWidgets: jest.fn() }));
jest.mock("expo-widgets", () => ({ refreshAllWidgets: jest.fn(async () => {}) }));
jest.mock("@/localization/i18n", () => ({ __esModule: true, default: { t: (k: string) => k } }));
jest.mock("@/utils/number", () => ({ formatNumberToLocale: (s: string) => s }));
jest.mock("@/utils/importantDays", () => ({ upcomingImportantDays: () => [] }));
jest.mock("@/stores/app", () => ({ useAppStore: { getState: () => ({ hijriDaysOffset: 0 }) } }));
jest.mock("@/stores/location", () => ({
  useLocationStore: { getState: () => ({ locationDetails: { timezone: "Asia/Riyadh" } }) },
}));
jest.mock("@/stores/preferences", () => ({
  usePreferencesStore: { getState: () => ({ useWesternNumerals: false }) },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import { buildRamadanPayload, syncWidgetPayloads } from "@/services/widgetPayloads";
/* eslint-enable import/first */

const ramadanOn = (today: HijriDate, hijriDaysOffset = 0) => {
  mockToday = today;
  return buildRamadanPayload({ timezone: "Asia/Riyadh", hijriDaysOffset });
};

describe("the Ramadan the widgets count", () => {
  test("is this Ramadan during it", () => {
    expect(ramadanOn({ year: 1447, month: 9, day: 12 })).toEqual({
      ramadanStartISO: "2026-02-18",
      ramadanLength: 30,
    });
  });

  test("is this year's Ramadan before it", () => {
    expect(ramadanOn({ year: 1447, month: 7, day: 3 }).ramadanStartISO).toBe("2026-02-18");
  });

  test("is next year's Ramadan after it", () => {
    expect(ramadanOn({ year: 1447, month: 10, day: 1 })).toEqual({
      ramadanStartISO: "2027-02-08",
      ramadanLength: 29,
    });
  });

  // +1 makes the user's 29 Sha'ban their 1 Ramadan, a Gregorian day earlier.
  test("follows the user's Hijri-day adjustment", () => {
    expect(ramadanOn({ year: 1447, month: 8, day: 29 }, 1).ramadanStartISO).toBe("2026-02-17");
    expect(ramadanOn({ year: 1447, month: 9, day: 1 }, -1).ramadanStartISO).toBe("2026-02-19");
  });

  // On the user's 1 Shawwal, Umm al-Qura's 30 Ramadan, the next Ramadan is the one written.
  test("moves on at the user's 1 Shawwal, not Umm al-Qura's", () => {
    expect(ramadanOn({ year: 1447, month: 9, day: 30 }, 1).ramadanStartISO).toBe("2027-02-07");
  });
});

describe("writing the Ramadan window", () => {
  beforeEach(() => {
    mockToday = { year: 1447, month: 9, day: 12 };
    mockNodeDb = new DatabaseSync(":memory:");
    Platform.OS = PlatformType.IOS;
  });

  const written = () =>
    mockNodeDb
      .prepare("SELECT hijriLabel, ramadanStartISO, ramadanLength FROM widget_hijri_today")
      .get();

  test("adds the columns to a database from before them", async () => {
    mockNodeDb.exec(
      `CREATE TABLE widget_hijri_today (id INTEGER PRIMARY KEY CHECK (id = 1), hijriLabel TEXT);
       INSERT INTO widget_hijri_today VALUES (1, 'old');`
    );

    await syncWidgetPayloads();

    expect(written()).toEqual(
      expect.objectContaining({ ramadanStartISO: "2026-02-18", ramadanLength: 30 })
    );
  });

  test("writes them into a new database", async () => {
    await syncWidgetPayloads();
    expect(written()).toEqual(
      expect.objectContaining({ ramadanStartISO: "2026-02-18", ramadanLength: 30 })
    );
  });

  test("writes them again on the next sync without failing on the existing columns", async () => {
    await syncWidgetPayloads();
    mockToday = { year: 1447, month: 10, day: 2 };
    await syncWidgetPayloads();
    expect(written()).toEqual(
      expect.objectContaining({ ramadanStartISO: "2027-02-08", ramadanLength: 29 })
    );
  });
});
