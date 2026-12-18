import { LOG_EVENT } from "@/constants/LogEvents";
import { QADA_REMINDER_TYPE } from "@/constants/Qada";
import { sharedDb } from "@/services/db";
import { QadaDB } from "@/services/qada-db";
import { useQadaStore } from "@/stores/qada";
import { scheduleQadaNotifications } from "@/utils/qadaNotificationScheduler";

jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: jest.fn(async () => {}) }));
jest.mock("@/utils/qadaNotificationScheduler", () => ({
  // Each test decides how long a sync takes and whether it fails.
  scheduleQadaNotifications: jest.fn(),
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
const mockEvent = jest.fn();
const mockLog = { i: jest.fn(), w: jest.fn(), e: jest.fn() };
jest.mock("@/utils/appLogger", () => ({
  // The store makes its logger at import, before this file's constants exist.
  AppLogger: {
    event: (...args: unknown[]) => mockEvent(...args),
    create: () => ({
      i: (...args: unknown[]) => mockLog.i(...args),
      w: (...args: unknown[]) => mockLog.w(...args),
      e: (...args: unknown[]) => mockLog.e(...args),
    }),
  },
}));

const schedule = scheduleQadaNotifications as jest.MockedFunction<typeof scheduleQadaNotifications>;
const state = () => useQadaStore.getState();

/** A sync that finishes only when the test says so. */
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

/** Lets every queued promise callback run. */
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("Qada writes and the reminder sync", () => {
  beforeAll(() => QadaDB.initialize());
  afterAll(() => sharedDb.close());
  beforeEach(async () => {
    schedule.mockImplementation(async () => {});
    await QadaDB.resetAll();
    await state().loadData();
    await settle();
    schedule.mockClear();
    mockEvent.mockClear();
  });

  it("returns a recorded day while the reminder sync has not finished", async () => {
    await state().addMissed(3);
    const stuck = deferred();
    schedule.mockImplementation(() => stuck.promise);
    const [batch] = state().pendingEntries;

    const completionId = await state().completeEntry(batch.id);

    expect(completionId).not.toBeNull();
    expect(state().getRemaining()).toBe(2);
    expect(schedule).toHaveBeenCalled();
    stuck.resolve();
    await settle();
  });

  it("keeps a write that succeeded when the reminder sync fails, and logs the failure", async () => {
    await state().addMissed(2);
    schedule.mockImplementation(async () => {
      throw new Error("notification center unavailable");
    });
    const [batch] = state().pendingEntries;

    await expect(state().completeEntry(batch.id)).resolves.not.toBeNull();
    await settle();

    expect(mockEvent).toHaveBeenCalledWith(
      LOG_EVENT.QADA_STORE_REMINDER_SYNC_FAILED,
      {},
      expect.any(Error)
    );
    expect(state().getRemaining()).toBe(1);
  });

  it("runs one sync at a time and ends on the count after the last write", async () => {
    await state().addMissed(5);
    await settle();
    schedule.mockClear();
    const firstStarted = deferred();
    const releaseFirst = deferred();
    const followUpFinished = deferred();
    const countsAtStart: number[] = [];
    schedule
      .mockImplementationOnce(async () => {
        countsAtStart.push(await QadaDB.getRemainingCount());
        firstStarted.resolve();
        await releaseFirst.promise;
      })
      .mockImplementation(async () => {
        countsAtStart.push(await QadaDB.getRemainingCount());
        followUpFinished.resolve();
      });
    const [batch] = state().pendingEntries;

    await state().completeEntry(batch.id);
    await firstStarted.promise;
    try {
      await state().completeEntry(batch.id);
      await state().completeEntry(batch.id);
      expect(schedule).toHaveBeenCalledTimes(1);
    } finally {
      releaseFirst.resolve();
      await followUpFinished.promise;
    }

    expect(state().getRemaining()).toBe(2);
    expect(countsAtStart).toEqual([4, 2]);
  });

  it("makes a reminder change wait until its schedule is written", async () => {
    const pending = deferred();
    schedule.mockImplementation(() => pending.promise);
    let done = false;

    const write = state()
      .updateSettings({ reminder_type: QADA_REMINDER_TYPE.RAMADAN, reminder_days: 30 })
      .then(() => (done = true));
    await settle();
    expect(done).toBe(false);

    pending.resolve();
    await write;
    expect(done).toBe(true);
  });

  it.each([
    ["one day", (id: number) => state().completeEntry(id)],
    ["a whole batch", (id: number) => state().completeSpecificEntry(id)],
    ["every batch", () => state().completeAllEntries()],
  ])("syncs the reminder once when %s is recorded", async (_what, record) => {
    await state().addMissed(3);
    await settle();
    schedule.mockClear();
    const [batch] = state().pendingEntries;

    await record(batch.id);
    await settle();

    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it("ends with no reminder when all data is deleted while a sync is still running", async () => {
    await state().addMissed(3);
    await settle();
    const slow = deferred();
    schedule.mockImplementationOnce(() => slow.promise);
    const [batch] = state().pendingEntries;
    await state().completeEntry(batch.id);
    await settle();
    expect(schedule).toHaveBeenCalledTimes(2);
    schedule.mockClear();

    const countsAtStart: number[] = [];
    schedule.mockImplementation(async () => {
      countsAtStart.push(await QadaDB.getRemainingCount());
    });

    const reset = state().resetAll();
    slow.resolve();
    await reset;

    expect(countsAtStart).toEqual([0]);
  });
});
