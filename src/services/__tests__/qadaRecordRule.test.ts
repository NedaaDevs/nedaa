import { sharedDb } from "@/services/db";
import { QADA_ENTRY_STATUS, QADA_ENTRY_TYPE, QADA_WIDGET_OP } from "@/constants/Qada";
import {
  QADA_FASTS_TABLE,
  QADA_HISTORY_TABLE,
  QADA_WIDGET_OPS_TABLE,
  QadaDB,
} from "@/services/qada-db";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
      return {
        execAsync: async (sql: string) => db.exec(sql),
        isInTransactionSync: () => db.isTransaction,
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
  EDIT_BATCH: "editBatch",
  ADD_DAYS: "addDays",
  LOSE_BATCH: "loseBatch",
  LOSE_TOTALS: "loseTotals",
} as const;
const RESULT = {
  RECORDED: "recorded",
  NONE: "none",
  UNDONE: "undone",
  STALE: "stale",
  DELETED: "deleted",
  EDITED: "edited",
  ADDED: "added",
  LOST: "lost",
} as const;

type Row = [number, number, string, string];
type Step = {
  do: string;
  id?: number;
  count?: number;
  result: string;
  fasts: number[] | null;
  rows: Row[];
};
type SeedRow = [number, number, string, string, string, string?, number?];
type Case = { name: string; fasts: number[] | null; rows: SeedRow[]; steps: Step[] };
type Recorded = { completionId: number; batchId: number };
type StoredRow = {
  id: number;
  count: number;
  type: string;
  status: string;
  notes: string | null;
  ramadan_year: number | null;
  created_at: string;
  updated_at: string;
};

const cases = table.cases as Case[];

