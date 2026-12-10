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
// What the Qada tables hold; a run reads it when its turn comes.
const mockStored = { settings: null as QadaSettings | null, remaining: 4 };
jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    getSettings: async () => mockStored.settings,
    getRemainingCount: async () => mockStored.remaining,
  },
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
const run = () => scheduleQadaNotifications((k) => k, NOTIFICATION_SETTINGS);

describe("qada reminder runs", () => {
  let events: string[];
  beforeEach(() => {
    Object.assign(mockStored, { settings: SETTINGS, remaining: 4 });
    events = [];
    getAll.mockImplementation(async () => {
      events.push("cancel");
      await wait(20);
      return [];
    });
    recurring.mockImplementation(async () => {
      await wait(20);
      events.push("book");
      return { success: true };
    });
  });

  it("never overlap, so two callers cannot both cancel before either books", async () => {
    await Promise.all([run(), run()]);

    expect(events).toEqual(["cancel", "book", "cancel", "book"]);
  });

  it("books from the count stored when its turn comes, not when it was asked for", async () => {
    const first = run();
    await wait(5);
    const second = run();
    mockStored.remaining = 0;
    await Promise.all([first, second]);

    expect(events).toEqual(["cancel", "book", "cancel"]);
  });

  it("logs a failed run and resolves, and the next run still books", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    recurring.mockRejectedValueOnce(new Error("notification center unavailable"));

    await expect(Promise.all([run(), run()])).resolves.toBeDefined();

    expect(events).toEqual(["cancel", "cancel", "book"]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("books nothing while no Qada settings are stored", async () => {
    mockStored.settings = null;

    await run();

    expect(events).toEqual([]);
  });
});
