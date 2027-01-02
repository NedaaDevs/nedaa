// expo-sqlite's calls on Node's own SQLite, so a suite's SQL executes; its
// jest.mock factory returns jest.requireActual("@/test-helpers/nodeSqlite").nodeSqliteModule.
type NodeStatement = {
  run: (...params: unknown[]) => unknown;
  get: (...params: unknown[]) => unknown;
  all: (...params: unknown[]) => unknown[];
};
type NodeDatabase = {
  exec: (sql: string) => void;
  prepare: (sql: string) => NodeStatement;
  close: () => void;
};

const openInMemory = () => {
  const { DatabaseSync } = jest.requireActual<{ DatabaseSync: new (path: string) => NodeDatabase }>(
    "node:sqlite"
  );
  const db = new DatabaseSync(":memory:");
  return {
    execAsync: async (sql: string) => db.exec(sql),
    runAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).run(...params),
    getFirstAsync: async (sql: string, params: unknown[] = []) =>
      db.prepare(sql).get(...params) ?? null,
    // Node's rows have no prototype; expo-sqlite's are plain objects.
    getAllAsync: async (sql: string, params: unknown[] = []) =>
      db
        .prepare(sql)
        .all(...params)
        .map((row) => ({ ...(row as object) })),
    withTransactionAsync: async (task: () => Promise<void>) => {
      db.exec("BEGIN");
      try {
        await task();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    closeAsync: async () => db.close(),
  };
};

export const nodeSqliteModule = { openDatabaseAsync: async () => openInMemory() };
