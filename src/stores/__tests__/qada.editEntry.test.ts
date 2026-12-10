import { QadaDB } from "@/services/qada-db";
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

describe("Qada batch edit and its undo on SQLite", () => {
  beforeAll(() => QadaDB.initialize());
  beforeEach(async () => {
    jest.useFakeTimers({ now: NOW });
    await QadaDB.resetAll();
    await state().loadData();
  });
  afterEach(() => jest.useRealTimers());

  const mistyped = async () => {
    await state().addMissed(300, undefined, 1447);
    jest.setSystemTime(NOW + 1000);
    return state().pendingEntries[0];
  };
  const later = (ms: number) => jest.setSystemTime(NOW + ms);

  it("changes a batch's days and Ramadan, and the days owed with them", async () => {
    const batch = await mistyped();

    const edited = await state().updateEntry(batch, { count: 30, notes: null, ramadanYear: 1446 });

    expect(edited).not.toBeNull();
    expect(state().pendingEntries).toEqual([
      { ...batch, count: 30, ramadan_year: 1446, updated_at: new Date(NOW + 1000).toISOString() },
    ]);
    expect(state().totalMissed).toBe(30);
  });

  it("raises the days owed when the days left go up", async () => {
    await state().addMissed(20);
    const [batch] = state().pendingEntries;
    later(1000);

    await state().updateEntry(batch, { count: 25, notes: null, ramadanYear: null });

    expect(state().pendingEntries[0].count).toBe(25);
    expect(state().totalMissed).toBe(25);
  });

  it("names a batch in the reader's own words in place of a Ramadan", async () => {
    const batch = await mistyped();

    await state().updateEntry(batch, { count: 300, notes: "Travel", ramadanYear: null });

    expect(state().pendingEntries[0]).toMatchObject({ notes: "Travel", ramadan_year: null });
  });

  it("puts the batch and the days owed back as they were on undo", async () => {
    const batch = await mistyped();
    const history = state().history;
    const edited = await state().updateEntry(batch, { count: 30, notes: null, ramadanYear: 1446 });

    await expect(state().restoreEditedEntry(edited!)).resolves.toBe(true);

    expect(state().history).toEqual(history);
    expect(state().totalMissed).toBe(300);
  });

  it("keeps the days already made up when the days left change", async () => {
    await state().addMissed(10);
    await state().completeEntry(state().pendingEntries[0].id);
    const [batch] = state().pendingEntries;

    await state().updateEntry(batch, { count: 4, notes: null, ramadanYear: null });

    expect(state().totalMissed).toBe(4);
    expect(state().totalCompleted).toBe(1);
  });

  it("undoes no edit once the batch has changed since", async () => {
    const batch = await mistyped();
    const edited = await state().updateEntry(batch, { count: 30, notes: null, ramadanYear: 1446 });
    // Recorded in the same millisecond, so only the row's contents tell it apart.
    await state().completeEntry(batch.id);

    await expect(state().restoreEditedEntry(edited!)).resolves.toBe(false);

    expect(state().pendingEntries[0]).toMatchObject({ count: 29, ramadan_year: 1446 });
    expect(state().totalMissed).toBe(29);
  });

  // The undo toast sits above the edit sheet, so a day can come back while it is open.
  it("refuses an edit once a recorded day is undone under the open sheet", async () => {
    await state().addMissed(20, undefined, 1447);
    later(1000);
    const completionId = await state().completeEntry(state().pendingEntries[0].id);
    const opened = state().pendingEntries[0];
    expect(opened.count).toBe(19);
    later(2000);
    await expect(state().restoreDay(completionId!, opened.id)).resolves.toBe(true);
    const history = state().history;
    const totals = { missed: state().totalMissed, completed: state().totalCompleted };
    later(3000);

    await expect(
      state().updateEntry(opened, { count: 19, notes: null, ramadanYear: 1446 })
    ).resolves.toBeNull();

    expect(state().history).toEqual(history);
    expect(state().pendingEntries[0]).toMatchObject({ count: 20, ramadan_year: 1447 });
    expect({ missed: state().totalMissed, completed: state().totalCompleted }).toEqual(totals);
  });

  it("refuses an edit once an earlier edit is undone under the open sheet", async () => {
    const batch = await mistyped();
    const first = await state().updateEntry(batch, { count: 30, notes: null, ramadanYear: 1446 });
    const opened = state().pendingEntries[0];
    later(2000);
    await expect(state().restoreEditedEntry(first!)).resolves.toBe(true);

    await expect(
      state().updateEntry(opened, { count: 30, notes: null, ramadanYear: 1440 })
    ).resolves.toBeNull();

    expect(state().pendingEntries[0]).toMatchObject({ count: 300, ramadan_year: 1447 });
    expect(state().totalMissed).toBe(300);
  });

  it("refuses a batch with no days left", async () => {
    const batch = await mistyped();

    await expect(
      state().updateEntry(batch, { count: 0, notes: null, ramadanYear: 1447 })
    ).resolves.toBeNull();

    expect(state().pendingEntries[0].count).toBe(300);
    expect(state().totalMissed).toBe(300);
  });

  it("edits no batch that was deleted", async () => {
    const batch = await mistyped();
    await state().deleteEntryWithUndo(batch.id);

    await expect(
      state().updateEntry(batch, { count: 5, notes: null, ramadanYear: 1447 })
    ).resolves.toBeNull();

    expect(state().pendingEntries).toEqual([]);
    expect(state().totalMissed).toBe(0);
  });

  it("edits no batch that is already made up", async () => {
    await state().addMissed(2);
    const [batch] = state().pendingEntries;
    await state().completeSpecificEntry(batch.id);

    await expect(
      state().updateEntry(batch, { count: 5, notes: null, ramadanYear: null })
    ).resolves.toBeNull();

    expect(state().totalMissed).toBe(0);
  });
});
