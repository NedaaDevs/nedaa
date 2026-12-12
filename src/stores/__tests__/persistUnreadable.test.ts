import {
  ALARM_GUIDE_STORE_KEY,
  ALARM_SETTINGS_STORE_KEY,
  ATHKAR_STORE_KEY,
  NOTIFICATION_STORE_KEY,
  PREFERENCES_STORE_KEY,
  QURAN_READER_STORE_KEY,
} from "@/constants/DB";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
// What the athkar and notification stores reach at import, kept off the device.
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
jest.mock("@/services/athkar-db", () => ({ AthkarDB: { initialize: jest.fn(async () => {}) } }));
jest.mock("@/services/qada-db", () => ({ QadaDB: { flush: jest.fn() } }));
jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("@/utils/notifications", () => ({ cancelAllScheduledNotifications: jest.fn() }));
jest.mock("@/utils/notificationScheduler", () => ({
  scheduleAllNotifications: jest.fn(async () => ({ success: true, scheduledCount: 0 })),
  shouldReschedule: jest.fn(() => false),
}));
jest.mock("@/utils/customSoundManager", () => ({ buildUsedSoundsSet: jest.fn(() => new Set()) }));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: { getState: () => ({ locationDetails: { timezone: "UTC" } }) },
}));
jest.mock("@/stores/prayerTimes", () => ({
  __esModule: true,
  default: { getState: () => ({ twoWeeksTimings: [] }) },
}));

type Persist = { hasHydrated: () => boolean };

// Each gated store, loaded by require: an import escapes isolateModules.
/* eslint-disable @typescript-eslint/no-require-imports */
const STORES: { name: string; key: string; load: () => Persist }[] = [
  {
    name: "alarm settings",
    key: ALARM_SETTINGS_STORE_KEY,
    load: () => {
      const m: typeof import("@/stores/alarmSettings") = require("@/stores/alarmSettings");
      return m.useAlarmSettingsStore.persist;
    },
  },
  {
    name: "alarm guide",
    key: ALARM_GUIDE_STORE_KEY,
    load: () => {
      const m: typeof import("@/stores/alarmGuide") = require("@/stores/alarmGuide");
      return m.useAlarmGuideStore.persist;
    },
  },
  {
    name: "preferences",
    key: PREFERENCES_STORE_KEY,
    load: () => {
      const m: typeof import("@/stores/preferences") = require("@/stores/preferences");
      return m.usePreferencesStore.persist;
    },
  },
  {
    name: "athkar",
    key: ATHKAR_STORE_KEY,
    load: () => {
      const m: typeof import("@/stores/athkar") = require("@/stores/athkar");
      return m.useAthkarStore.persist;
    },
  },
  {
    name: "notifications",
    key: NOTIFICATION_STORE_KEY,
    load: () => {
      const m: typeof import("@/stores/notification") = require("@/stores/notification");
      return m.useNotificationStore.persist;
    },
  },
  {
    name: "quran reader",
    key: QURAN_READER_STORE_KEY,
    load: () => {
      const m: typeof import("@/stores/quranReader") = require("@/stores/quranReader");
      return m.useQuranReaderStore.persist;
    },
  },
];

// Fake timers hold back timers and queueMicrotask, not promise jobs.
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

// The read and the queued step run on promise jobs alone.
const settle = async (): Promise<void> => {
  for (let job = 0; job < SETTLE_JOBS; job++) await Promise.resolve();
};
const SETTLE_JOBS = 20;

// A saved record as the persist middleware writes it, at the stores' version 0.
const savedRecord = (state: object): string => JSON.stringify({ state, version: 0 });

const writeRecord = (key: string, value: string): void => {
  const kv: typeof import("expo-sqlite/kv-store") = require("expo-sqlite/kv-store");
  kv.default.setItemSync(key, value);
};

describe.each(STORES)("the $name store with an unreadable saved record", ({ key, load }) => {
  // The mark has no reset, so each store loads on its own copy of it.
  it("reports itself unreadable, so its screen stops waiting", async () => {
    await jest.isolateModulesAsync(async () => {
      writeRecord(key, "{ not json");
      const persist = load();
      const read: typeof import("@/utils/persistRead") = require("@/utils/persistRead");
      await settle();

      expect(persist.hasHydrated()).toBe(false);
      expect(read.isPersistUnreadable(persist)).toBe(true);
    });
  });
});

describe("the athkar store", () => {
  const initializeOn = async (record: string): Promise<jest.Mock> => {
    let initialize = jest.fn();
    await jest.isolateModulesAsync(async () => {
      writeRecord(ATHKAR_STORE_KEY, record);
      const db: typeof import("@/services/athkar-db") = require("@/services/athkar-db");
      initialize = jest.mocked(db.AthkarDB.initialize);
      require("@/stores/athkar");
      await settle();
    });
    return initialize;
  };

  it("opens its database on the saved record", async () => {
    expect(await initializeOn(savedRecord({}))).toHaveBeenCalledTimes(1);
  });

  it("opens its database on the defaults when the record is unreadable", async () => {
    expect(await initializeOn("{ not json")).toHaveBeenCalledTimes(1);
  });
});

describe("the notification store", () => {
  it("brings an old saved record up to date as it reads it", async () => {
    await jest.isolateModulesAsync(async () => {
      writeRecord(NOTIFICATION_STORE_KEY, savedRecord({ migrationVersion: 0 }));
      const m: typeof import("@/stores/notification") = require("@/stores/notification");
      await settle();

      expect(m.useNotificationStore.persist.hasHydrated()).toBe(true);
      expect(m.useNotificationStore.getState().migrationVersion).toBeGreaterThan(0);
    });
  });
});
// The stores that log a failed read: their log domain and the words naming them.
const LOGGED: { key: string; domain: string; named: string }[] = [
  { key: ALARM_SETTINGS_STORE_KEY, domain: "alarm", named: "alarm settings" },
  { key: ATHKAR_STORE_KEY, domain: "athkar", named: "athkar settings" },
  {
    key: NOTIFICATION_STORE_KEY,
    domain: "notifications",
    named: "alert settings",
  },
  {
    key: QURAN_READER_STORE_KEY,
    domain: "quran-reader",
    named: "reader settings",
  },
];

it.each(LOGGED)(
  "logs a failed read in $domain, naming the $named",
  async ({ key, domain, named }) => {
    await jest.isolateModulesAsync(async () => {
      writeRecord(key, "{ not json");
      const logger: typeof import("@/utils/appLogger") = require("@/utils/appLogger");
      const warn = jest.spyOn(logger.AppLogger.create(domain), "w");
      STORES.find((store) => store.key === key)?.load();
      await settle();

      expect(warn).toHaveBeenCalledWith(
        "Store",
        expect.stringContaining(`Saved ${named} not read`)
      );
    });
  }
);
/* eslint-enable @typescript-eslint/no-require-imports */
