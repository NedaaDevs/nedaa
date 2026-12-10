import { Platform } from "react-native";

jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

const mockRunAsync = jest.fn((..._args: unknown[]) => Promise.resolve());
jest.mock("@/services/db", () => ({
  sharedDb: {
    run: (fn: (db: unknown) => Promise<void>) =>
      fn({
        execAsync: () => Promise.resolve(),
        runAsync: mockRunAsync,
        withTransactionAsync: (body: () => Promise<void>) => body(),
      }),
  },
}));
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  timeZonedNow: () => new Date(Date.UTC(2026, 0, 1)),
  HijriNative: {
    today: () => ({ year: 1448, month: 1, day: 17 }),
    fromTimestamp: () => ({ year: 1448, month: 1, day: 17 }),
    toGregorian: () => ({ year: 2026, month: 1, day: 1 }),
    addDays: (d: unknown) => d,
    differenceInDays: () => 0,
    getDaysInMonth: () => 30,
  },
}));
const mockReloadAll = jest.fn();
jest.mock("expo-widget", () => ({ reloadAllWidgets: () => mockReloadAll() }));
const mockRefreshAll = jest.fn(() => Promise.resolve());
jest.mock("expo-widgets", () => ({ refreshAllWidgets: () => mockRefreshAll() }));
const mockWriteSnapshot = jest.fn(() => Promise.resolve());
jest.mock("@/services/widgetSnapshot", () => ({ writeWidgetSnapshot: () => mockWriteSnapshot() }));
const mockStoredPlace = jest.fn(() => ({ city: "Riyadh" }));
jest.mock("@/hooks/usePlace", () => ({ storedPlace: () => mockStoredPlace() }));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { syncWidgetPayloads } from "@/services/widgetPayloads";
/* eslint-enable import/first */

describe("syncWidgetPayloads", () => {
  it("writes the stored city into widget_config for the iOS prayer widget", async () => {
    Platform.OS = "ios";
    await syncWidgetPayloads();
    const config = mockRunAsync.mock.calls.find(([sql]) => String(sql).includes("widget_config"));
    expect(String(config?.[0])).toContain("city");
    expect(config?.[1]).toEqual(expect.arrayContaining(["Riyadh"]));
  });

  it("still writes widget_config, with no city, when the city lookup throws", async () => {
    Platform.OS = "ios";
    mockRunAsync.mockClear();
    mockStoredPlace.mockImplementationOnce(() => {
      throw new Error("no place yet");
    });
    await syncWidgetPayloads();
    const config = mockRunAsync.mock.calls.find(([sql]) => String(sql).includes("widget_config"));
    expect(config?.[1]).toEqual([expect.anything(), expect.anything(), expect.anything(), ""]);
  });

  // The background refresh calls this one function on both platforms.
  it("reloads the iOS widgets after the tables are written", async () => {
    Platform.OS = "ios";
    jest.clearAllMocks();
    await syncWidgetPayloads();
    expect(mockReloadAll).toHaveBeenCalledTimes(1);
    expect(mockWriteSnapshot).not.toHaveBeenCalled();
  });

  it("writes the Android snapshot file and repaints after the tables are written", async () => {
    Platform.OS = "android";
    jest.clearAllMocks();
    await syncWidgetPayloads();
    const tables = mockRunAsync.mock.invocationCallOrder.at(-1) ?? 0;
    expect(mockWriteSnapshot.mock.invocationCallOrder[0]).toBeGreaterThan(tables);
    expect(mockRefreshAll).toHaveBeenCalledTimes(1);
    expect(mockReloadAll).not.toHaveBeenCalled();
  });
});
