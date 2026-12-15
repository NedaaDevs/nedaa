import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { SQLITE_BEGIN_IMMEDIATE } from "@/constants/DB";
import { initDatabases } from "@/services/databases";
import { sharedDb } from "@/services/db";
import { QADA_FASTS_TABLE, QADA_HISTORY_TABLE, QadaDB } from "@/services/qada-db";
import { QADA_ENTRY_STATUS, QADA_ENTRY_TYPE } from "@/constants/Qada";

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

/** The database file, and a write from outside after the app's next statement. */
const mockFile: { path: string; afterStatement?: () => void } = { path: "" };

const mockRunAfterStatement = () => {
  const write = mockFile.afterStatement;
  mockFile.afterStatement = undefined;
  write?.();
};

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
          mockRunAfterStatement();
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
        getFirstAsync: async (sql: string, params: unknown[] = []) => {
          const row = db.prepare(sql).get(...params) ?? null;
          mockRunAfterStatement();
          return row;
        },
        closeAsync: async () => db.close(),
      };
    },
  };
});
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const { DatabaseSync } = jest.requireActual<{
  DatabaseSync: new (path: string) => SqliteConnection;
}>("node:sqlite");

const dir = mkdtempSync(join(tmpdir(), "qada-two-writers-"));
mockFile.path = join(dir, "nedaa.db");

/** A second connection on the file, standing in for the widget. */
let widget: SqliteConnection;

const totals = () =>
  widget
    .prepare(`SELECT total_missed, total_completed FROM ${QADA_FASTS_TABLE} WHERE id = 1;`)
    .get();

const integrity = () => widget.prepare("PRAGMA integrity_check;").get();

/** Open batches of three days, then two, owed in full; their ids. */
const seed = async () => {
  await QadaDB.resetAll();
  await QadaDB.addMissedFasts(3);
  await QadaDB.addMissedFasts(2);
  const pending = await QadaDB.getPendingEntries();
  return pending.map((entry) => entry.id).sort((a, b) => a - b);
};

/** The widget's record off a batch, as one immediate transaction. */
const widgetRecordsOff = (batchId: number) => {
  widget.exec(SQLITE_BEGIN_IMMEDIATE);
  widget
    .prepare(`UPDATE ${QADA_HISTORY_TABLE} SET count = count - 1 WHERE id = ? AND count > 1;`)
    .run(batchId);
  widget.exec(
    `UPDATE ${QADA_FASTS_TABLE} SET total_missed = MAX(0, total_missed - 1), total_completed = total_completed + 1 WHERE id = 1;`
  );
  widget
    .prepare(
      `INSERT INTO ${QADA_HISTORY_TABLE} (count, type, status, created_at, updated_at) VALUES (1, ?, ?, 'w', 'w');`
    )
    .run(QADA_ENTRY_TYPE.COMPLETED, QADA_ENTRY_STATUS.COMPLETED);
  widget.exec("COMMIT;");
};

beforeAll(async () => {
  await QadaDB.initialize();
  widget = new DatabaseSync(mockFile.path);
  // Both connections share one thread, so a locked write fails at once.
  widget.exec("PRAGMA busy_timeout = 0;");
});

afterEach(() => {
  mockFile.afterStatement = undefined;
});

