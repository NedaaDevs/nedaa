import { AppState, type AppStateStatus, Platform } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

import { STEP_OUTCOME } from "@/constants/Location";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { applyProviderSettings } from "@/services/applyProviderSettings";
import { useRetryPrayerTimes } from "@/hooks/useRetryPrayerTimes";
import { fetchLandingAs } from "@/test-helpers/timesFetch";
import type { ManualLocation } from "@/types/location";
import fixture from "@/utils/__tests__/fixtures/athkar-widget-periods.json";

// Each writer of prayer times stores a new Asr; the iOS athkar widgets must
// read spans built from it, written before they reload.

/** The rows the widgets read, and every write and reload in order. */
const mockTable: unknown[][] = [];
const mockEvents: string[] = [];
/** Minutes the stored Asr moves once the store writes new times. */
const mockStored = { asrShift: 0 };

jest.mock("@/services/db", () => {
  const { scenarios } = jest.requireActual("@/utils/__tests__/fixtures/athkar-widget-periods.json");
  const shift = (iso: string, minutes: number) =>
    new Date(Date.parse(iso) + minutes * 60_000).toISOString();
  return {
    sharedDb: {
      run: (fn: (db: unknown) => Promise<void>) =>
        fn({
          execAsync: () => Promise.resolve(),
          runAsync: (sql: string, values?: unknown[]) => {
            if (sql.startsWith("DELETE FROM widget_athkar_periods")) {
              mockTable.length = 0;
              mockEvents.push("table");
            }
            if (sql.startsWith("INSERT INTO widget_athkar_periods")) mockTable.push(values ?? []);
            return Promise.resolve();
          },
          withTransactionAsync: (body: () => Promise<void>) => body(),
        }),
    },
    PrayerTimesDB: {
      getPrayerTimesByDate: (date: number) => {
        const day = scenarios[0].days.find((d: { date: number }) => d.date === date);
        if (!day) return Promise.resolve(null);
        const asr = shift(day.timings.asr, mockStored.asrShift);
        return Promise.resolve({ ...day, timings: { ...day.timings, asr } });
      },
      getPrayerTimesByDateRange: () => Promise.resolve([]),
      insertPrayerTimes: () => {
        mockStored.asrShift = 60;
        return Promise.resolve({ success: true });
      },
      cleanData: () => Promise.resolve(true),
    },
  };
});

jest.mock("expo-widget", () => ({
  reloadPrayerWidgets: jest.fn(),
  reloadAllWidgets: jest.fn(),
  reloadAthkarWidgets: jest.fn(() => mockEvents.push("reload")),
}));
jest.mock("expo-widgets", () => ({ refreshAllWidgets: jest.fn() }));
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("@/utils/location", () => ({
  CITY_CHANGE_THRESHOLD: 10,
  calculateDistance: jest.fn(),
  checkLocationPermission: jest.fn(async () => ({ granted: false })),
  readLocation: jest.fn(),
}));
jest.mock("@/adapters/location", () => ({ reverseGeocodeAsync: jest.fn() }));
jest.mock("@/api/geocodeApi", () => ({ geocodeApi: { reverseGeocode: jest.fn() } }));
jest.mock("@/api/prayerTimes.api", () => ({
  prayerTimesApi: { get: jest.fn(), getProviders: jest.fn() },
}));
jest.mock("@/adapters/providers", () => ({
  getAdapterByProviderId: () => ({ fromApplied: () => null }),
}));
jest.mock("@/stores/providerSettings", () => ({
  __esModule: true,
  default: { getState: () => ({ currentProviderId: "aladhan", setInEffect: () => {} }) },
}));
// 09:00 on 10 December in Riyadh; the stored days run 9 to 12 December.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  timeZonedNow: () => new Date(2026, 11, 10, 9, 0),
}));
// The resume path: a verified place whose times were never stored.
jest.mock("@/utils/timesPlace", () => ({
  readTimesPlace: jest.fn(
    async () => jest.requireActual("@/constants/Location").TIMES_PLACE.AWAITING_TIMES
  ),
}));
jest.mock("@/services/cityCheck", () => ({ runCityCheck: jest.fn(), markAppLeft: jest.fn() }));
jest.mock("@/utils/alarmScheduler", () => ({
  ensureAlarmsScheduled: jest.fn(async () => {}),
  rescheduleAllAlarms: jest.fn(async () => {}),
  waitForAlarmStores: jest.fn(async () => true),
}));
jest.mock("@/stores/notification", () => ({
  useNotificationStore: { getState: () => ({ rescheduleIfNeeded: jest.fn(async () => {}) }) },
}));

const RIYADH: ManualLocation = {
  cityId: 108410,
  name: "Riyadh",
  names: { ar: "الرياض", ur: null, ms: null },
  region: null,
  countryCode: "SA",
  country: { name: "Saudi Arabia", names: { ar: "السعودية", ur: null, ms: null } },
  latitude: 24.68773,
  longitude: 46.72185,
  timezone: "Asia/Riyadh",
};

const riyadh = fixture.scenarios[0];
/** When the evening of 10 December starts once Asr moves an hour later. */
const newAsr = Date.parse(riyadh.days.find((d) => d.date === 20261210)!.timings.asr) + 3_600_000;
const eveningStart = () =>
  mockTable.find(([, , period, day]) => period === "evening" && day === 20261210)?.[0];

const expectNewAsrBeforeReload = () => {
  expect(eveningStart()).toBe(newAsr);
  expect(mockEvents.slice(-2)).toEqual(["table", "reload"]);
};

describe("the athkar spans after new prayer times are stored", () => {
  beforeEach(() => {
    Platform.OS = "ios";
    mockTable.length = 0;
    mockEvents.length = 0;
    mockStored.asrShift = 0;
    useLocationStore.getState().setManualLocation(RIYADH);
    usePrayerTimesStore.setState({
      hasError: false,
      loadingTimes: false,
      getPrayerTimes: fetchLandingAs(async () => true),
    });
  });

  it("follow a new calculation method or Asr school", async () => {
    await applyProviderSettings(
      {
        saveSettings: async () => ({}),
        loadPrayerTimes: usePrayerTimesStore.getState().loadPrayerTimes,
        scheduleAllNotifications: async () => {},
        rescheduleAllAlarms: async () => STEP_OUTCOME.SKIPPED,
        reloadPrayerWidgets: () => {},
        markSettingsApplied: () => {},
      },
      () => {}
    );
    expectNewAsrBeforeReload();
  });

  it("follow a retried load", async () => {
    const { result } = await renderHook(() => useRetryPrayerTimes());
    await act(async () => {
      result.current();
    });
    await act(async () => {
      while (usePrayerTimesStore.getState().loadingTimes) await Promise.resolve();
    });
    expectNewAsrBeforeReload();
  });

  it("follow the refetch on a return to the app, and roll forward on each return", async () => {
    const addListener = jest.spyOn(AppState, "addEventListener");
    // Required here so the listener shares this file's stores.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@/utils/foregroundReschedule").registerForegroundReschedule();
    const onChange = addListener.mock.calls.at(-1)![1] as (state: AppStateStatus) => void;
    onChange("active");
    await act(async () => {
      for (let i = 0; i < 200; i++) await new Promise(setImmediate);
    });
    // Each stored year writes, then the resume writes: each before its reload.
    const writes = mockEvents.length / 2;
    expect(writes).toBeGreaterThanOrEqual(2);
    expect(mockEvents).toEqual(Array.from({ length: writes }, () => ["table", "reload"]).flat());
    expect(eveningStart()).toBe(newAsr);
  });
});
