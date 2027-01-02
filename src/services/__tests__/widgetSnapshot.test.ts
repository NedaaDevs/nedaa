// Each mock carries its argument tuple, so the call assertions below typecheck.
type AthkarStub = {
  morning: { completed: number; total: number; completedAt: string | null };
  evening: { completed: number; total: number; completedAt: string | null };
  streak: { current: number; longest: number };
};

const mockWriteSnapshotFile = jest.fn<Promise<void>, [unknown]>(async () => {});
jest.mock("@/services/widgetSnapshotFile", () => ({
  ...jest.requireActual("@/services/widgetSnapshotFile"),
  writeSnapshotFile: (s: unknown) => mockWriteSnapshotFile(s),
}));

const mockRefreshAllWidgets = jest.fn<Promise<void>, []>(async () => {});
jest.mock("expo-widgets", () => ({
  refreshAllWidgets: () => mockRefreshAllWidgets(),
}));

const mockGetByRange = jest.fn<Promise<unknown[]>, [number, number]>(async () => []);
jest.mock("@/services/db", () => ({
  PrayerTimesDB: {
    getPrayerTimesByDateRange: (start: number, end: number) => mockGetByRange(start, end),
  },
}));
const mockAthkar = jest.fn<Promise<AthkarStub>, [number]>(async () => ({
  morning: { completed: 0, total: 0, completedAt: null },
  evening: { completed: 0, total: 0, completedAt: null },
  streak: { current: 0, longest: 0 },
}));
const mockReadPlaceDays = jest.fn<Promise<unknown[]>, [string, number, number]>(async () => []);
const mockReadPlaces = jest.fn<Promise<unknown[]>, []>(async () => []);
jest.mock("@/services/places-db", () => ({
  PlacesDB: {
    readWidgetPlaces: () => mockReadPlaces(),
    readDays: (id: string, from: number, to: number) => mockReadPlaceDays(id, from, to),
  },
}));
jest.mock("@/services/athkar-db", () => ({
  AthkarDB: { getWidgetSnapshotData: (d: number) => mockAthkar(d) },
}));
const mockQadaCount = jest.fn<Promise<number>, [string, string]>(async () => 2);
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    getCompletedCountBetween: (startIso: string, endIso: string) => mockQadaCount(startIso, endIso),
    getWidgetLedger: async () => ({ totals: null, rows: [], lastId: 0, applied: 3 }),
  },
}));
jest.mock("@/services/widgetPayloads", () => ({
  buildHijriTodayPayload: () => ({ hijriLabel: "H", hijriDate: { day: 1, month: 9, year: 1448 } }),
  buildImportantDaysPayload: () => [],
  buildRamadanPayload: () => ({ ramadanStartISO: "2027-02-08", ramadanLength: 29 }),
}));
jest.mock("@/stores/app", () => ({ useAppStore: { getState: () => ({ hijriDaysOffset: 1 }) } }));
jest.mock("@/stores/location", () => ({
  useLocationStore: { getState: () => ({ locationDetails: { timezone: "Asia/Riyadh" } }) },
}));
jest.mock("@/stores/preferences", () => ({
  usePreferencesStore: { getState: () => ({ useWesternNumerals: true }) },
}));
jest.mock("@/stores/qada", () => ({
  useQadaStore: { getState: () => ({ totalMissed: 7, totalCompleted: 3 }) },
}));
jest.mock("@/localization/i18n", () => ({
  __esModule: true,
  default: { t: (k: string) => k, language: "ar" },
}));
const mockStoredPlace = jest.fn<{ city: string | undefined }, [unknown, string]>(() => ({
  city: "مكة المكرمة",
}));
jest.mock("@/hooks/usePlace", () => ({
  storedPlace: (t: unknown, language: string) => mockStoredPlace(t, language),
}));
// The module under test calls AppLogger.create() at import time, before an outer
// const would be initialised, so the stub is built inside the factory and read back
// through the mocked import.
jest.mock("@/utils/appLogger", () => {
  const stub = { i: jest.fn(), w: jest.fn(), e: jest.fn() };
  return { AppLogger: { create: () => stub } };
});

