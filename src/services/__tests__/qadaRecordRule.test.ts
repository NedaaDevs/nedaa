import { sharedDb } from "@/services/db";
import { QADA_FASTS_TABLE, QADA_HISTORY_TABLE, QadaDB } from "@/services/qada-db";
import { oldestOpenBatch } from "@/utils/qadaDays";
import table from "@/services/__tests__/fixtures/qada-record-cases.json";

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
      return {
        execAsync: async (sql: string) => db.exec(sql),
        runAsync: async (sql: string, params: unknown[] = []) => {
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

/** The table's step and result words; Swift and Kotlin read the same. */
const STEP = {
  RECORD: "record",
  RECORD_ELSEWHERE: "recordElsewhere",
  UNDO: "undo",
  UNDO_ELSEWHERE: "undoElsewhere",
  DELETE_BATCH: "deleteBatch",
} as const;
const RESULT = {
  RECORDED: "recorded",
  NONE: "none",
  UNDONE: "undone",
  STALE: "stale",
  DELETED: "deleted",
} as const;

type Row = [number, number, string, string];
type Step = { do: string; id?: number; result: string; fasts: number[] | null; rows: Row[] };
type Case = {
  name: string;
  fasts: number[] | null;
  rows: [number, number, string, string, string][];
  steps: Step[];
};
type Recorded = { completionId: number; batchId: number };

// Each case writes its own totals row: a case before it may have deleted it.
const seedCase = async (testCase: Case) => {
  await QadaDB.resetAll();
  await sharedDb.run(async (db) => {
    await db.runAsync(`DELETE FROM sqlite_sequence WHERE name = ?;`, [QADA_HISTORY_TABLE]);
    await db.runAsync(`DELETE FROM ${QADA_FASTS_TABLE};`);
    for (const [id, count, type, status, at] of testCase.rows) {
      await db.runAsync(
        `INSERT INTO ${QADA_HISTORY_TABLE} (id, count, type, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);`,
        [id, count, type, status, at, at]
      );
    }
    if (testCase.fasts !== null) {
      await db.runAsync(
        `INSERT INTO ${QADA_FASTS_TABLE} (id, total_missed, total_completed, created_at, updated_at) VALUES (1, ?, ?, 'a', 'a');`,
        [testCase.fasts[0], testCase.fasts[1]]
      );
    }
  });
};

const state = async () => {
  const fast = await QadaDB.getQadaFast();
  const rows = await sharedDb.run((db) =>
    db.getAllAsync<{ id: number; count: number; type: string; status: string }>(
      `SELECT id, count, type, status FROM ${QADA_HISTORY_TABLE} ORDER BY id;`
    )
  );
  return {
    fasts: fast ? [fast.total_missed, fast.total_completed] : null,
    rows: rows.map(({ id, count, type, status }): Row => [id, count, type, status]),
  };
};

/** The app's record: the oldest open batch, then one day off it. */
const record = async (): Promise<Recorded | null> => {
  const batch = oldestOpenBatch(await QadaDB.getPendingEntries());
  if (!batch) return null;
  const completionId = await QadaDB.completeOneDayFromEntry(batch.id);
  return completionId === null ? null : { completionId, batchId: batch.id };
};

/** The undo: only while the day is the newest, back to its own batch. */
const undo = async ({ completionId, batchId }: Recorded): Promise<boolean> => {
  if ((await QadaDB.getNewestCompletionId()) !== completionId) return false;
  return QadaDB.restoreCompletion(completionId, batchId);
};

const run = async (step: Step, held: { last: Recorded | null }): Promise<string> => {
  switch (step.do) {
    case STEP.RECORD: {
      const recorded = await record();
      if (recorded) held.last = recorded;
      return recorded ? RESULT.RECORDED : RESULT.NONE;
    }
    case STEP.RECORD_ELSEWHERE:
      return (await record()) ? RESULT.RECORDED : RESULT.NONE;
    case STEP.UNDO:
      if (!held.last) throw new Error("undo before a record");
      return (await undo(held.last)) ? RESULT.UNDONE : RESULT.STALE;
    case STEP.UNDO_ELSEWHERE:
      if (!held.last) throw new Error("undo before a record");
      return (await QadaDB.restoreCompletion(held.last.completionId, held.last.batchId))
        ? RESULT.UNDONE
        : RESULT.STALE;
    case STEP.DELETE_BATCH:
      if (step.id === undefined) throw new Error("deleteBatch needs an id");
      return (await QadaDB.deleteEntryWithUndo(step.id)) ? RESULT.DELETED : RESULT.NONE;
    default:
      throw new Error(`unknown step ${step.do}`);
  }
};

describe("recording a Qada day, as the widgets must", () => {
  beforeAll(() => QadaDB.initialize());

  it("covers every step the table names", () => {
    const named = new Set((table.cases as Case[]).flatMap(({ steps }) => steps.map((s) => s.do)));
    expect([...named].sort()).toEqual(Object.values(STEP).sort());
  });

  it.each((table.cases as Case[]).map((c) => [c.name, c] as const))("%s", async (_, testCase) => {
    await seedCase(testCase);
    const held: { last: Recorded | null } = { last: null };
    for (const step of testCase.steps) {
      const result = await run(step, held);
      expect({ do: step.do, result, ...(await state()) }).toEqual({
        do: step.do,
        result: step.result,
        fasts: step.fasts,
        rows: step.rows,
      });
    }
  });
});
