import { scheduleAthan } from "expo-alarm";

import { NOTIFICATION_STORE_KEY } from "@/constants/DB";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { QADA_REMINDER_TYPE } from "@/constants/Qada";
import { OTHER_TIMING } from "@/constants/Prayer";
import { SchedulingSkipReason } from "@/enums/notifications";
import { QURAN_REMINDER_ID } from "@/enums/quranReminders";
import { QadaDB } from "@/services/qada-db";
import { useNotificationStore } from "@/stores/notification";
import { useQadaStore } from "@/stores/qada";
import { useQuranRemindersStore } from "@/stores/quranReminders";
import { holdHydration } from "@/test-helpers/hydration";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { finishAlertsSwitchRemoval } from "@/utils/alertsSwitchRemoval";
import {
  checkPermissions,
  scheduleNotification,
  scheduleRecurringNotification,
} from "@/utils/notifications";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  PermissionStatus: { GRANTED: "granted" },
  getNotificationChannelsAsync: jest.fn(() => Promise.resolve([])),
  deleteNotificationChannelAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve([])),
  cancelScheduledNotificationAsync: jest.fn(),
}));
jest.mock("@/utils/notifications", () => ({
  checkPermissions: jest.fn(() => Promise.resolve({ status: "granted" })),
  cancelAllScheduledNotifications: jest.fn(),
  scheduleNotification: jest.fn(() => Promise.resolve({ success: true })),
  scheduleRecurringNotification: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("expo-alarm", () => ({
  ...jest.requireActual("expo-alarm"),
  scheduleAthan: jest.fn(() => Promise.resolve({ booked: true })),
  cancelAllAthans: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("expo-linking", () => ({ openSettings: jest.fn() }));
jest.mock("@/stores/customSounds", () => ({
  useCustomSoundsStore: { getState: () => ({ customSounds: [] }) },
}));
jest.mock("@/stores/app", () => ({
  __esModule: true,
  default: { getState: () => ({ locale: "en", hijriDaysOffset: 0 }) },
  useAppStore: { getState: () => ({ locale: "en", hijriDaysOffset: 0 }) },
}));
jest.mock("@/stores/athkar", () => ({ useAthkarStore: { getState: jest.fn() } }));
jest.mock("@/utils/customSoundManager", () => ({
  isCustomSoundKey: () => false,
  createChannelWithCustomSound: jest.fn(),
  buildUsedSoundsSet: () => new Set(),
}));
jest.mock("@/utils/notificationChannels", () => ({
  createNotificationChannels: jest.fn(),
  getNotificationChannelId: () => "test-channel",
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
    event: jest.fn(),
  },
}));
// The Qada row lives in SQLite; this holds the one row and records each write.
const mockQadaRow = { reminder_type: "custom", reminder_days: 7, custom_date: "", privacy_mode: 0 };
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    flush: jest.fn(),
    getSettings: jest.fn(() => Promise.resolve({ ...mockQadaRow })),
    getRemainingCount: jest.fn(() => Promise.resolve(3)),
    updateSettings: jest.fn((patch: Partial<typeof mockQadaRow>) => {
      Object.assign(mockQadaRow, patch);
      return Promise.resolve(true);
    }),
  },
}));
// The Qada store's persisted part, without its database loaders.
jest.mock("@/stores/qada", () => {
  const { create } = jest.requireActual("zustand");
  const { persist, createJSONStorage } = jest.requireActual("zustand/middleware");
  const Storage = jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule.default;
  const useQadaStore = create()(
    persist(() => ({ reminderType: "custom", reminderDays: 7 }), {
      name: "qada-storage",
      storage: createJSONStorage(() => Storage),
    })
  );
  return { __esModule: true, default: useQadaStore, useQadaStore };
});
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: {
    getState: () => ({ locationDetails: { timezone: "UTC" } }),
  },
}));
const mockDays: { rows: DayPrayerTimes[] } = { rows: [] };
jest.mock("@/stores/prayerTimes", () => ({
  __esModule: true,
  default: { getState: () => ({ twoWeeksTimings: mockDays.rows }) },
}));

const HOUR = 60 * 60 * 1000;
const at = (base: number, hours: number) => new Date(base + hours * HOUR).toISOString();

