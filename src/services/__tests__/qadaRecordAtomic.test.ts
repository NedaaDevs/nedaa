import { LOG_EVENT } from "@/constants/LogEvents";
import { SQLITE_BEGIN_IMMEDIATE as mockBeginImmediate } from "@/constants/DB";
import { sharedDb } from "@/services/db";
import { QADA_FASTS_TABLE, QADA_HISTORY_TABLE, QadaDB } from "@/services/qada-db";
import { QADA_ENTRY_STATUS, QADA_ENTRY_TYPE } from "@/constants/Qada";

/** The test's handle on the one connection, and a write to land after `after` statements. */
const mockConnection: {
  db?: {
    exec: (sql: string) => void;
    isTransaction: boolean;
    prepare: (sql: string) => { run: () => { changes: number | bigint } };
  };
  between?: () => void;
  waiting?: () => void;
  after: number;
  afterBegin?: () => void;
  step: () => void;
} = {
  after: 0,
  step: () => {
    if (!mockConnection.between) return;
    if (mockConnection.after > 0) {
      mockConnection.after -= 1;
      return;
    }
    const write = mockConnection.between;
    mockConnection.between = undefined;
    // Another process cannot write inside the app's transaction; it waits for the end.
    if (mockConnection.db?.isTransaction) mockConnection.waiting = write;
    else write();
  },
};

const mockExecAsync = jest.fn<Promise<void>, [string]>();

// The expo-sqlite calls under test run on Node's SQLite, so the SQL executes.
jest.mock("expo-sqlite", () => {
  type MockStatement = {
    run: (...params: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
    all: (...params: unknown[]) => unknown[];
    get: (...params: unknown[]) => unknown;
  };
  type MockDatabase = {
    exec: (sql: string) => void;
    isTransaction: boolean;
    prepare: (sql: string) => MockStatement;
    close: () => void;
  };
  const { DatabaseSync } = jest.requireActual<{
    DatabaseSync: new (path: string) => MockDatabase;
  }>("node:sqlite");

  return {
    openDatabaseAsync: async () => {
      const db = new DatabaseSync(":memory:");
      mockConnection.db = db;
      mockExecAsync.mockImplementation(async (sql) => {
        db.exec(sql);
        if (sql === mockBeginImmediate) mockConnection.afterBegin?.();
        if (db.isTransaction) return;
        // A write that waits on the app's transaction lands once it ends.
        const waiting = mockConnection.waiting;
        mockConnection.waiting = undefined;
        waiting?.();
      });
      return {
        execAsync: mockExecAsync,
        isInTransactionSync: () => db.isTransaction,
        runAsync: async (sql: string, params: unknown[] = []) => {
          mockConnection.step();
          const result = db.prepare(sql).run(...params);
          return {
            changes: Number(result.changes),
            lastInsertRowId: Number(result.lastInsertRowid),
          };
        },
        withTransactionAsync: async (task: () => Promise<void>) => {
          db.exec("BEGIN;");
          try {
            await task();
            db.exec("COMMIT;");
          } catch (error) {
            db.exec("ROLLBACK;");
            throw error;
          } finally {
            const waiting = mockConnection.waiting;
            mockConnection.waiting = undefined;
            waiting?.();
          }
        },
        getAllAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).all(...params),
        // The other process's write lands between two of the app's statements.
        getFirstAsync: async (sql: string, params: unknown[] = []) => {
          mockConnection.step();
          return db.prepare(sql).get(...params) ?? null;
        },
        closeAsync: async () => db.close(),
      };
    },
  };
});

/** The error log the record writes to; read at call time, after the hoisted mock. */
const mockLogError = jest.fn();

jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: (...args: unknown[]) => mockLogError(...args),
    create: () => ({
      i: jest.fn(),
      w: jest.fn(),
      e: (...args: unknown[]) => mockLogError(...args),
    }),
  },
}));

const exec = (sql: string) => mockConnection.db?.exec(sql);

/** Rows one statement on the test's connection changed. */
const changed = (sql: string) => Number(mockConnection.db?.prepare(sql).run().changes ?? 0);

