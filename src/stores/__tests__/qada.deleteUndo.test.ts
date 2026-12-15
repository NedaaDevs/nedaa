import { sharedDb } from "@/services/db";
import { QADA_FASTS_TABLE, QadaDB } from "@/services/qada-db";
import { useQadaStore } from "@/stores/qada";

jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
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
// The expo-sqlite calls under test run on Node's SQLite, so the SQL executes.
jest.mock("expo-sqlite", () => {
  type MockStatement = {
    run: (...params: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
    all: (...params: unknown[]) => unknown[];
    get: (...params: unknown[]) => unknown;
  };
  type MockDatabase = {
    exec: (sql: string) => void;
    prepare: (sql: string) => MockStatement;
    close: () => void;
  };
  const { DatabaseSync } = jest.requireActual<{
    DatabaseSync: new (path: string) => MockDatabase;
  }>("node:sqlite");

  return {
    openDatabaseAsync: async () => {
      const db = new DatabaseSync(":memory:");
      const run = (sql: string, params: unknown[]) => {
        const result = db.prepare(sql).run(...params);
        return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
      };
      return {
        execAsync: async (sql: string) => db.exec(sql),
        runAsync: async (sql: string, params: unknown[] = []) => run(sql, params),
        withTransactionAsync: async (task: () => Promise<void>) => {
          db.exec("BEGIN;");
          try {
            await task();
            db.exec("COMMIT;");
          } catch (error) {
            db.exec("ROLLBACK;");
            throw error;
          }
        },
        getAllAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).all(...params),
        getFirstAsync: async (sql: string, params: unknown[] = []) =>
          db.prepare(sql).get(...params) ?? null,
        closeAsync: async () => db.close(),
      };
    },
  };
});
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const state = () => useQadaStore.getState();
const NOW = Date.UTC(2026, 11, 3, 12);

describe("Qada batch delete undo on SQLite", () => {
  beforeAll(() => QadaDB.initialize());
  beforeEach(async () => {
    jest.useFakeTimers({ now: NOW });
    await QadaDB.resetAll();
    await state().loadData();
  });
  afterEach(() => jest.useRealTimers());

  it("restores the same rows, ids, timestamps and order after deleting a batch", async () => {
    await state().addMissed(2, "Older batch");
    jest.setSystemTime(NOW + 1000);
    await state().addMissed(4, "Newer batch");
    const history = state().history;
    const pending = state().pendingEntries;
    const deleted = pending[1];

    const undo = await state().deleteEntryWithUndo(deleted.id);

    expect(undo).not.toBeNull();
    expect(state().pendingEntries.map(({ id }) => id)).toEqual([pending[0].id]);
    expect(state().totalMissed).toBe(4);
    expect(undo!.entry).toEqual(deleted);
    // No clock bounds the restore; the toast owns the window.
    jest.setSystemTime(NOW + 24 * 60 * 60 * 1000);
    await expect(state().restoreDeletedEntry(undo!)).resolves.toBe(true);
    expect(state().history).toEqual(history);
    expect(state().pendingEntries).toEqual(pending);
    expect(state().totalMissed).toBe(6);
    expect(await QadaDB.getHistory()).toEqual(history);
  });

  it("adds a batch that names its Ramadan, and an undone delete keeps it", async () => {
    await state().addMissed(30, undefined, 1446);
    const [batch] = state().pendingEntries;
    expect(batch).toMatchObject({ count: 30, notes: null, ramadan_year: 1446 });

    const undo = await state().deleteEntryWithUndo(batch.id);
    await state().restoreDeletedEntry(undo!);

    expect(state().pendingEntries).toEqual([batch]);
  });

  it("clamps deletion and restores only the total actually removed", async () => {
    await state().addMissed(5);
    await sharedDb.run((db) =>
      db.runAsync(`UPDATE ${QADA_FASTS_TABLE} SET total_missed = ? WHERE id = 1;`, [2])
    );
    await state().loadData();
    const [batch] = state().pendingEntries;
    const undo = await state().deleteEntryWithUndo(batch.id);
    expect(state().totalMissed).toBe(0);
    expect(undo!.removed).toBe(2);
    await expect(state().restoreDeletedEntry(undo!)).resolves.toBe(true);
    expect(state().totalMissed).toBe(2);
    expect(state().pendingEntries).toEqual([batch]);
  });

  it("restores a deleted batch only once without overwriting later additions", async () => {
    await state().addMissed(3);
    const [batch] = state().pendingEntries;
    const undo = await state().deleteEntryWithUndo(batch.id);
    expect(undo).not.toBeNull();
    await state().addMissed(5);

    await expect(state().restoreDeletedEntry(undo!)).resolves.toBe(true);
    await expect(state().restoreDeletedEntry(undo!)).resolves.toBe(false);

    expect(state().totalMissed).toBe(8);
    expect(state().pendingEntries).toHaveLength(2);
    expect(state().pendingEntries.find(({ id }) => id === batch.id)).toEqual(batch);
  });
});