// Two days that start an hour from now, so every alert is still ahead.
const futureDays = (): DayPrayerTimes[] =>
  [1, 25].map((offset, index) => {
    const base = Date.now() + offset * HOUR;
    return {
      date: 20990101 + index,
      timezone: "UTC",
      timings: {
        fajr: at(base, 1),
        dhuhr: at(base, 8),
        asr: at(base, 11),
        maghrib: at(base, 14),
        isha: at(base, 15.5),
      },
      otherTimings: {
        sunrise: at(base, 2.5),
        sunset: at(base, 14),
        imsak: at(base, 0.8),
        midnight: at(base, 20),
        firstthird: at(base, 18),
        lastthird: at(base, 22),
      } as DayPrayerTimes["otherTimings"],
    };
  });

// Everything on, as stored on 2.x; only the switch differs.
const storedAlerts = (enabled: boolean) => ({
  state: {
    settings: {
      enabled,
      defaults: {
        prayer: { enabled: true, sound: "makkahAthan1", vibration: true },
        iqama: { enabled: true, sound: "iqama1", vibration: true, timing: 10 },
        preAthan: { enabled: true, sound: "tasbih", vibration: false, timing: 15 },
        qada: { enabled: true, sound: "tasbih", vibration: true },
      },
      overrides: {
        maghrib: { iqama: { timing: 5, enabled: true } },
        asr: { prayer: { enabled: true, sound: "madinahAthan" } },
      },
    },
    migrationVersion: 6,
    lastScheduledDate: null,
    morningNotification: { type: "morning", enabled: true, hour: 6, minute: 0 },
    eveningNotification: { type: "evening", enabled: true, hour: 17, minute: 0 },
    fullAthanPlayback: true,
    athanAudioStream: "media",
    fullIqamaPlayback: false,
    iqamaAudioStream: "media",
    otherTimingNotifications: {
      [OTHER_TIMING.ISHRAQ]: true,
      [OTHER_TIMING.DUHA]: true,
      [OTHER_TIMING.MIDNIGHT]: true,
      [OTHER_TIMING.FIRST_THIRD]: true,
      [OTHER_TIMING.LAST_THIRD]: true,
      [OTHER_TIMING.IMSAK]: true,
    },
    duhaTime: { hour: 9, minute: 30 },
  },
  version: 0,
});

const storedQuranReminders = {
  state: {
    reminders: [
      {
        id: QURAN_REMINDER_ID,
        target: { kind: "surah", surah: 18 },
        schedule: { freq: "weekly", weekday: 6, hour: 9, minute: 0 },
        enabled: true,
      },
    ],
  },
  version: 0,
};

/** Launches on the stored state: every store reads its disk copy. */
const launchWith = async (switchOn: boolean) => {
  memoryKv.set(NOTIFICATION_STORE_KEY, JSON.stringify(storedAlerts(switchOn)));
  memoryKv.set("quran-reminders-storage", JSON.stringify(storedQuranReminders));
  memoryKv.set(
    "qada-storage",
    JSON.stringify({ state: { reminderType: "custom", reminderDays: 7 }, version: 0 })
  );
  await useNotificationStore.persist.rehydrate();
  await useQuranRemindersStore.persist.rehydrate();
  await useQadaStore.persist.rehydrate();
};

const booked = () =>
  jest.mocked(scheduleNotification).mock.calls.length +
  jest.mocked(scheduleRecurringNotification).mock.calls.length +
  jest.mocked(scheduleAthan).mock.calls.length;

const scheduleNow = () => useNotificationStore.getState().scheduleAllNotifications();

beforeEach(() => {
  jest.clearAllMocks();
  resetMemoryKv();
  mockDays.rows = futureDays();
  Object.assign(mockQadaRow, {
    reminder_type: "custom",
    reminder_days: 7,
    // Yesterday: a daily reminder that is already running.
    custom_date: new Date(Date.now() - 24 * HOUR).toISOString(),
  });
  useNotificationStore.setState({ batchDepth: 0, pendingReschedule: false, isScheduling: false });
});

