import { QADA_ENTRY_STATUS, QADA_ENTRY_TYPE } from "@/constants/Qada";
import type { DeletedQadaEntry } from "@/services/qada-db";

const mockDeleted: DeletedQadaEntry = {
  entry: {
    id: 1,
    count: 3,
    type: QADA_ENTRY_TYPE.ADDED,
    status: QADA_ENTRY_STATUS.PENDING,
    notes: null,
    created_at: "",
    updated_at: "",
  },
  deletedAt: "",
  removed: 3,
};
const mockSync = jest.fn(async () => {});
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: () => mockSync() }));
const mockReloadQada = jest.fn();
jest.mock("expo-widget", () => ({ reloadQadaWidgets: () => mockReloadQada() }));

jest.mock("@/services/qada-db", () => ({
  QadaDB: {
    initialize: jest.fn(async () => {}),
    getQadaFast: jest.fn(async () => ({
      id: 1,
      total_missed: 3,
      total_completed: 1,
      created_at: "",
      updated_at: "",
    })),
    getHistory: jest.fn(async () => []),
    getPendingEntries: jest.fn(async () => []),
    getSettings: jest.fn(async () => null),
    addMissedFasts: jest.fn(async () => true),
    resetAll: jest.fn(async () => true),
    completeAllDaysFromEntry: jest.fn(async () => 1),
    deleteEntryWithUndo: jest.fn(async () => mockDeleted),
    restoreDeletedEntry: jest.fn(async () => true),
    completeOneDayFromEntry: jest.fn(async (): Promise<number | null> => 41),
    restoreCompletion: jest.fn(async (id: number) => id > 0),
    updateSettings: jest.fn(async () => true),
    getRemainingCount: jest.fn(async () => 3),
  },
}));
jest.mock("@/utils/qadaNotificationScheduler", () => ({
  scheduleQadaNotifications: jest.fn(async () => {}),
  cancelAllQadaNotifications: jest.fn(async () => {}),
}));
jest.mock("@/localization/i18n", () => ({ __esModule: true, default: { t: (k: string) => k } }));
jest.mock("@/stores/notification", () => ({
  useNotificationStore: { getState: () => ({ settings: { enabled: false } }) },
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
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

// eslint-disable-next-line import/first -- imports must follow jest.mock hoisting
import { QadaDB } from "@/services/qada-db";
// eslint-disable-next-line import/first -- imports must follow jest.mock hoisting
import { useQadaStore } from "@/stores/qada";

const fastRow = (missed: number, completed: number) => ({
  id: 1,
  total_missed: missed,
  total_completed: completed,
  created_at: "",
  updated_at: "",
});

beforeEach(() => {
  jest.clearAllMocks();
  useQadaStore.setState({ totalMissed: 3, totalCompleted: 1, loaded: true, writes: 0 });
});

describe("qada store → a write made outside the app", () => {
  test("totals that match the database read nothing more", async () => {
    await expect(useQadaStore.getState().reloadIfChanged()).resolves.toBe(false);

    expect(QadaDB.getHistory).not.toHaveBeenCalled();
    expect(useQadaStore.getState().writes).toBe(0);
  });

  test("a day the widget recorded reloads the store once", async () => {
    jest.mocked(QadaDB.getQadaFast).mockResolvedValue(fastRow(2, 2));

    await expect(useQadaStore.getState().reloadIfChanged()).resolves.toBe(true);

    const state = useQadaStore.getState();
    expect([state.totalMissed, state.totalCompleted]).toEqual([2, 2]);
    expect(QadaDB.getPendingEntries).toHaveBeenCalledTimes(1);
    // A second look finds nothing new, so the day is not counted twice.
    await expect(state.reloadIfChanged()).resolves.toBe(false);
    expect(useQadaStore.getState().writes).toBe(1);
  });

  test("a widget record and its Undo reload though the totals match", async () => {
    jest.mocked(QadaDB.getQadaFast).mockResolvedValue(fastRow(3, 1));
    await expect(useQadaStore.getState().reloadAfterWidgetWrite()).resolves.toBe(true);

    expect(QadaDB.getPendingEntries).toHaveBeenCalledTimes(1);
    // The app's own Undo offer is withdrawn.
    expect(useQadaStore.getState().writes).toBe(1);
  });

  test("a store that has not read the database leaves it to the screen", async () => {
    useQadaStore.setState({ loaded: false });
    jest.mocked(QadaDB.getQadaFast).mockResolvedValue(fastRow(2, 2));

    await expect(useQadaStore.getState().reloadIfChanged()).resolves.toBe(false);
    await expect(useQadaStore.getState().reloadAfterWidgetWrite()).resolves.toBe(false);
    expect(QadaDB.getQadaFast).not.toHaveBeenCalled();
    expect(QadaDB.getPendingEntries).not.toHaveBeenCalled();
  });
});
