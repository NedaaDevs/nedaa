import { Platform } from "react-native";

import fixture from "@/utils/__tests__/fixtures/athkar-widget-periods.json";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

const mockRunAsync = jest.fn((..._args: unknown[]) => Promise.resolve());
const mockDayByDate = jest.fn((_date: number): Promise<unknown> => Promise.resolve(null));
jest.mock("@/services/db", () => ({
  sharedDb: {
    run: (fn: (db: unknown) => Promise<void>) =>
      fn({
        execAsync: () => Promise.resolve(),
        runAsync: mockRunAsync,
        withTransactionAsync: (body: () => Promise<void>) => body(),
      }),
  },
  PrayerTimesDB: { getPrayerTimesByDate: (date: number) => mockDayByDate(date) },
}));
// 09:00 on 10 December in Riyadh; its stored days run 9 to 12 December.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  timeZonedNow: () => new Date(2026, 11, 10, 9, 0),
  HijriNative: {
    today: () => ({ year: 1448, month: 6, day: 20 }),
    fromTimestamp: () => ({ year: 1448, month: 6, day: 20 }),
    toGregorian: () => ({ year: 2027, month: 2, day: 8 }),
    addDays: (d: unknown) => d,
    differenceInDays: () => 0,
    getDaysInMonth: () => 30,
  },
}));
jest.mock("expo-widget", () => ({ reloadAllWidgets: jest.fn(), reloadAthkarWidgets: jest.fn() }));
jest.mock("expo-widgets", () => ({ refreshAllWidgets: jest.fn(() => Promise.resolve()) }));
jest.mock("@/services/widgetSnapshot", () => ({ writeWidgetSnapshot: jest.fn() }));
jest.mock("@/hooks/usePlace", () => ({ storedPlace: () => ({ city: "Riyadh" }) }));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { syncWidgetPayloads } from "@/services/widgetPayloads";
import { syncAthkarSpans } from "@/services/widgetAthkarPeriods";
import { useLocationStore } from "@/stores/location";
/* eslint-enable import/first */

const riyadh = fixture.scenarios[0];
const calls = (sql: string) =>
  mockRunAsync.mock.calls.filter(([query]) => String(query).includes(sql));

describe("the athkar spans the iOS widgets read", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Platform.OS = "ios";
    const { locationDetails } = useLocationStore.getState();
    useLocationStore.setState({ locationDetails: { ...locationDetails, timezone: "Asia/Riyadh" } });
  });

  it("writes the spans built from yesterday through two days ahead", async () => {
    const byDate = new Map(riyadh.days.map((day) => [day.date, day]));
    mockDayByDate.mockImplementation((date) => Promise.resolve(byDate.get(date) ?? null));
    await syncWidgetPayloads();
    expect(mockDayByDate.mock.calls.map(([date]) => date)).toEqual([
      20261209, 20261210, 20261211, 20261212,
    ]);
    expect(calls("DELETE FROM widget_athkar_periods")).toHaveLength(1);
    expect(calls("INSERT INTO widget_athkar_periods").map(([, values]) => values)).toEqual(
      riyadh.spans.map(({ from, until, period, day }) => [from, until, period, day])
    );
  });

  it("keeps the last spans, and still writes the config, when the stored days fail to read", async () => {
    mockDayByDate.mockImplementation(() => Promise.reject(new Error("db closed")));
    await syncWidgetPayloads();
    expect(calls("widget_athkar_periods")).toHaveLength(0);
    expect(calls("widget_config")).toHaveLength(1);
  });

  it("clears the spans when the read succeeds with no stored days", async () => {
    mockDayByDate.mockImplementation(() => Promise.resolve(null));
    await syncAthkarSpans();
    expect(calls("DELETE FROM widget_athkar_periods")).toHaveLength(1);
    expect(calls("INSERT INTO widget_athkar_periods")).toHaveLength(0);
  });

  it("ends on the refetch's times when they land while the payload sync runs", async () => {
    // The payload sync's reads hang on the gate with the old times; reads
    // asked after the refetch stores answer at once with the new ones.
    let asrShift = 0;
    let holding = true;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const shifted = (day: (typeof riyadh.days)[number], minutes: number) => ({
      ...day,
      timings: {
        ...day.timings,
        asr: new Date(Date.parse(day.timings.asr) + minutes * 60_000).toISOString(),
      },
    });
    mockDayByDate.mockImplementation((date) => {
      const day = riyadh.days.find((d) => d.date === date);
      const answer = day ? shifted(day, asrShift) : null;
      return holding ? gate.then(() => answer) : Promise.resolve(answer);
    });
    const flush = async () => {
      for (let i = 0; i < 50; i++) await new Promise(setImmediate);
    };
    const payloads = syncWidgetPayloads();
    for (let i = 0; i < 50 && mockDayByDate.mock.calls.length < 4; i++) {
      await new Promise(setImmediate);
    }
    expect(mockDayByDate).toHaveBeenCalledTimes(4);
    // The refetch stores Asr an hour later and writes its spans in full
    // before the payload sync's old reads return.
    asrShift = 60;
    holding = false;
    const refetch = syncAthkarSpans();
    await flush();
    release();
    await Promise.all([payloads, refetch]);
    const rows = mockRunAsync.mock.calls.filter(([q]) =>
      String(q).startsWith("INSERT INTO widget_athkar_periods")
    );
    const last = rows.slice(-riyadh.spans.length).map(([, values]) => values as unknown[]);
    const evening = riyadh.spans.find(
      (span) => span.period === "evening" && span.day === 20261210
    )!;
    expect(last.find(([, , period, day]) => period === "evening" && day === 20261210)?.[0]).toBe(
      evening.from + 3_600_000
    );
  });

  it("leaves the spans alone on Android, whose widgets never read them", async () => {
    Platform.OS = "android";
    await syncWidgetPayloads();
    expect(mockDayByDate).not.toHaveBeenCalled();
    expect(calls("widget_athkar_periods")).toHaveLength(0);
    expect(calls("widget_config")).toHaveLength(1);
  });
});
