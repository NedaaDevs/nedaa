import { LOG_EVENT } from "@/constants/LogEvents";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Platform } from "react-native";

import { QADA_ENTRY_STATUS, QADA_ENTRY_TYPE, QADA_WIDGET_OP } from "@/constants/Qada";
import { PlatformType } from "@/enums/app";
import { sharedDb } from "@/services/db";
import {
  QADA_FASTS_TABLE,
  QADA_HISTORY_TABLE,
  QADA_WIDGET_OP_TRIES,
  QADA_WIDGET_OPS_TABLE,
  QadaDB,
} from "@/services/qada-db";
import journal from "@/services/__tests__/fixtures/qada-widget-journal.json";
import { drainWidgetOps, parseWidgetOps, QADA_WIDGET_OPS_VERSION } from "@/services/qadaWidgetOps";

import type { QadaWidgetOp } from "@/services/qada-db";

type SqliteStatement = {
  run: (...params: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
  all: (...params: unknown[]) => unknown[];
  get: (...params: unknown[]) => unknown;
};
type SqliteConnection = {
  exec: (sql: string) => void;
  isTransaction: boolean;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
};

const mockFile = { path: "" };

// The app's connection is a real SQLite connection on the file.
jest.mock("expo-sqlite", () => {
  const { DatabaseSync } = jest.requireActual<{
    DatabaseSync: new (path: string) => SqliteConnection;
  }>("node:sqlite");
  return {
    openDatabaseAsync: async () => {
      const db = new DatabaseSync(mockFile.path);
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

const dir = mkdtempSync(join(tmpdir(), "qada-widget-ops-"));
mockFile.path = join(dir, "nedaa.db");

const TAP = Date.parse("2026-12-17T09:00:00.000Z");
const record = (id: number, at = TAP): QadaWidgetOp => ({
  id,
  kind: QADA_WIDGET_OP.RECORD,
  at,
  record: null,
});
const undo = (id: number, of: number, at: number): QadaWidgetOp => ({
  id,
  kind: QADA_WIDGET_OP.UNDO,
  at,
  record: of,
});

const read = <T>(sql: string) => sharedDb.run((db) => db.getFirstAsync<T>(sql));
const exec = (sql: string) => sharedDb.run((db) => db.execAsync(sql));
const applied = async () => (await QadaDB.getWidgetLedger())?.applied;
const counts = () =>
  sharedDb.run((db) =>
    db.getAllAsync<{ id: number; count: number; status: string }>(
      `SELECT id, count, status FROM ${QADA_HISTORY_TABLE} WHERE type = ? ORDER BY id;`,
      [QADA_ENTRY_TYPE.ADDED]
    )
  );
// Aborts every ledger insert, so a record fails after its batch write.
const FAIL_RECORDS = `CREATE TRIGGER fail_records BEFORE INSERT ON ${QADA_HISTORY_TABLE}
  WHEN NEW.type = '${QADA_ENTRY_TYPE.COMPLETED}' BEGIN SELECT RAISE(ABORT, 'full'); END;`;
const totals = () =>
  read<{ total_missed: number; total_completed: number }>(
    `SELECT total_missed, total_completed FROM ${QADA_FASTS_TABLE} WHERE id = 1;`
  );
const completions = () =>
  sharedDb.run((db) =>
    db.getAllAsync<{ created_at: string }>(
      `SELECT created_at FROM ${QADA_HISTORY_TABLE} WHERE type = ?;`,
      [QADA_ENTRY_TYPE.COMPLETED]
    )
  );

/** Open batches of three days, then two; their ids, oldest first. */
const seed = async () => {
  await sharedDb.run((db) => db.execAsync(`DROP TABLE IF EXISTS ${QADA_WIDGET_OPS_TABLE};`));
  await QadaDB.resetAll();
  await QadaDB.addMissedFasts(3);
  await QadaDB.addMissedFasts(2);
  return (await QadaDB.getPendingEntries()).map(({ id }) => id).sort((a, b) => a - b);
};

beforeAll(async () => {
  await QadaDB.initialize();
});

afterAll(async () => {
  try {
    await sharedDb.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("the widget's taps written into the database", () => {
  it("writes a record once, stamped with the tap's time", async () => {
    await seed();

    expect(await QadaDB.applyWidgetOps([record(TAP)])).toBe(true);
    expect(await QadaDB.applyWidgetOps([record(TAP)])).toBe(false);

    expect(await totals()).toEqual({ total_missed: 4, total_completed: 1 });
    expect(await completions()).toEqual([{ created_at: new Date(TAP).toISOString() }]);
  });

  it("reverses exactly the widget's record on its Undo", async () => {
    const [first] = await seed();

    await QadaDB.applyWidgetOps([record(TAP), undo(TAP + 5_000, TAP, TAP + 5_000)]);

    expect(await totals()).toEqual({ total_missed: 5, total_completed: 0 });
    expect(await completions()).toEqual([]);
    const batch = await read<{ count: number }>(
      `SELECT count FROM ${QADA_HISTORY_TABLE} WHERE id = ${first};`
    );
    expect(batch).toEqual({ count: 3 });
  });

  it("leaves a later write in place when the Undo arrives after it", async () => {
    const [first] = await seed();
    await QadaDB.applyWidgetOps([record(TAP)]);
    expect(await QadaDB.completeOneDayFromEntry(first)).not.toBeNull();

    await QadaDB.applyWidgetOps([undo(TAP + 5_000, TAP, TAP + 5_000)]);

    expect(await totals()).toEqual({ total_missed: 3, total_completed: 2 });
  });

  it("consumes a record with nothing left to make up", async () => {
    await seed();
    await QadaDB.resetAll();

    expect(await QadaDB.applyWidgetOps([record(TAP)])).toBe(false);
    expect((await QadaDB.getWidgetLedger())?.applied).toBe(TAP);
  });

  it("leaves totals another write stamped: the held check alone stops the Undo", async () => {
    const [first] = await seed();
    await QadaDB.applyWidgetOps([record(TAP)]);
    // Touches the totals and a new batch, never the record's batch or row.
    await QadaDB.addMissedFasts(1);

    expect(await QadaDB.applyWidgetOps([undo(TAP + 5_000, TAP, TAP + 5_000)])).toBe(false);

    expect(await totals()).toEqual({ total_missed: 5, total_completed: 1 });
    const batch = await read<{ count: number }>(
      `SELECT count FROM ${QADA_HISTORY_TABLE} WHERE id = ${first};`
    );
    expect(batch).toEqual({ count: 2 });
  });

  it("leaves a record off another batch in place", async () => {
    const [, second] = await seed();
    await QadaDB.applyWidgetOps([record(TAP)]);
    expect(await QadaDB.completeOneDayFromEntry(second)).not.toBeNull();

    expect(await QadaDB.applyWidgetOps([undo(TAP + 5_000, TAP, TAP + 5_000)])).toBe(false);

    expect(await totals()).toEqual({ total_missed: 3, total_completed: 2 });
  });

  it("takes the highest id among rows with the record's stamp, as the widget does", async () => {
    const [first, second] = await seed();
    await QadaDB.applyWidgetOps([record(TAP)]);
    const ids = () =>
      sharedDb.run((db) =>
        db.getAllAsync<{ id: number }>(
          `SELECT id FROM ${QADA_HISTORY_TABLE} WHERE type = ? ORDER BY id;`,
          [QADA_ENTRY_TYPE.COMPLETED]
        )
      );
    const kept = await ids();
    const stamp = new Date(TAP).toISOString();
    await exec(`UPDATE ${QADA_HISTORY_TABLE} SET updated_at = '${stamp}' WHERE id = ${second};`);
    await exec(
      `INSERT INTO ${QADA_HISTORY_TABLE} (count, type, status, created_at, updated_at)
       VALUES (1, '${QADA_ENTRY_TYPE.COMPLETED}', '${QADA_ENTRY_STATUS.COMPLETED}', '${stamp}', '${stamp}');`
    );

    expect(await QadaDB.applyWidgetOps([undo(TAP + 5_000, TAP, TAP + 5_000)])).toBe(true);

    expect(await counts()).toEqual([
      { id: first, count: 2, status: QADA_ENTRY_STATUS.PENDING },
      { id: second, count: 3, status: QADA_ENTRY_STATUS.PENDING },
    ]);
    expect(await ids()).toEqual(kept);
  });

  it("ends an app Undo of its own record once the widget recorded and undid one", async () => {
    const [first] = await seed();
    const own = await QadaDB.completeOneDayFromEntry(first);
    if (own === null) throw new Error("no record");

    const tap = TAP + 60_000;
    expect(await QadaDB.applyWidgetOps([record(tap, tap), undo(tap + 1, tap, tap + 1)])).toBe(true);

    expect(await totals()).toEqual({ total_missed: 4, total_completed: 1 });
    expect(await QadaDB.restoreCompletion(own, first)).toBe(false);
    expect(await totals()).toEqual({ total_missed: 4, total_completed: 1 });
  });

  it("hands the snapshot the tables and the newest tap written, in one read", async () => {
    await seed();
    await QadaDB.applyWidgetOps([record(TAP)]);

    const ledger = await QadaDB.getWidgetLedger();

    const stamp = new Date(TAP).toISOString();
    expect(ledger).toMatchObject({
      totals: { missed: 4, completed: 1, updatedAt: stamp },
      applied: TAP,
    });
    expect(ledger?.rows).toContainEqual([
      expect.any(Number),
      1,
      QADA_ENTRY_TYPE.COMPLETED,
      expect.any(String),
      stamp,
      stamp,
    ]);
  });
});

describe("each tap written exactly once", () => {
  const recordThenUndo = () => [record(TAP), undo(TAP + 5_000, TAP, TAP + 5_000)];

  it("writes a record and its Undo once, and marks the Undo's id", async () => {
    await seed();

    expect(await QadaDB.applyWidgetOps(recordThenUndo())).toBe(true);
    expect(await QadaDB.applyWidgetOps(recordThenUndo())).toBe(false);

    expect(await totals()).toEqual({ total_missed: 5, total_completed: 0 });
    expect(await applied()).toBe(TAP + 5_000);
  });

  it("writes taps in id order whatever order the journal lists them", async () => {
    await seed();

    await QadaDB.applyWidgetOps([record(TAP + 5_000, TAP + 5_000), record(TAP)]);

    expect(await totals()).toEqual({ total_missed: 3, total_completed: 2 });
    expect(await applied()).toBe(TAP + 5_000);
  });

  it("skips the taps already written and writes the new ones", async () => {
    await seed();
    await QadaDB.applyWidgetOps([record(TAP)]);

    expect(await QadaDB.applyWidgetOps([record(TAP), record(TAP + 5_000, TAP + 5_000)])).toBe(true);

    expect(await totals()).toEqual({ total_missed: 3, total_completed: 2 });
    expect(await applied()).toBe(TAP + 5_000);
  });

  it("puts the last day back on a batch the record closed", async () => {
    await sharedDb.run((db) => db.execAsync(`DROP TABLE IF EXISTS ${QADA_WIDGET_OPS_TABLE};`));
    await QadaDB.resetAll();
    await QadaDB.addMissedFasts(1);

    await QadaDB.applyWidgetOps([record(TAP)]);
    expect((await counts())[0]?.status).toBe(QADA_ENTRY_STATUS.COMPLETED);
    await QadaDB.applyWidgetOps([undo(TAP + 5_000, TAP, TAP + 5_000)]);

    expect((await counts())[0]).toMatchObject({ count: 1, status: QADA_ENTRY_STATUS.PENDING });
    expect(await totals()).toEqual({ total_missed: 1, total_completed: 0 });
  });

  it("consumes an Undo whose record wrote nothing", async () => {
    await seed();
    await QadaDB.resetAll();

    expect(await QadaDB.applyWidgetOps(recordThenUndo())).toBe(false);

    expect(await applied()).toBe(TAP + 5_000);
  });

  it("rolls a failed tap back with its mark, and later taps wait for it", async () => {
    await seed();
    await exec(FAIL_RECORDS);
    try {
      expect(await QadaDB.applyWidgetOps([record(TAP), record(TAP + 5_000, TAP + 5_000)])).toBe(
        false
      );
      expect(await totals()).toEqual({ total_missed: 5, total_completed: 0 });
      expect((await counts())[0]?.count).toBe(3);
      expect(await applied()).toBe(0);
    } finally {
      await exec("DROP TRIGGER fail_records;");
    }

    expect(await QadaDB.applyWidgetOps([record(TAP), record(TAP + 5_000, TAP + 5_000)])).toBe(true);
    expect(await totals()).toEqual({ total_missed: 3, total_completed: 2 });
  });

  it("logs and skips a tap that keeps failing, then writes the next", async () => {
    await seed();
    mockLogError.mockClear();
    await exec(FAIL_RECORDS);
    try {
      for (let run = 1; run < QADA_WIDGET_OP_TRIES; run += 1) {
        await QadaDB.applyWidgetOps([record(TAP)]);
        expect(await applied()).toBe(0);
      }
      await QadaDB.applyWidgetOps([record(TAP)]);
      expect(await applied()).toBe(TAP);
    } finally {
      await exec("DROP TRIGGER fail_records;");
    }
    expect(mockLogError.mock.calls.map((call) => call.slice(0, 2))).toEqual(
      Array.from({ length: QADA_WIDGET_OP_TRIES }, (_, index) => [
        LOG_EVENT.QADA_DB_WIDGET_TAP_FAILED,
        { id: TAP, skipped: index === QADA_WIDGET_OP_TRIES - 1 },
      ])
    );

    expect(await QadaDB.applyWidgetOps([record(TAP + 5_000, TAP + 5_000)])).toBe(true);
    expect(await totals()).toEqual({ total_missed: 4, total_completed: 1 });
  });
});

describe("parseWidgetOps", () => {
  // QadaJournalTest writes the same file and expects these bytes.
  it("reads the journal QadaJournalFile.kt writes", () => {
    expect(parseWidgetOps(JSON.stringify(journal))).toEqual([record(5, 5), undo(9, 5, 9)]);
  });

  it("leaves out a tap of a kind it does not know", () => {
    const unknown = { id: 11, kind: "erase", at: 11, record: null };
    const text = JSON.stringify({ ...journal, ops: [...journal.ops, unknown] });
    expect(parseWidgetOps(text)).toEqual([record(5, 5), undo(9, 5, 9)]);
  });

  it.each([["not json"], [JSON.stringify({ version: QADA_WIDGET_OPS_VERSION + 1, ops: [] })]])(
    "reads no taps from %s",
    (text) => {
      expect(parseWidgetOps(text)).toEqual([]);
    }
  );
});

describe("drainWidgetOps", () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it("reads no journal off Android", async () => {
    Platform.OS = PlatformType.IOS;
    const readJournal = jest.fn(() => null);
    expect(await drainWidgetOps(readJournal)).toBe(false);
    expect(readJournal).not.toHaveBeenCalled();
  });

  it("writes the journal's taps on Android", async () => {
    Platform.OS = PlatformType.ANDROID;
    await seed();
    const text = JSON.stringify({ version: QADA_WIDGET_OPS_VERSION, ops: [record(TAP)] });
    expect(await drainWidgetOps(() => text)).toBe(true);
    expect(await totals()).toEqual({ total_missed: 4, total_completed: 1 });
  });
});
