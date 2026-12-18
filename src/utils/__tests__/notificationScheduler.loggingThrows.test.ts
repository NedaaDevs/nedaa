import { Platform } from "react-native";
import { ATHAN_REFUSAL, scheduleAthan } from "expo-alarm";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import { BOOKING_REFUSAL } from "@/constants/logEvents/booking";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { PRAYER_ID } from "@/constants/Prayer";
import { PlatformType } from "@/enums/app";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import type { NotificationSettings } from "@/types/notification";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { formatEvent } from "@/utils/logEvent";
import { scheduleNotification, scheduleRecurringNotification } from "@/utils/notifications";
import { scheduleAllNotifications } from "@/utils/notificationScheduler";

// The real logger runs; a test can make its formatter throw.
jest.mock("@/utils/logEvent", () => {
  const actual = jest.requireActual("@/utils/logEvent");
  return { ...actual, formatEvent: jest.fn(actual.formatEvent) };
});
jest.mock("expo-file-system", () => {
  class Directory {
    exists = true;
    create = () => undefined;
    list = () => [];
  }
  class File {
    exists = true;
    create = () => undefined;
    textSync = () => "";
    writeSync = () => undefined;
    delete = () => undefined;
  }
  return { File, Directory, Paths: { document: "doc", cache: "cache" } };
});
jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  PermissionStatus: { GRANTED: "granted", DENIED: "denied" },
}));
jest.mock("@/utils/notifications", () => ({
  checkPermissions: jest.fn(() => Promise.resolve({ status: "granted" })),
  cancelAllScheduledNotifications: jest.fn(),
  scheduleNotification: jest.fn(),
  scheduleRecurringNotification: jest.fn(),
}));
jest.mock("expo-alarm", () => ({
  ...jest.requireActual("expo-alarm"),
  scheduleAthan: jest.fn(),
  cancelAllAthans: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@/utils/qadaNotificationScheduler", () => ({ scheduleQadaNotifications: jest.fn() }));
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
// The sound helpers reach the athkar store, which opens SQLite.
jest.mock("@/stores/athkar", () => ({ useAthkarStore: { getState: jest.fn() } }));
jest.mock("@/utils/customSoundManager", () => ({
  isCustomSoundKey: () => false,
  createChannelWithCustomSound: jest.fn(),
}));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/notificationChannels", () => ({
  createNotificationChannels: jest.fn(),
  getNotificationChannelId: () => "test-channel",
}));

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const SETTINGS: NotificationSettings = {
  enabled: true,
  defaults: {
    prayer: { enabled: true, sound: "makkahAthan1", vibration: true },
    iqama: { enabled: true, sound: "iqama1", vibration: true, timing: 10 },
    preAthan: { enabled: true, sound: "tasbih", vibration: true, timing: 15 },
    qada: { enabled: false, sound: "tasbih", vibration: true },
  },
  overrides: {},
};
const ATHKAR_ON = {
  morningNotification: { type: ATHKAR_TYPE.MORNING, enabled: true, hour: 6, minute: 0 },
  eveningNotification: { type: ATHKAR_TYPE.EVENING, enabled: true, hour: 18, minute: 0 },
};

const DAYS: DayPrayerTimes[] = [27, 28].map((day) => ({
  date: Number(`202610${day}`),
  timezone: ZONE,
  timings: {
    fajr: `2026-10-${day}T01:40:00Z`,
    dhuhr: `2026-10-${day}T09:00:00Z`,
    asr: `2026-10-${day}T12:20:00Z`,
    maghrib: `2026-10-${day}T14:30:00Z`,
    isha: `2026-10-${day}T16:00:00Z`,
  },
  otherTimings: {} as DayPrayerTimes["otherTimings"],
}));

/** A run with refusals of every kind, so every booking line is written. */
const bookWithRefusals = async () => {
  jest.mocked(scheduleRecurringNotification).mockResolvedValue({
    success: false,
    message: "denied",
    refusal: BOOKING_REFUSAL.NO_PERMISSION,
  });
  jest.mocked(scheduleNotification).mockImplementation(async (_date, input) =>
    input.data?.prayerId === PRAYER_ID.MAGHRIB && input.data?.type === NOTIFICATION_TYPE.PRAYER
      ? {
          success: false,
          message: "failed",
          refusal: BOOKING_REFUSAL.SYSTEM_ERROR,
          error: new Error("refused"),
        }
      : { success: true, id: "booked" }
  );
  jest.mocked(scheduleAthan).mockResolvedValue({
    booked: false,
    refusal: ATHAN_REFUSAL.NATIVE_ERROR,
    error: new Error("boom"),
  });
  const result = await scheduleAllNotifications(SETTINGS, ATHKAR_ON, DAYS, ZONE, false, {
    fullAthanPlayback: true,
  });
  return {
    result,
    notifications: jest.mocked(scheduleNotification).mock.calls,
    reminders: jest.mocked(scheduleRecurringNotification).mock.calls,
    athans: jest.mocked(scheduleAthan).mock.calls,
  };
};

beforeEach(() => {
  resetMemoryKv();
  jest.clearAllMocks();
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  jest.useFakeTimers({ now: new Date("2026-10-26T20:00:00Z") });
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("a logger that throws", () => {
  it("books the same alerts, with the same arguments, as a logger that works", async () => {
    const working = await bookWithRefusals();
    expect(working.notifications.length).toBeGreaterThan(0);
    expect(working.athans.length).toBeGreaterThan(0);

    resetMemoryKv();
    jest.clearAllMocks();
    jest.mocked(formatEvent).mockImplementation(() => {
      throw new Error("formatter broke");
    });
    const throwing = await bookWithRefusals();

    expect(throwing.notifications).toEqual(working.notifications);
    expect(throwing.reminders).toEqual(working.reminders);
    expect(throwing.athans).toEqual(working.athans);
    expect(throwing.result).toEqual(working.result);
  });
});