afterAll(async () => {
  try {
    widget?.close();
    await sharedDb.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("the app and the widget on one database file", () => {
  it("writes nothing while the widget holds the write lock", async () => {
    const [first] = await seed();
    await sharedDb.run((db) => db.execAsync("PRAGMA busy_timeout = 0;"));
    widget.exec(SQLITE_BEGIN_IMMEDIATE);
    try {
      expect(await QadaDB.completeOneDayFromEntry(first)).toBeNull();
    } finally {
      widget.exec("ROLLBACK;");
    }

    expect(totals()).toEqual({ total_missed: 5, total_completed: 0 });
    expect(await QadaDB.completeOneDayFromEntry(first)).not.toBeNull();
    expect(totals()).toEqual({ total_missed: 4, total_completed: 1 });
  });

  it("opens the app databases at launch while the widget holds the write lock", async () => {
    const [first] = await seed();
    await sharedDb.close();
    widget.exec(SQLITE_BEGIN_IMMEDIATE);
    try {
      widget.exec(`UPDATE ${QADA_FASTS_TABLE} SET total_missed = 4 WHERE id = 1;`);

      await expect(initDatabases()).resolves.toBeUndefined();
      expect(await QadaDB.getQadaFast()).toMatchObject({ total_missed: 5 });
      expect((await QadaDB.getPendingEntries()).map(({ id }) => id)).toContain(first);
      expect(await QadaDB.getSettings()).toMatchObject({ id: 1 });
    } finally {
      widget.exec("ROLLBACK;");
    }
  });

  it("keeps the widget's day when it records while the app deletes a batch", async () => {
    const [first, second] = await seed();
    let refused: unknown;
    mockFile.afterStatement = () => {
      try {
        widgetRecordsOff(first);
      } catch (error) {
        refused = error;
      }
    };

    expect(await QadaDB.deleteEntryWithUndo(second)).not.toBeNull();
    expect(String(refused)).toContain("database is locked");
    widgetRecordsOff(first);

    expect(totals()).toEqual({ total_missed: 2, total_completed: 1 });
    expect(integrity()).toEqual({ integrity_check: "ok" });
  });

  it.each([
    ["completes a whole batch", (ids: number[]) => QadaDB.completeAllDaysFromEntry(ids[1]), 2, 3],
    ["adds days owed", () => QadaDB.addMissedFasts(4), 8, 1],
  ])(
    "keeps the widget's day when it records while the app %s",
    async (_, write, missed, completed) => {
      const ids = await seed();
      let refused = false;
      mockFile.afterStatement = () => {
        try {
          widgetRecordsOff(ids[0]);
        } catch {
          refused = true;
        }
      };

      await write(ids);
      expect(refused).toBe(true);
      widgetRecordsOff(ids[0]);

      expect(totals()).toEqual({ total_missed: missed, total_completed: completed });
      expect(integrity()).toEqual({ integrity_check: "ok" });
    }
  );

  it("clears totals and history together while the widget attempts to record", async () => {
    const [first] = await seed();
    expect(await QadaDB.completeOneDayFromEntry(first)).not.toBeNull();
    const historyCount = () =>
      widget.prepare(`SELECT COUNT(*) AS count FROM ${QADA_HISTORY_TABLE};`).get();
    let totalsDuringReset: unknown;
    let historyDuringReset: unknown;
    let refused: unknown;
    mockFile.afterStatement = () => {
      totalsDuringReset = totals();
      historyDuringReset = historyCount();
      try {
        widgetRecordsOff(first);
      } catch (error) {
        refused = error;
      }
    };

    await expect(QadaDB.resetAll()).resolves.toBe(true);

    expect(totalsDuringReset).toEqual({ total_missed: 4, total_completed: 1 });
    expect(historyDuringReset).toEqual({ count: 3 });
    expect(String(refused)).toContain("database is locked");
    expect(totals()).toEqual({ total_missed: 0, total_completed: 0 });
    expect(historyCount()).toEqual({ count: 0 });
    expect(integrity()).toEqual({ integrity_check: "ok" });
  });
});

const hasSwift = (() => {
  if (process.platform !== "darwin") return false;
  try {
    execFileSync("xcrun", ["--find", "swiftc"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const REPO_ROOT = join(__dirname, "..", "..", "..");

// The widget's own Swift rule, in its own process, on the app's file.
(hasSwift ? describe : describe.skip)("the widget's Swift rule and the app on one file", () => {
  const binary = join(dir, "qada-record");
  const step = (...args: string[]) =>
    execFileSync(binary, ["--step", mockFile.path, ...args], {
      encoding: "utf8",
      timeout: 20_000,
    }).trim();

  beforeAll(() => {
    execFileSync(
      "xcrun",
      [
        "swiftc",
        "-module-cache-path",
        join(dir, "swift-module-cache"),
        "-o",
        binary,
        join(REPO_ROOT, "ios/NedaaWidget/Services/Database/QadaRecordRule.swift"),
        join(REPO_ROOT, "ios/NedaaWidgetChecks/QadaRecord/main.swift"),
      ],
      { stdio: "pipe", timeout: 150_000 }
    );
  }, 160_000);

  it("records and undoes alongside the app's writes, and the file stays whole", async () => {
    const [first, second] = await seed();

    const recorded = step("record").split(" ");
    expect(recorded[0]).toBe("recorded");
    expect(await QadaDB.completeOneDayFromEntry(first)).not.toBeNull();
    expect(totals()).toEqual({ total_missed: 3, total_completed: 2 });

    // The widget tries while the app holds its lock, and is refused whole.
    let during = "";
    mockFile.afterStatement = () => {
      during = step("record");
    };
    expect(await QadaDB.deleteEntryWithUndo(second)).not.toBeNull();
    expect(during).toContain("failed");
    expect(totals()).toEqual({ total_missed: 1, total_completed: 2 });

    // A day the app recorded since is newer, so the widget's Undo stands down.
    expect(step("undo", recorded[1], recorded[2])).toBe("stale");
    const last = step("record").split(" ");
    expect(step("undo", last[1], last[2])).toBe("undone");

    expect(totals()).toEqual({ total_missed: 1, total_completed: 2 });
    expect(integrity()).toEqual({ integrity_check: "ok" });
  }, 30_000);
});