/** The widget's record off batch 1, guarded as its rule is: it writes only on an open day. */
const widgetRecords = (batchId: number) => {
  const open = `id = ${batchId} AND type = '${QADA_ENTRY_TYPE.ADDED}' AND status = '${QADA_ENTRY_STATUS.PENDING}'`;
  const took =
    changed(`UPDATE ${QADA_HISTORY_TABLE} SET count = count - 1 WHERE ${open} AND count > 1;`) ||
    changed(
      `UPDATE ${QADA_HISTORY_TABLE} SET status = '${QADA_ENTRY_STATUS.COMPLETED}' WHERE ${open} AND count = 1;`
    );
  if (took === 0) return;
  exec(
    `UPDATE ${QADA_FASTS_TABLE} SET total_missed = total_missed - 1, total_completed = total_completed + 1 WHERE id = 1;`
  );
  exec(
    `INSERT INTO ${QADA_HISTORY_TABLE} (count, type, status, created_at, updated_at) VALUES (1, '${QADA_ENTRY_TYPE.COMPLETED}', '${QADA_ENTRY_STATUS.COMPLETED}', 'w', 'w');`
  );
};

const state = async (batchId: number) => {
  const fast = await QadaDB.getQadaFast();
  const batch = await sharedDb.run((db) =>
    db.getFirstAsync<{ count: number; status: string }>(
      `SELECT count, status FROM ${QADA_HISTORY_TABLE} WHERE id = ?;`,
      [batchId]
    )
  );
  const ledger = await sharedDb.run((db) =>
    db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${QADA_HISTORY_TABLE} WHERE type = ?;`,
      [QADA_ENTRY_TYPE.COMPLETED]
    )
  );
  return {
    fasts: [fast?.total_missed, fast?.total_completed],
    batch: [batch?.count, batch?.status],
    ledger: ledger?.n,
  };
};

/** One open batch of `count` days, owed in full. */
const seed = async (count: number) => {
  await QadaDB.resetAll();
  await QadaDB.addMissedFasts(count);
  const [batch] = await QadaDB.getPendingEntries();
  return batch.id;
};

beforeAll(() => QadaDB.initialize());
afterAll(() => sharedDb.close());

describe("recording a day while another process writes", () => {
  beforeEach(() => {
    mockConnection.between = undefined;
  });

  it("keeps a day the widget recorded during the app's record", async () => {
    const batchId = await seed(3);
    // After the app's first statement, before its second.
    mockConnection.after = 1;
    mockConnection.between = () => widgetRecords(batchId);

    expect(await QadaDB.completeOneDayFromEntry(batchId)).not.toBeNull();

    expect(await state(batchId)).toEqual({
      fasts: [1, 2],
      batch: [1, QADA_ENTRY_STATUS.PENDING],
      ledger: 2,
    });
  });

  it("counts a batch's last day once when the widget records it too", async () => {
    const batchId = await seed(1);
    mockConnection.after = 1;
    mockConnection.between = () => widgetRecords(batchId);

    await QadaDB.completeOneDayFromEntry(batchId);

    expect(await state(batchId)).toEqual({
      fasts: [0, 1],
      batch: [1, QADA_ENTRY_STATUS.COMPLETED],
      ledger: 1,
    });
  });

  it("logs nothing for a stale tap, and logs a failed write", async () => {
    mockLogError.mockClear();
    const batchId = await seed(1);
    await QadaDB.completeOneDayFromEntry(batchId);

    expect(await QadaDB.completeOneDayFromEntry(batchId)).toBeNull();
    expect(mockLogError).not.toHaveBeenCalled();

    const nextBatchId = await seed(1);
    exec(`DELETE FROM ${QADA_FASTS_TABLE};`);

    expect(await QadaDB.completeOneDayFromEntry(nextBatchId)).toBeNull();
    expect(mockLogError).toHaveBeenCalledTimes(1);
    exec(
      `INSERT INTO ${QADA_FASTS_TABLE} (id, total_missed, total_completed, created_at, updated_at) VALUES (1, 0, 0, 'a', 'a');`
    );
  });

  it("closes the batch on its last day and counts it once", async () => {
    const batchId = await seed(1);

    expect(await QadaDB.completeOneDayFromEntry(batchId)).not.toBeNull();

    expect(await state(batchId)).toEqual({
      fasts: [0, 1],
      batch: [1, QADA_ENTRY_STATUS.COMPLETED],
      ledger: 1,
    });
  });
});

describe("the Qada write lock", () => {
  const initialTime = Date.UTC(2026, 11, 3, 12);

  afterEach(() => {
    mockConnection.afterBegin = undefined;
    mockConnection.between = undefined;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const advanceClockAfterNextStamp = () => {
    const toISOString = Date.prototype.toISOString;
    jest.spyOn(Date.prototype, "toISOString").mockImplementationOnce(function (this: Date) {
      jest.setSystemTime(this.getTime() + 1000);
      return toISOString.call(this);
    });
  };

  it("queues both additions and stamps each batch after acquiring the lock", async () => {
    await QadaDB.resetAll();
    jest.useFakeTimers({ now: initialTime });
    mockConnection.afterBegin = () => jest.setSystemTime(Date.now() + 1000);

    await expect(
      Promise.all([QadaDB.addMissedFasts(2), QadaDB.addMissedFasts(3)])
    ).resolves.toEqual([true, true]);
    const newestTime = new Date(initialTime + 2000).toISOString();
    const oldestTime = new Date(initialTime + 1000).toISOString();
    expect(await QadaDB.getQadaFast()).toMatchObject({
      total_missed: 5,
      total_completed: 0,
      updated_at: newestTime,
    });
    expect(await QadaDB.getPendingEntries()).toMatchObject([
      { count: 3, created_at: newestTime, updated_at: newestTime },
      { count: 2, created_at: oldestTime, updated_at: oldestTime },
    ]);
  });

  it("refuses Undo when a queued record writes first", async () => {
    const batchId = await seed(3);
    jest.useFakeTimers({ now: initialTime });
    const first = await QadaDB.completeOneDayFromEntry(batchId);
    if (first === null) throw new Error("Missing first completion");
    jest.setSystemTime(initialTime + 1000);

    const [second, undone] = await Promise.all([
      QadaDB.completeOneDayFromEntry(batchId),
      QadaDB.restoreCompletion(first, batchId),
    ]);

    expect(undone).toBe(false);
    expect(await state(batchId)).toEqual({
      fasts: [1, 2],
      batch: [1, QADA_ENTRY_STATUS.PENDING],
      ledger: 2,
    });
    expect((await QadaDB.getCompletions()).map(({ id }) => id)).toEqual([second, first]);
  });

  it("stamps added days and their totals with the same time", async () => {
    await QadaDB.resetAll();
    jest.useFakeTimers({ now: initialTime });
    advanceClockAfterNextStamp();

    await expect(QadaDB.addMissedFasts(2)).resolves.toBe(true);

    const [batch] = await QadaDB.getPendingEntries();
    const stamp = new Date(initialTime).toISOString();
    expect(batch).toMatchObject({ created_at: stamp, updated_at: stamp });
    expect((await QadaDB.getQadaFast())?.updated_at).toBe(stamp);
  });

  it("stamps a restored batch and its totals with the same time", async () => {
    const batchId = await seed(2);
    const completionId = await QadaDB.completeOneDayFromEntry(batchId);
    if (completionId === null) throw new Error("Missing completion");
    jest.useFakeTimers({ now: initialTime });
    advanceClockAfterNextStamp();

    await expect(QadaDB.restoreCompletion(completionId, batchId)).resolves.toBe(true);

    const [batch] = await QadaDB.getPendingEntries();
    const stamp = new Date(initialTime).toISOString();
    expect(batch).toMatchObject({ id: batchId, count: 2, updated_at: stamp });
    expect((await QadaDB.getQadaFast())?.updated_at).toBe(stamp);
  });

  it.each([
    { action: "ABORT", rollbackCalls: 1 },
    { action: "ROLLBACK", rollbackCalls: 0 },
  ])(
    "preserves a failed writer's error and lets the next writer commit after $action",
    async ({ action, rollbackCalls }) => {
      const batchId = await seed(3);
      const failure = "Qada deletion rejected";
      mockExecAsync.mockClear();
      exec(`CREATE TEMP TRIGGER reject_deletion BEFORE UPDATE OF total_missed ON ${QADA_FASTS_TABLE}
        WHEN NEW.total_missed = 0
        BEGIN SELECT RAISE(${action}, '${failure}'); END;`);

      try {
        const [, inTransaction, added] = await Promise.all([
          expect(QadaDB.deleteEntryWithUndo(batchId)).rejects.toMatchObject({ message: failure }),
          sharedDb.run(async (db) => db.isInTransactionSync()),
          QadaDB.addMissedFasts(2),
        ]);

        expect(inTransaction).toBe(false);
        expect(mockExecAsync.mock.calls.filter(([sql]) => sql.startsWith("ROLLBACK"))).toHaveLength(
          rollbackCalls
        );
        expect(added).toBe(true);
        expect(await state(batchId)).toEqual({
          fasts: [5, 0],
          batch: [3, QADA_ENTRY_STATUS.PENDING],
          ledger: 0,
        });
      } finally {
        exec("DROP TRIGGER reject_deletion;");
      }
    }
  );

  it("keeps reset atomic when a widget record attempts to land between its writes", async () => {
    const batchId = await seed(3);
    mockConnection.after = 1;
    mockConnection.between = () => widgetRecords(batchId);

    await expect(QadaDB.resetAll()).resolves.toBe(true);

    expect(await state(batchId)).toEqual({
      fasts: [0, 0],
      batch: [undefined, undefined],
      ledger: 0,
    });
  });

  it("surfaces a failed BEGIN without issuing ROLLBACK", async () => {
    const failure = new Error("Write lock unavailable");
    mockExecAsync.mockClear().mockRejectedValueOnce(failure);

    mockLogError.mockImplementationOnce(() => {
      throw new Error("logger unavailable");
    });
    await expect(QadaDB.deleteEntryWithUndo(1)).rejects.toBe(failure);
    expect(mockLogError).toHaveBeenCalledWith(LOG_EVENT.QADA_DB_DELETE_FAILED, { id: 1 }, failure);

    expect(mockExecAsync.mock.calls).toEqual([[mockBeginImmediate]]);
    await expect(sharedDb.run(async (db) => db.isInTransactionSync())).resolves.toBe(false);
  });

  it.each([
    { rollback: "succeeds", rollbackFails: false },
    { rollback: "fails", rollbackFails: true },
  ])("preserves the COMMIT error when ROLLBACK $rollback", async ({ rollbackFails }) => {
    const batchId = await seed(3);
    const commitError = new Error("Commit failed");
    const rollbackError = new Error("Rollback failed");
    mockExecAsync.mockClear();
    mockLogError.mockClear();
    mockConnection.afterBegin = () => {
      mockExecAsync.mockRejectedValueOnce(commitError);
      if (rollbackFails) mockExecAsync.mockRejectedValueOnce(rollbackError);
    };

    await expect(QadaDB.deleteEntryWithUndo(batchId)).rejects.toBe(commitError);

    expect(mockExecAsync.mock.calls.slice(1)).toEqual(
      rollbackFails ? [["COMMIT;"], ["ROLLBACK;"], ["ROLLBACK"]] : [["COMMIT;"], ["ROLLBACK;"]]
    );
    if (rollbackFails) {
      expect(mockLogError).toHaveBeenCalledWith(
        LOG_EVENT.QADA_DB_ROLLBACK_FAILED,
        {},
        rollbackError
      );
    }
    await expect(sharedDb.run(async (db) => db.isInTransactionSync())).resolves.toBe(false);
    expect(await state(batchId)).toEqual({
      fasts: [3, 0],
      batch: [3, QADA_ENTRY_STATUS.PENDING],
      ledger: 0,
    });
  });
});