describe("removing the in-app alerts switch", () => {
  it("books every kind of alert for a person whose switch was on", async () => {
    await launchWith(true);
    await finishAlertsSwitchRemoval();
    jest.clearAllMocks();

    await scheduleNow();

    // Prayer alerts and athans, other times, athkar, Quran and Qada all book.
    expect(jest.mocked(scheduleNotification).mock.calls.length).toBeGreaterThan(10);
    const recurring = jest
      .mocked(scheduleRecurringNotification)
      .mock.calls.map(([, , content]) => content.data?.type);
    expect(recurring).toEqual(
      expect.arrayContaining(["ATHKAR", NOTIFICATION_TYPE.QURAN_REMINDER, "QADA_REMINDER"])
    );
    expect(QadaDB.updateSettings).not.toHaveBeenCalled();
  });

  it("leaves a person whose switch was on exactly as they were", async () => {
    await launchWith(true);
    const before = useNotificationStore.getState();
    const remindersBefore = useQuranRemindersStore.getState().reminders;

    await finishAlertsSwitchRemoval();

    const after = useNotificationStore.getState();
    expect(after.settings).toEqual(before.settings);
    expect(after.otherTimingNotifications).toEqual(before.otherTimingNotifications);
    expect(after.morningNotification).toEqual(before.morningNotification);
    expect(useQuranRemindersStore.getState().reminders).toEqual(remindersBefore);
    expect(mockQadaRow.reminder_type).toBe(QADA_REMINDER_TYPE.CUSTOM);
  });

  it("books no alert at all for a person whose switch was off", async () => {
    await launchWith(false);

    await finishAlertsSwitchRemoval();
    jest.clearAllMocks();
    const result = await scheduleNow();

    expect(result.success).toBe(true);
    expect(booked()).toBe(0);
  });

  it("turns each area off at its own switch and keeps times, sounds and playback", async () => {
    await launchWith(false);

    await finishAlertsSwitchRemoval();

    const state = useNotificationStore.getState();
    expect(state.settings.enabled).toBe(true);
    expect(state.settings.defaults.prayer).toEqual({
      enabled: false,
      sound: "makkahAthan1",
      vibration: true,
    });
    expect(state.settings.defaults.iqama.enabled).toBe(false);
    expect(state.settings.defaults.preAthan.enabled).toBe(false);
    expect(state.settings.defaults.qada.enabled).toBe(false);
    // An override's own "on" would outrank the default, so it goes; the rest stays.
    expect(state.settings.overrides).toEqual({
      maghrib: { iqama: { timing: 5 } },
      asr: { prayer: { sound: "madinahAthan" } },
    });
    expect(Object.values(state.otherTimingNotifications).every((on) => !on)).toBe(true);
    expect(state.duhaTime).toEqual({ hour: 9, minute: 30 });
    expect(state.morningNotification).toMatchObject({ enabled: false, hour: 6 });
    expect(state.eveningNotification).toMatchObject({ enabled: false, hour: 17 });
    expect(state.fullAthanPlayback).toBe(true);
    expect(useQuranRemindersStore.getState().reminders[0]).toMatchObject({
      enabled: false,
      schedule: { hour: 9, minute: 0 },
    });
    expect(mockQadaRow).toMatchObject({ reminder_type: QADA_REMINDER_TYPE.NONE, reminder_days: 7 });
    expect(useQadaStore.getState().reminderType).toBe(QADA_REMINDER_TYPE.NONE);
  });

  it("books nothing while the removal is still to run", async () => {
    await launchWith(false);

    const result = await scheduleNow();

    expect(result.skipReason).toBe(SchedulingSkipReason.ALERTS_SWITCH_PENDING);
    expect(booked()).toBe(0);
  });

  // The launch books right after, so the removal books nothing itself.
  it("books nothing itself, and a second launch changes nothing", async () => {
    await launchWith(false);

    await finishAlertsSwitchRemoval();
    await finishAlertsSwitchRemoval();

    expect(checkPermissions).not.toHaveBeenCalled();
    expect(QadaDB.updateSettings).toHaveBeenCalledTimes(1);
  });

  // Turning a reminder on after the upgrade must survive the next launch.
  it("keeps a reminder turned on after it finished", async () => {
    await launchWith(false);
    await finishAlertsSwitchRemoval();
    await useNotificationStore.getState().updateOtherTimingNotification(OTHER_TIMING.DUHA, true);

    await useNotificationStore.persist.rehydrate();
    await finishAlertsSwitchRemoval();

    expect(useNotificationStore.getState().otherTimingNotifications.duha).toBe(true);
  });

  it("turns the other alerts off at their own switches while the Qada row fails", async () => {
    await launchWith(false);
    jest.mocked(QadaDB.updateSettings).mockResolvedValueOnce(false);

    await finishAlertsSwitchRemoval();

    expect(useNotificationStore.getState().settings.enabled).toBe(true);
    expect(useQuranRemindersStore.getState().reminders[0].enabled).toBe(false);
    expect(useQadaStore.getState().reminderOffPending).toBe(true);
    expect(mockQadaRow.reminder_type).toBe(QADA_REMINDER_TYPE.CUSTOM);
  });

  it("writes the owed Qada row on the next launch", async () => {
    await launchWith(false);
    jest.mocked(QadaDB.updateSettings).mockResolvedValueOnce(false);
    await finishAlertsSwitchRemoval();

    await useQadaStore.persist.rehydrate();
    await finishAlertsSwitchRemoval();

    expect(mockQadaRow.reminder_type).toBe(QADA_REMINDER_TYPE.NONE);
    expect(useQadaStore.getState().reminderOffPending).toBe(false);
  });

  // A failed read is null, like a missing row; neither means "no reminder".
  it("leaves the Qada row owed when it cannot be read", async () => {
    await launchWith(false);
    jest.mocked(QadaDB.getSettings).mockResolvedValueOnce(null);

    await finishAlertsSwitchRemoval();

    expect(QadaDB.updateSettings).not.toHaveBeenCalled();
    expect(useQadaStore.getState().reminderOffPending).toBe(true);
  });

  it("keeps an alert turned on while the Qada row is still owed", async () => {
    await launchWith(false);
    jest.mocked(QadaDB.updateSettings).mockResolvedValueOnce(false);
    await finishAlertsSwitchRemoval();
    await useNotificationStore.getState().updateOtherTimingNotification(OTHER_TIMING.DUHA, true);

    await useNotificationStore.persist.rehydrate();
    await useQadaStore.persist.rehydrate();
    await finishAlertsSwitchRemoval();

    expect(useNotificationStore.getState().otherTimingNotifications.duha).toBe(true);
    expect(mockQadaRow.reminder_type).toBe(QADA_REMINDER_TYPE.NONE);
  });

  it("lets a Qada reminder saved while it reads the row win", async () => {
    await launchWith(false);
    let finishRead: (row: typeof mockQadaRow) => void = () => {};
    jest
      .mocked(QadaDB.getSettings)
      .mockReturnValueOnce(new Promise((resolve) => (finishRead = resolve)) as never);
    const removal = finishAlertsSwitchRemoval();
    while (jest.mocked(QadaDB.getSettings).mock.calls.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    // The person's save, as the Qada store makes it: claimed, then written.
    useQadaStore.setState({ reminderOffPending: false });
    await QadaDB.updateSettings({ reminder_type: QADA_REMINDER_TYPE.CUSTOM });
    useQadaStore.setState({ reminderType: QADA_REMINDER_TYPE.CUSTOM });
    finishRead({ ...mockQadaRow });
    await removal;

    expect(mockQadaRow.reminder_type).toBe(QADA_REMINDER_TYPE.CUSTOM);
    expect(useQadaStore.getState().reminderType).toBe(QADA_REMINDER_TYPE.CUSTOM);
  });

  it("resolves when a step throws, leaving the rest for the next launch", async () => {
    await launchWith(false);
    jest.mocked(QadaDB.getSettings).mockRejectedValueOnce(new Error("disk"));

    await expect(finishAlertsSwitchRemoval()).resolves.toBeUndefined();
    expect(useQadaStore.getState().reminderOffPending).toBe(true);
  });

  it("waits for every store to load before it writes", async () => {
    await launchWith(false);
    const quran = holdHydration(useQuranRemindersStore);

    // Released in finally: a held store would stall every later test.
    try {
      const finished = finishAlertsSwitchRemoval();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(useNotificationStore.getState().settings.enabled).toBe(false);
      expect(QadaDB.updateSettings).not.toHaveBeenCalled();

      quran.land();
      await finished;
    } finally {
      quran.restore();
    }

    expect(useNotificationStore.getState().settings.enabled).toBe(true);
    expect(useQuranRemindersStore.getState().reminders[0].enabled).toBe(false);
  });
});
