import { LOG_EVENT } from "@/constants/LogEvents";
import { sharedDb } from "@/services/db";
import {
  QADA_FASTS_TABLE,
  QADA_HISTORY_TABLE,
  QADA_SETTINGS_TABLE,
  QadaDB,
} from "@/services/qada-db";

// Each connection the mock opened, as the app's code received it.
const mockOpened: { getAllAsync: (sql: string, params?: unknown[]) => Promise<unknown[]> }[] = [];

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
      const run = (sql: string, params: unknown[]) => {
        const result = db.prepare(sql).run(...params);
        return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
      };
      const connection = {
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
        // run() calls these past the gate: the rollback check after a failure,
        // the interrupt when background time runs out.
        isInTransactionSync: () => db.isTransaction,
        interruptSync: () => {},
        closeAsync: async () => db.close(),
      };
      mockOpened.push(connection);
      return connection;
    },
  };
});
const mockLogError = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: (...args: unknown[]) => mockLogError(...args),
    create: () => ({
      i: jest.fn(),
      w: jest.fn(),
      e: jest.fn(),
    }),
  },
}));

// The history table as 2.x and earlier 3.x builds created it, with one batch.
const OLD_HISTORY = `
  CREATE TABLE ${QADA_HISTORY_TABLE} (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    count INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('completed', 'added', 'removed')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'completed', 'deleted')),
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  INSERT INTO ${QADA_HISTORY_TABLE} (count, type, status, notes, created_at, updated_at)
  VALUES (5, 'added', 'pending', 'Travel', '2025-03-01T10:00:00.000Z', '2025-03-01T10:00:00.000Z');
`;

const named = async () =>
  (await QadaDB.getPendingEntries())
    .map(({ count, notes, ramadan_year }) => ({ count, notes, ramadan_year }))
    .sort((a, b) => a.count - b.count);

afterAll(() => sharedDb.close());

describe("the Ramadan a batch names, on a database from an older build", () => {
  beforeAll(async () => {
    await sharedDb.run((db) => db.execAsync(OLD_HISTORY));
    await QadaDB.initialize();
  });

  it("keeps the older batch and its note, naming no Ramadan", async () => {
    expect(await named()).toEqual([{ count: 5, notes: "Travel", ramadan_year: null }]);
  });

  it("stores the Ramadan a new batch names", async () => {
    expect(await QadaDB.addMissedFasts(30, undefined, 1446)).toBe(true);

    expect(await named()).toEqual([
      { count: 5, notes: "Travel", ramadan_year: null },
      { count: 30, notes: null, ramadan_year: 1446 },
    ]);
  });

  it("opens again without adding the column twice", async () => {
    const before = await named();

    await expect(QadaDB.initialize()).resolves.toBeUndefined();
    expect(await named()).toEqual(before);
  });

  it("adds the missing column when all three tables already exist", async () => {
    await sharedDb.run((db) =>
      db.execAsync(`ALTER TABLE ${QADA_HISTORY_TABLE} DROP COLUMN ramadan_year;`)
    );

    await QadaDB.initialize();

    expect(await named()).toEqual([
      { count: 5, notes: "Travel", ramadan_year: null },
      { count: 30, notes: null, ramadan_year: null },
    ]);
  });

  it("recreates missing singleton rows when all three tables already exist", async () => {
    await sharedDb.run((db) =>
      db.execAsync(`DELETE FROM ${QADA_FASTS_TABLE}; DELETE FROM ${QADA_SETTINGS_TABLE};`)
    );

    await QadaDB.initialize();

    expect(await QadaDB.getQadaFast()).toMatchObject({
      id: 1,
      total_missed: 0,
      total_completed: 0,
    });
    expect(await QadaDB.getSettings()).toMatchObject({ id: 1, privacy_mode: 0 });
  });
});

// The log file is what a shared report carries; the console reaches no one.
describe("a migration that fails", () => {
  it("is logged, and the open fails", async () => {
    const failure = new Error("disk I/O error");
    // The connection itself: run() hands operations a gated view of it.
    await sharedDb.close();
    await sharedDb.run((db) => db.execAsync(OLD_HISTORY));
    jest.spyOn(mockOpened[mockOpened.length - 1], "getAllAsync").mockRejectedValueOnce(failure);

    mockLogError.mockClear();
    await expect(QadaDB.initialize()).rejects.toBe(failure);
    expect(mockLogError.mock.calls).toEqual([[LOG_EVENT.QADA_DB_INITIALIZE_FAILED, {}, failure]]);
  });
});