// eslint-disable-next-line import/first -- imports must follow jest.mock hoisting
import { Platform } from "react-native";
// eslint-disable-next-line import/first
import { syncWidgetSnapshot, writeWidgetSnapshot } from "@/services/widgetSnapshot";
// eslint-disable-next-line import/first
import { AppLogger } from "@/utils/appLogger";
// eslint-disable-next-line import/first
import fixture from "@/utils/__tests__/fixtures/athkar-widget-periods.json";

const mockLog = AppLogger.create("widgets") as unknown as {
  i: jest.Mock;
  w: jest.Mock;
  e: jest.Mock;
};

// jest-expo pins Platform.OS per preset; the module under test branches on it, so each
// test sets it explicitly rather than depending on which preset ran.
const setPlatform = (os: "android" | "ios") => {
  (Platform as { OS: string }).OS = os;
};

beforeEach(() => {
  jest.clearAllMocks();
  setPlatform("android");
  jest.useFakeTimers().setSystemTime(Date.parse("2026-09-06T01:00:00Z"));
});
afterEach(() => jest.useRealTimers());

describe("writeWidgetSnapshot", () => {
  test("reads the athkar counts of the day the period credits, yesterday before Fajr", async () => {
    mockGetByRange.mockResolvedValueOnce(fixture.scenarios[0].days);
    jest.setSystemTime(Date.parse("2026-12-10T00:30:00+03:00"));

    await writeWidgetSnapshot();

    expect(mockGetByRange).toHaveBeenCalledWith(20261209, 20261212);
    expect(mockAthkar).toHaveBeenCalledWith(20261209);
  });

  test("gathers from both databases and the stores, then writes", async () => {
    await writeWidgetSnapshot();

    expect(mockGetByRange).toHaveBeenCalledWith(20260905, 20260908);
    // No stored times: the clock's noon split credits the calendar day.
    expect(mockAthkar).toHaveBeenCalledWith(20260906);
    expect(mockQadaCount).toHaveBeenCalledWith(
      "2026-09-05T21:00:00.000Z",
      "2026-09-06T21:00:00.000Z"
    );
    expect(mockWriteSnapshotFile).toHaveBeenCalledTimes(1);
    const written = mockWriteSnapshotFile.mock.calls[0][0] as {
      config: unknown;
      city: string;
      hijriToday: unknown;
      qada: unknown;
      ramadan: unknown;
    };
    expect(written.config).toEqual({
      useWesternNumerals: true,
      timezone: "Asia/Riyadh",
      hijriDaysOffset: 1,
      // The language the snapshot text is in.
      language: "ar",
    });
    expect(written.city).toBe("مكة المكرمة");
    expect(mockStoredPlace).toHaveBeenCalledWith(expect.any(Function), "ar");
    expect(written.qada).toEqual({
      date: 20260906,
      totalMissed: 7,
      totalCompleted: 3,
      completedToday: 2,
      ledger: { totals: null, rows: [], lastId: 0 },
      widgetOpsApplied: 3,
    });
    expect(written.ramadan).toEqual({ ramadanStartISO: "2027-02-08", ramadanLength: 29 });
    expect(written.hijriToday).toEqual({
      date: 20260906,
      hijriLabel: "H",
      day: 1,
      month: 9,
      year: 1448,
    });
  });

  test("carries each saved place's days by its own calendar", async () => {
    const cairo = { id: "360630", name: "القاهرة", timezone: "Africa/Cairo" };
    mockReadPlaces.mockResolvedValueOnce([cairo]);
    mockReadPlaceDays.mockResolvedValueOnce([
      { date: 20260906, timezone: cairo.timezone, timings: { fajr: "f" }, otherTimings: {} },
    ]);
    await writeWidgetSnapshot();

    expect(mockReadPlaceDays).toHaveBeenCalledWith(cairo.id, 20260905, 20260908);
    const written = mockWriteSnapshotFile.mock.calls[0][0] as { places: unknown };
    expect(written.places).toEqual([
      { ...cairo, days: [{ date: 20260906, timings: { fajr: "f" }, otherTimings: {} }] },
    ]);
  });

  test("a failed read of the saved places still writes the user's own times", async () => {
    mockReadPlaces.mockRejectedValueOnce(new Error("locked"));
    await writeWidgetSnapshot();

    expect(mockWriteSnapshotFile).toHaveBeenCalledTimes(1);
    expect((mockWriteSnapshotFile.mock.calls[0][0] as { places: unknown }).places).toEqual([]);
  });

  test("a failed place read still writes the snapshot, with no city", async () => {
    mockStoredPlace.mockImplementationOnce(() => {
      throw new Error("no place");
    });
    await writeWidgetSnapshot();

    expect(mockWriteSnapshotFile).toHaveBeenCalledTimes(1);
    expect((mockWriteSnapshotFile.mock.calls[0][0] as { city: string }).city).toBe("");
    expect(mockLog.w).toHaveBeenCalledWith("Sync", "widget city lookup failed: no place");
  });

  test("is a no-op off Android", async () => {
    setPlatform("ios");
    await writeWidgetSnapshot();
    expect(mockGetByRange).not.toHaveBeenCalled();
    expect(mockWriteSnapshotFile).not.toHaveBeenCalled();
  });

  test("serializes overlapping writes so they cannot share the temp file", async () => {
    let finishWrite!: () => void;
    const blockedWrite = new Promise<void>((resolve) => {
      finishWrite = resolve;
    });
    mockWriteSnapshotFile.mockReturnValueOnce(blockedWrite);

    const first = writeWidgetSnapshot();
    // Wait until the first write holds the file open.
    while (mockWriteSnapshotFile.mock.calls.length === 0) await Promise.resolve();
    const second = writeWidgetSnapshot();
    await Promise.resolve();
    expect(mockGetByRange).toHaveBeenCalledTimes(1);
    expect(mockWriteSnapshotFile).toHaveBeenCalledTimes(1);

    finishWrite();
    await Promise.all([first, second]);
    expect(mockWriteSnapshotFile).toHaveBeenCalledTimes(2);
  });

  test("a failed write does not block the next sync", async () => {
    mockWriteSnapshotFile.mockRejectedValueOnce(new Error("disk full"));
    await Promise.all([writeWidgetSnapshot(), writeWidgetSnapshot()]);
    expect(mockWriteSnapshotFile).toHaveBeenCalledTimes(2);
  });

  test("never throws: a failed write is logged and the previous file stays", async () => {
    mockWriteSnapshotFile.mockRejectedValueOnce(new Error("disk full"));
    await expect(writeWidgetSnapshot()).resolves.toBeUndefined();
    expect(mockLog.e).toHaveBeenCalledWith("Snapshot", expect.any(String), expect.any(Error));
  });
});

describe("syncWidgetSnapshot", () => {
  test("writes, then repaints Android", async () => {
    await syncWidgetSnapshot();
    expect(mockWriteSnapshotFile).toHaveBeenCalledTimes(1);
    expect(mockRefreshAllWidgets).toHaveBeenCalledTimes(1);
  });

  test("a failed repaint is logged, not thrown", async () => {
    mockRefreshAllWidgets.mockRejectedValueOnce(new Error("no widget host"));
    await expect(syncWidgetSnapshot()).resolves.toBeUndefined();
    expect(mockWriteSnapshotFile).toHaveBeenCalledTimes(1);
    expect(mockLog.e).toHaveBeenCalledWith("Snapshot", expect.any(String), expect.any(Error));
  });

  test("does nothing on iOS — the WidgetKit reload budget is not touched", async () => {
    setPlatform("ios");
    await syncWidgetSnapshot();
    expect(mockRefreshAllWidgets).not.toHaveBeenCalled();
  });
});
