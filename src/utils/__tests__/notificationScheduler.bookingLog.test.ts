import { Platform } from "react-native";
import { ATHAN_REFUSAL, scheduleAthan } from "expo-alarm";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import {
  BOOKED_ALERT,
  BOOKING_KIND,
  BOOKING_LOG_EVENT,
  BOOKING_REASON,
  BOOKING_REFUSAL,
} from "@/constants/logEvents/booking";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { PRAYER_ID } from "@/constants/Prayer";
import { PlatformType } from "@/enums/app";
import { SchedulingSkipReason } from "@/enums/notifications";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import type { NotificationSettings } from "@/types/notification";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { AppLogger } from "@/utils/appLogger";
import {
  checkPermissions,
  scheduleNotification,
  scheduleRecurringNotification,
} from "@/utils/notifications";
import { scheduleAllNotifications } from "@/utils/notificationScheduler";

jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  PermissionStatus: { GRANTED: "granted", DENIED: "denied" },
}));
jest.mock("@/utils/notifications", () => ({
  checkPermissions: jest.fn(() => Promise.resolve({ status: "granted" })),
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
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
    event: jest.fn(),
  },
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
const ATHKAR_OFF = {
  morningNotification: { ...ATHKAR_ON.morningNotification, enabled: false },
  eveningNotification: { ...ATHKAR_ON.eveningNotification, enabled: false },
};

/** `count` days from 27 Oct 2026, each with five prayers after the run. */
const days = (count: number): DayPrayerTimes[] =>
  Array.from({ length: count }, (_, i) => {
    const ymd = new Date(Date.UTC(2026, 9, 27 + i)).toISOString().slice(0, 10);
    return {
      date: Number(ymd.replace(/-/g, "")),
      timezone: ZONE,
      timings: {
        fajr: `${ymd}T01:40:00Z`,
        dhuhr: `${ymd}T09:00:00Z`,
        asr: `${ymd}T12:20:00Z`,
        maghrib: `${ymd}T14:30:00Z`,
        isha: `${ymd}T16:00:00Z`,
      },
      otherTimings: {} as DayPrayerTimes["otherTimings"],
    };
  });

/** The fields of every `name` event written, in order. */
const written = (name: string) =>
  jest
    .mocked(AppLogger.event)
    .mock.calls.filter(([event]) => event.name === name)
    .map(([, fields, error]) => ({ fields, error }));

const bookedLines = () => written(BOOKING_LOG_EVENT.ALERTS_BOOKED.name).map((w) => w.fields);
const refusedLines = () => written(BOOKING_LOG_EVENT.ALERTS_BOOK_REFUSED.name);

beforeEach(() => {
  resetMemoryKv();
  jest.clearAllMocks();
  // A test's own refusals would otherwise reach the tests after it.
  const booked = { success: true, id: "booked" } as const;
  jest.mocked(scheduleNotification).mockResolvedValue(booked);
  jest.mocked(scheduleRecurringNotification).mockResolvedValue(booked);
  jest.mocked(scheduleAthan).mockResolvedValue({ booked: true });
  jest.replaceProperty(Platform, "OS", PlatformType.IOS);
  jest.useFakeTimers({ now: new Date("2026-10-26T20:00:00Z") });
});
afterEach(() => {
  jest.useRealTimers();
});

describe("the booking run line", () => {
  it("counts what the iOS limit cut, and carries the run's reason", async () => {
    // 6 days x 5 prayers x 3 alerts = 90 wanted; 63 slots less 2 Athkar leaves 61.
    await scheduleAllNotifications(
      SETTINGS,
      ATHKAR_ON,
      days(6),
      ZONE,
      false,
      {},
      {
        reason: BOOKING_REASON.NEW_DAY,
      }
    );

    expect(bookedLines()).toContainEqual({
      kind: BOOKING_KIND.PRAYER_TIMES,
      reason: BOOKING_REASON.NEW_DAY,
      wanted: 90,
      booked: 61,
      cut: 29,
      refused: 0,
      fired: 0,
      reopen: true,
      hours: expect.any(Number),
    });
    expect(bookedLines()).toContainEqual(
      expect.objectContaining({
        kind: BOOKING_KIND.ATHKAR,
        reason: BOOKING_REASON.NEW_DAY,
        wanted: 2,
        booked: 2,
      })
    );
    expect(refusedLines()).toEqual([]);
  });

  it("cuts nothing on Android, where no pending limit applies", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);

    await scheduleAllNotifications(SETTINGS, ATHKAR_OFF, days(6), ZONE);

    expect(bookedLines()).toContainEqual(
      expect.objectContaining({
        kind: BOOKING_KIND.PRAYER_TIMES,
        reason: BOOKING_REASON.OTHER,
        wanted: 90,
        booked: 90,
        cut: 0,
      })
    );
  });

  it("counts a refused athan and keeps its cause", async () => {
    const libraryError = Object.assign(new Error("refused by the system"), {
      code: "ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE",
    });
    jest.mocked(scheduleNotification).mockImplementation(async (_date, input) => {
      if (input.data?.prayerId !== PRAYER_ID.MAGHRIB) return { success: true, id: "booked" };
      return input.data?.type === NOTIFICATION_TYPE.PRAYER
        ? {
            success: false,
            message: "failed",
            refusal: BOOKING_REFUSAL.SYSTEM_ERROR,
            error: libraryError,
          }
        : { success: false, message: "past", refusal: BOOKING_REFUSAL.PAST_TIME };
    });

    await scheduleAllNotifications(SETTINGS, ATHKAR_OFF, days(2), ZONE);

    // Each of two Maghribs: a refused athan, a past pre-athan and iqama.
    expect(bookedLines()).toContainEqual(
      expect.objectContaining({
        kind: BOOKING_KIND.PRAYER_TIMES,
        wanted: 30,
        booked: 24,
        refused: 6,
      })
    );
    expect(refusedLines()).toEqual(
      expect.arrayContaining([
        {
          fields: {
            kind: BOOKING_KIND.PRAYER_TIMES,
            alert: BOOKED_ALERT.ATHAN,
            code: BOOKING_REFUSAL.SYSTEM_ERROR,
            count: 2,
          },
          error: libraryError,
        },
        {
          fields: {
            kind: BOOKING_KIND.PRAYER_TIMES,
            alert: BOOKED_ALERT.PRE_ATHAN,
            code: BOOKING_REFUSAL.PAST_TIME,
            count: 2,
          },
          error: undefined,
        },
      ])
    );
  });

  it("keeps the cause of an athan the Android player refused", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    const nativeError = Object.assign(new Error("boom"), { code: "ATHAN_SCHEDULE_ERROR" });
    jest
      .mocked(scheduleAthan)
      .mockResolvedValueOnce({
        booked: false,
        refusal: ATHAN_REFUSAL.NATIVE_ERROR,
        error: nativeError,
      })
      .mockResolvedValue({ booked: false, refusal: ATHAN_REFUSAL.NO_EXACT_ALARM });

    await scheduleAllNotifications(SETTINGS, ATHKAR_OFF, days(1), ZONE, false, {
      fullAthanPlayback: true,
    });

    expect(refusedLines()).toEqual([
      {
        fields: {
          kind: BOOKING_KIND.PRAYER_TIMES,
          alert: BOOKED_ALERT.ATHAN_PLAYER,
          code: BOOKING_REFUSAL.NATIVE_ERROR,
          count: 1,
        },
        error: nativeError,
      },
      {
        fields: {
          kind: BOOKING_KIND.PRAYER_TIMES,
          alert: BOOKED_ALERT.ATHAN_PLAYER,
          code: BOOKING_REFUSAL.NO_EXACT_ALARM,
          count: 4,
        },
        error: undefined,
      },
    ]);
  });

  it("writes an Athkar refusal with the same line", async () => {
    jest.mocked(scheduleRecurringNotification).mockResolvedValue({
      success: false,
      message: "denied",
      refusal: BOOKING_REFUSAL.NO_PERMISSION,
    });

    await scheduleAllNotifications(SETTINGS, ATHKAR_ON, days(1), ZONE);

    expect(bookedLines()).toContainEqual(
      expect.objectContaining({ kind: BOOKING_KIND.ATHKAR, wanted: 2, booked: 0, refused: 2 })
    );
    expect(refusedLines()).toContainEqual({
      fields: {
        kind: BOOKING_KIND.ATHKAR,
        alert: BOOKED_ALERT.ATHKAR,
        code: BOOKING_REFUSAL.NO_PERMISSION,
        count: 2,
      },
      error: undefined,
    });
  });

  it("writes a skipped run when permission is missing", async () => {
    jest.mocked(checkPermissions).mockResolvedValueOnce({ status: "denied" as never });

    await scheduleAllNotifications(
      SETTINGS,
      ATHKAR_OFF,
      days(1),
      ZONE,
      false,
      {},
      {
        reason: BOOKING_REASON.LAUNCH,
      }
    );

    expect(written(BOOKING_LOG_EVENT.ALERTS_SKIPPED.name)).toEqual([
      {
        fields: {
          reason: BOOKING_REASON.LAUNCH,
          skip: SchedulingSkipReason.PERMISSION_NOT_GRANTED,
        },
        error: undefined,
      },
    ]);
    expect(bookedLines()).toEqual([]);
  });

  it("names a run where every booking failed by its refusal, not the library's text", async () => {
    // The run's error reaches the background task log, which no cleaner reads.
    jest.mocked(scheduleNotification).mockResolvedValue({
      success: false,
      message: "Failed to schedule notification: Error: sound /data/user/0/app/x.mp3",
      refusal: BOOKING_REFUSAL.SYSTEM_ERROR,
      error: new Error("sound /data/user/0/app/x.mp3"),
    });

    const result = await scheduleAllNotifications(SETTINGS, ATHKAR_OFF, days(1), ZONE);

    expect(result.success).toBe(false);
    expect(result.error?.message).toContain(BOOKING_REFUSAL.SYSTEM_ERROR);
    expect(result.error?.message).not.toContain("/data/");
  });
});
