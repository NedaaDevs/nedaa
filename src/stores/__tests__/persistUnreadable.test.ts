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

describe.each(STORES)("the $name store with an unreadable saved record", ({ key, load }) => {
  // The mark has no reset, so each store loads on its own copy of it.
  it("reports itself unreadable, so its screen stops waiting", async () => {
    await jest.isolateModulesAsync(async () => {
      const kv: typeof import("expo-sqlite/kv-store") = require("expo-sqlite/kv-store");
      kv.default.setItemSync(key, "{ not json");
      const persist = load();
      const read: typeof import("@/utils/persistRead") = require("@/utils/persistRead");
      // The record is read at create(); the report follows a microtask later.
      await new Promise((settle) => setTimeout(settle, 0));

      expect(persist.hasHydrated()).toBe(false);
      expect(read.isPersistUnreadable(persist)).toBe(true);
    });
  });
});
/* eslint-enable @typescript-eslint/no-require-imports */
