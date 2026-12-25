import { PermissionStatus } from "expo-notifications";

import { BOOKING_REASON } from "@/constants/logEvents/booking";
import { PRAYER_ID } from "@/constants/Prayer";
import { useNotificationStore } from "@/stores/notification";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { checkPermissions, scheduleNotification } from "@/utils/notifications";

// The store runs the real scheduler here; only the phone's side is mocked.
jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  PermissionStatus: { GRANTED: "granted", DENIED: "denied" },
}));
jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("@/utils/notifications", () => ({
  checkPermissions: jest.fn(),
  cancelAllScheduledNotifications: jest.fn(),
  scheduleNotification: jest.fn(() => Promise.resolve({ success: true, id: "booked" })),
  scheduleRecurringNotification: jest.fn(() => Promise.resolve({ success: true, id: "booked" })),
}));
jest.mock("expo-alarm", () => ({
  ...jest.requireActual("expo-alarm"),
  scheduleAthan: jest.fn(() => Promise.resolve({ booked: true })),
  cancelAllAthans: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@/utils/qadaNotificationScheduler", () => ({ scheduleQadaNotifications: jest.fn() }));
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    flush: jest.fn(),
    getSettings: jest.fn(() => Promise.resolve(null)),
    getRemainingCount: jest.fn(() => Promise.resolve(0)),
  },
}));
jest.mock("@/stores/customSounds", () => ({
  useCustomSoundsStore: { getState: () => ({ customSounds: [] }) },
}));
jest.mock("@/stores/quranReminders", () => ({
  useQuranRemindersStore: { getState: () => ({ reminders: [] }) },
}));
// Number formatting reads the locale from the app store, which opens SQLite.
jest.mock("@/stores/app", () => ({
  __esModule: true,
  default: { getState: () => ({ locale: "en" }) },
}));
jest.mock("@/stores/athkar", () => ({ useAthkarStore: { getState: jest.fn() } }));
jest.mock("@/utils/customSoundManager", () => ({
  isCustomSoundKey: () => false,
  createChannelWithCustomSound: jest.fn(),
  buildUsedSoundsSet: jest.fn(() => new Set()),
}));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/notificationChannels", () => ({
  createNotificationChannels: jest.fn(),
  getNotificationChannelId: () => "test-channel",
}));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: { getState: jest.fn(() => ({ locationDetails: { timezone: mockZone() } })) },
}));
jest.mock("@/stores/prayerTimes", () => ({
  __esModule: true,
  default: { getState: jest.fn(() => ({ twoWeeksTimings: mockDays() })) },
}));

const mockZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const DAY_MS = 86_400_000;

/** Two days of prayers, all after the run. */
const mockDays = (): DayPrayerTimes[] =>
  [1, 2].map((ahead) => {
    const ymd = new Date(Date.now() + ahead * DAY_MS).toISOString().slice(0, 10);
    return {
      date: Number(ymd.replace(/-/g, "")),
      timezone: mockZone(),
      timings: {
        [PRAYER_ID.FAJR]: `${ymd}T01:40:00Z`,
        [PRAYER_ID.DHUHR]: `${ymd}T09:00:00Z`,
        [PRAYER_ID.ASR]: `${ymd}T12:20:00Z`,
        [PRAYER_ID.MAGHRIB]: `${ymd}T14:30:00Z`,
        [PRAYER_ID.ISHA]: `${ymd}T16:00:00Z`,
      },
      otherTimings: {} as DayPrayerTimes["otherTimings"],
    };
  });

const store = () => useNotificationStore.getState();
const phoneAllows = (allowed: boolean) =>
  jest.mocked(checkPermissions).mockResolvedValue({
    status: allowed ? PermissionStatus.GRANTED : PermissionStatus.DENIED,
  } as Awaited<ReturnType<typeof checkPermissions>>);
const alertsBooked = () => jest.mocked(scheduleNotification).mock.calls.length;

beforeEach(() => {
  resetMemoryKv();
  jest.clearAllMocks();
  useNotificationStore.setState((state) => ({
    settings: { ...state.settings, enabled: true, overrides: {} },
    lastScheduledDate: null,
    pendingReschedule: false,
    batchDepth: 0,
    isScheduling: false,
  }));
});

describe("alerts after notification permission is granted", () => {
  it("leaves the day unbooked when a run finds no permission", async () => {
    phoneAllows(false);

    const result = await store().scheduleAllNotifications(BOOKING_REASON.LAUNCH);

    expect(result.success).toBe(false);
    expect(alertsBooked()).toBe(0);
    expect(store().lastScheduledDate).toBeNull();
  });

  it("books on the next return once the phone allows them", async () => {
    phoneAllows(false);
    await store().scheduleAllNotifications(BOOKING_REASON.LAUNCH);

    phoneAllows(true);
    await store().rescheduleIfNeeded(false);

    expect(alertsBooked()).toBeGreaterThan(0);
    expect(store().lastScheduledDate).not.toBeNull();
  });

  it("books once on a day whose permission went off and on after a booking", async () => {
    phoneAllows(true);
    await store().scheduleAllNotifications(BOOKING_REASON.LAUNCH);
    const bookedFirst = alertsBooked();
    expect(bookedFirst).toBeGreaterThan(0);
    const bookedOn = store().lastScheduledDate;

    phoneAllows(false);
    await store().scheduleAllNotifications(BOOKING_REASON.LAUNCH);
    expect(alertsBooked()).toBe(bookedFirst);
    expect(store().lastScheduledDate).toBe(bookedOn);

    phoneAllows(true);
    await store().rescheduleIfNeeded(false);

    expect(alertsBooked()).toBe(bookedFirst);
  });
});
