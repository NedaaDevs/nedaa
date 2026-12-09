import { QADA_REMINDER_TYPE } from "@/constants/Qada";
import { QadaDB } from "@/services/qada-db";
import { useQadaStore } from "@/stores/qada";

jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    getSettings: jest.fn(async () => null),
    updateSettings: jest.fn(() => Promise.resolve(true)),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn(), d: jest.fn() }) },
}));
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
jest.mock("@/utils/qadaNotificationScheduler", () => ({
  scheduleQadaNotifications: jest.fn(async () => {}),
  cancelAllQadaNotifications: jest.fn(async () => {}),
}));
jest.mock("@/localization/i18n", () => ({ __esModule: true, default: { t: (k: string) => k } }));
jest.mock("@/stores/notification", () => ({
  useNotificationStore: { getState: () => ({ settings: { enabled: true } }) },
}));
jest.mock("@/stores/customSounds", () => ({ useCustomSoundsStore: { getState: () => ({}) } }));
jest.mock("@/stores/screenshotStore", () => ({
  useScreenshotStore: { getState: () => ({ active: false }) },
}));
jest.mock("@/screenshot-mode/useScreenshotSeed", () => ({ selectScreenshotSeed: () => null }));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));

beforeEach(() => {
  useQadaStore.setState({ reminderOffPending: true });
});

// A saved reminder type settles the owed turn-off; other saves leave it owed.
describe("the owed Qada turn-off", () => {
  it("is settled when the person saves a reminder", async () => {
    await useQadaStore.getState().updateSettings({ reminder_type: QADA_REMINDER_TYPE.CUSTOM });

    expect(useQadaStore.getState().reminderOffPending).toBe(false);
  });

  it("stays owed when the save fails", async () => {
    jest.mocked(QadaDB.updateSettings).mockResolvedValueOnce(false);

    await useQadaStore.getState().updateSettings({ reminder_type: QADA_REMINDER_TYPE.CUSTOM });

    expect(useQadaStore.getState().reminderOffPending).toBe(true);
  });

  it("is claimed before the write, so a turn-off already queued lands first", async () => {
    let pendingAtWrite: boolean | undefined;
    jest.mocked(QadaDB.updateSettings).mockImplementationOnce(async () => {
      pendingAtWrite = useQadaStore.getState().reminderOffPending;
      return true;
    });

    await useQadaStore.getState().updateSettings({ reminder_type: QADA_REMINDER_TYPE.CUSTOM });

    expect(pendingAtWrite).toBe(false);
  });

  it("stays owed when the save throws", async () => {
    jest.mocked(QadaDB.updateSettings).mockRejectedValueOnce(new Error("disk"));

    await useQadaStore.getState().updateSettings({ reminder_type: QADA_REMINDER_TYPE.CUSTOM });

    expect(useQadaStore.getState().reminderOffPending).toBe(true);
  });

  it("stays owed when the save leaves the reminder alone", async () => {
    await useQadaStore.getState().updateSettings({ privacy_mode: 1 });

    expect(useQadaStore.getState().reminderOffPending).toBe(true);
  });
});