// Each case writes its own totals row: a case before it may have deleted it.
const seedCase = async (testCase: Case) => {
  await QadaDB.resetAll();
  await sharedDb.run(async (db) => {
    await db.runAsync(`DELETE FROM sqlite_sequence WHERE name = ?;`, [QADA_HISTORY_TABLE]);
    await db.runAsync(`DELETE FROM ${QADA_FASTS_TABLE};`);
    for (const [id, count, type, status, at, notes, ramadanYear] of testCase.rows) {
      await db.runAsync(
        `INSERT INTO ${QADA_HISTORY_TABLE} (id, count, type, status, notes, ramadan_year, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [id, count, type, status, notes ?? null, ramadanYear ?? null, at, at]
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

const stored = () =>
  sharedDb.run((db) =>
    db.getAllAsync<StoredRow>(`SELECT * FROM ${QADA_HISTORY_TABLE} ORDER BY id;`)
  );

const state = async () => {
  const fast = await QadaDB.getQadaFast();
  return {
    fasts: fast ? [fast.total_missed, fast.total_completed] : null,
    rows: (await stored()).map(({ id, count, type, status }): Row => [id, count, type, status]),
  };
};

/** Stamps are the seed's or a step's, exactly; seeded notes and years stay. */
const checkStamps = async (testCase: Case, upTo: number) => {
  const seeded = new Map(testCase.rows.map((row) => [row[0], row]));
  const stamps = new Set(table.stamps.slice(0, upTo + 1));
  for (const row of await stored()) {
    const seed = seeded.get(row.id);
    const allowed = (at: string) => stamps.has(at) || at === seed?.[4];
    expect({
      id: row.id,
      created: allowed(row.created_at),
      updated: allowed(row.updated_at),
    }).toEqual({ id: row.id, created: true, updated: true });
    expect([row.notes, row.ramadan_year]).toEqual([seed?.[5] ?? null, seed?.[6] ?? null]);
  }
};

/** The app's record: the oldest open batch, then one day off it. */
const record = async (): Promise<Recorded | null> => {
  const batch = oldestOpenBatch(await QadaDB.getPendingEntries());
  if (!batch) return null;
  const completionId = await QadaDB.completeOneDayFromEntry(batch.id);
  return completionId === null ? null : { completionId, batchId: batch.id };
};

/** Undo, wherever tapped: back to its batch while nothing changed since. */
const undo = async ({ completionId, batchId }: Recorded): Promise<boolean> =>
  QadaDB.restoreCompletion(completionId, batchId);

const lose = (sql: string, params: number[] = []) =>
  sharedDb.run((db) => db.runAsync(sql, params)).then(() => RESULT.LOST);

type Held = { last: Recorded | null; at: number | null };

/** The ids a widget record wrote, found by its stamp as the widget's Undo finds them. */
const recordedAt = async (at: number): Promise<Recorded | null> => {
  const stamp = new Date(at).toISOString();
  const [row, batch] = await sharedDb.run((db) =>
    Promise.all([
      db.getFirstAsync<{ id: number }>(
        `SELECT id FROM ${QADA_HISTORY_TABLE} WHERE type = ? AND created_at = ? ORDER BY id DESC LIMIT 1;`,
        [QADA_ENTRY_TYPE.COMPLETED, stamp]
      ),
      db.getFirstAsync<{ id: number }>(
        `SELECT id FROM ${QADA_HISTORY_TABLE} WHERE type = ? AND status != ? AND updated_at = ? ORDER BY id DESC LIMIT 1;`,
        [QADA_ENTRY_TYPE.ADDED, QADA_ENTRY_STATUS.DELETED, stamp]
      ),
    ])
  );
  return row && batch ? { completionId: row.id, batchId: batch.id } : null;
};

/** Record and Undo as the Android widget's taps, written by applyWidgetOps. */
const runWidget = async (step: Step, held: Held): Promise<string | null> => {
  const now = Date.now();
  if (step.do === STEP.RECORD) {
    const wrote = await QadaDB.applyWidgetOps([
      { id: now, kind: QADA_WIDGET_OP.RECORD, at: now, record: null },
    ]);
    if (!wrote) return RESULT.NONE;
    held.at = now;
    held.last = await recordedAt(now);
    return RESULT.RECORDED;
  }
  if (step.do === STEP.UNDO) {
    if (held.at === null) throw new Error("undo before a record");
    const wrote = await QadaDB.applyWidgetOps([
      { id: now, kind: QADA_WIDGET_OP.UNDO, at: now, record: held.at },
    ]);
    return wrote ? RESULT.UNDONE : RESULT.STALE;
  }
  return null;
};

const run = async (step: Step, held: Held): Promise<string> => {
  switch (step.do) {
    case STEP.RECORD: {
      const recorded = await record();
      if (recorded) held.last = recorded;
      return recorded ? RESULT.RECORDED : RESULT.NONE;
    }
    case STEP.RECORD_ELSEWHERE:
      return (await record()) ? RESULT.RECORDED : RESULT.NONE;
    case STEP.UNDO:
    case STEP.UNDO_ELSEWHERE:
      if (!held.last) throw new Error("undo before a record");
      return (await undo(held.last)) ? RESULT.UNDONE : RESULT.STALE;
    case STEP.DELETE_BATCH:
      if (step.id === undefined) throw new Error("deleteBatch needs an id");
      return (await QadaDB.deleteEntryWithUndo(step.id)) ? RESULT.DELETED : RESULT.NONE;
    case STEP.EDIT_BATCH: {
      const opened = (await QadaDB.getPendingEntries()).find(({ id }) => id === step.id);
      if (!opened || step.count === undefined) throw new Error("editBatch needs an open batch");
      const change = {
        count: step.count,
        notes: opened.notes ?? null,
        ramadanYear: opened.ramadan_year ?? null,
      };
      return (await QadaDB.updateEntry(opened, change)) ? RESULT.EDITED : RESULT.NONE;
    }
    case STEP.ADD_DAYS:
      if (step.count === undefined) throw new Error("addDays needs a count");
      return (await QadaDB.addMissedFasts(step.count)) ? RESULT.ADDED : RESULT.NONE;
    case STEP.LOSE_BATCH:
      return lose(`DELETE FROM ${QADA_HISTORY_TABLE} WHERE id = ?;`, [step.id ?? -1]);
    case STEP.LOSE_TOTALS:
      return lose(`DELETE FROM ${QADA_FASTS_TABLE};`);
    default:
      throw new Error(`unknown step ${step.do}`);
  }
};

/** The words a Swift enum in the table's check program declares. */
const swiftCases = (source: string, name: string) => {
  const body = source.match(new RegExp(`enum ${name}: String \\{([^}]*)\\}`))?.[1] ?? "";
  return body
    .replace(/^\s*case\s+/, "")
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);
};

describe("recording a Qada day, as the widgets must", () => {
  beforeAll(() => QadaDB.initialize());

  // Only the clock is faked, so each step writes the table's stamp.
  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: [
        "nextTick",
        "setImmediate",
        "clearImmediate",
        "setInterval",
        "clearInterval",
        "setTimeout",
        "clearTimeout",
        "queueMicrotask",
        "hrtime",
        "performance",
      ],
    });
  });
  afterEach(() => jest.useRealTimers());

  it("covers every step the table names", () => {
    const named = new Set(cases.flatMap(({ steps }) => steps.map((s) => s.do)));
    expect([...named].sort()).toEqual(Object.values(STEP).sort());
  });

  // The Swift half runs only on a Mac; this half checks on every runner that
  // the Swift program knows every step, result and section the table holds.
  it("matches the Swift check program's steps, results and sections", () => {
    const source = readFileSync(
      join(__dirname, "..", "..", "..", "ios/NedaaWidgetChecks/QadaRecord/main.swift"),
      "utf8"
    );
    expect(swiftCases(source, "Step").sort()).toEqual(Object.values(STEP).sort());
    expect(swiftCases(source, "Outcome").sort()).toEqual(Object.values(RESULT).sort());
    const read = [...source.matchAll(/table\["(\w+)"\]/g)].map((match) => match[1]);
    const sections = Object.keys(table).filter((key) => key !== "about");
    expect([...new Set(read)].sort()).toEqual(sections.sort());
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map(({ name }) => name)).size).toBe(cases.length);
  });

  it.each(
    cases.flatMap((c) => [
      [c.name, c, false] as const,
      [`${c.name}, by the widget`, c, true] as const,
    ])
  )("%s", async (_, testCase, widget) => {
    await seedCase(testCase);
    await sharedDb.run((db) => db.execAsync(`DROP TABLE IF EXISTS ${QADA_WIDGET_OPS_TABLE};`));
    const held: Held = { last: null, at: null };
    for (const [index, step] of testCase.steps.entries()) {
      jest.setSystemTime(new Date(table.stamps[index]));
      const result = (widget ? await runWidget(step, held) : null) ?? (await run(step, held));
      expect({ do: step.do, result, ...(await state()) }).toEqual({
        do: step.do,
        result: step.result,
        fasts: step.fasts,
        rows: step.rows,
      });
      await checkStamps(testCase, index);
    }
  });
});
