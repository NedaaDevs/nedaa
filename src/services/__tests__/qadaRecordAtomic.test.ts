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
      return {
        execAsync: async (sql: string) => {
          db.exec(sql);
          if (db.isTransaction) return;
          // A write that waited on the app's transaction lands once it ends.
          const waiting = mockConnection.waiting;
          mockConnection.waiting = undefined;
          waiting?.();
        },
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
const widgetRecords = () => {
  const open = `id = 1 AND type = '${QADA_ENTRY_TYPE.ADDED}' AND status = '${QADA_ENTRY_STATUS.PENDING}'`;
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

const state = async () => {
  const fast = await QadaDB.getQadaFast();
  const batch = await sharedDb.run((db) =>
    db.getFirstAsync<{ count: number; status: string }>(
      `SELECT count, status FROM ${QADA_HISTORY_TABLE} WHERE id = 1;`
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
  await sharedDb.run((db) =>
    db.runAsync(
      `INSERT INTO ${QADA_HISTORY_TABLE} (id, count, type, status, created_at, updated_at) VALUES (1, ?, ?, ?, 'a', 'a');`,
      [count, QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.PENDING]
    )
  );
  await QadaDB.updateQadaFast(count, 0);
};

describe("recording a day while another process writes", () => {
  beforeAll(() => QadaDB.initialize());

  beforeEach(() => {
    mockConnection.between = undefined;
  });

  it("keeps a day the widget recorded during the app's record", async () => {
    await seed(3);
    // After the app's first statement, before its second.
    mockConnection.after = 1;
    mockConnection.between = widgetRecords;

    expect(await QadaDB.completeOneDayFromEntry(1)).not.toBeNull();

    expect(await state()).toEqual({
      fasts: [1, 2],
      batch: [1, QADA_ENTRY_STATUS.PENDING],
      ledger: 2,
    });
  });

  it("counts a batch's last day once when the widget records it too", async () => {
    await seed(1);
    mockConnection.after = 1;
    mockConnection.between = widgetRecords;

    await QadaDB.completeOneDayFromEntry(1);

    expect(await state()).toEqual({
      fasts: [0, 1],
      batch: [1, QADA_ENTRY_STATUS.COMPLETED],
      ledger: 1,
    });
  });

  it("logs nothing for a stale tap, and logs a failed write", async () => {
    mockLogError.mockClear();
    await seed(1);
    await QadaDB.completeOneDayFromEntry(1);

    expect(await QadaDB.completeOneDayFromEntry(1)).toBeNull();
    expect(mockLogError).not.toHaveBeenCalled();

    await seed(1);
    exec(`DELETE FROM ${QADA_FASTS_TABLE};`);

    expect(await QadaDB.completeOneDayFromEntry(1)).toBeNull();
    expect(mockLogError).toHaveBeenCalledTimes(1);
    exec(
      `INSERT INTO ${QADA_FASTS_TABLE} (id, total_missed, total_completed, created_at, updated_at) VALUES (1, 0, 0, 'a', 'a');`
    );
  });

  it("closes the batch on its last day and counts it once", async () => {
    await seed(1);

    expect(await QadaDB.completeOneDayFromEntry(1)).not.toBeNull();

    expect(await state()).toEqual({
      fasts: [0, 1],
      batch: [1, QADA_ENTRY_STATUS.COMPLETED],
      ledger: 1,
    });
  });
});
