import * as Notifications from "expo-notifications";

import { QADA_REMINDER_TYPE } from "@/constants/Qada";
import type { QadaSettings } from "@/services/qada-db";
import type { NotificationSettings } from "@/types/notification";
import { scheduleRecurringNotification } from "@/utils/notifications";
import { scheduleQadaNotifications } from "@/utils/qadaNotificationScheduler";

jest.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
  getNotificationChannelsAsync: jest.fn(async () => []),
  setNotificationChannelAsync: jest.fn(async () => null),
  deleteNotificationChannelAsync: jest.fn(async () => {}),
  AndroidImportance: { HIGH: 4 },
}));
jest.mock("@/utils/notifications", () => ({
  scheduleNotification: jest.fn(async () => ({ success: true })),
  scheduleRecurringNotification: jest.fn(),
}));
jest.mock("@/utils/customSoundManager", () => ({ createChannelWithCustomSound: jest.fn() }));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: { getState: () => ({ locationDetails: { timezone: "Asia/Riyadh" } }) },
}));
jest.mock("@/stores/app", () => ({
  useAppStore: { getState: () => ({ hijriDaysOffset: 0 }) },
}));

const getAll = Notifications.getAllScheduledNotificationsAsync as jest.Mock;
const recurring = scheduleRecurringNotification as jest.Mock;

const NOTIFICATION_SETTINGS = {
  defaults: { qada: { enabled: true, sound: "tasbih", vibration: true } },
} as unknown as NotificationSettings;

// A past start date books the daily reminder: each run cancels, then books.
const SETTINGS = {
  reminder_type: QADA_REMINDER_TYPE.CUSTOM,
  reminder_days: 0,
  custom_date: "2026-01-01",
  privacy_mode: 0,
} as unknown as QadaSettings;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("qada reminder runs", () => {
  it("never overlap, so two callers cannot both cancel before either books", async () => {
    const events: string[] = [];
    let booked = 0;
    getAll.mockImplementation(async () => {
      events.push("cancel");
      await wait(20);
      return [];
    });
    recurring.mockImplementation(async () => {
      await wait(20);
      booked += 1;
      events.push("book");
      return { success: true };
    });

    await Promise.all([
      scheduleQadaNotifications(SETTINGS, 4, (k) => k, NOTIFICATION_SETTINGS),
      scheduleQadaNotifications(SETTINGS, 3, (k) => k, NOTIFICATION_SETTINGS),
    ]);

    expect(booked).toBe(2);
    expect(events).toEqual(["cancel", "book", "cancel", "book"]);
  });
});
