import { UMRAH_FINISH, UMRAH_STAGE } from "@/enums/umrah";
import { sharedDb } from "@/services/db";
import { UMRAH_HISTORY_TABLE, UmrahDB } from "@/services/umrah-db";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";

/** A statement the mock database fails. */
let mockFault: RegExp | null = null;

// The expo-sqlite calls under test run on Node's SQLite, so the SQL executes.
jest.mock("expo-sqlite", () => {
  type MockStatement = {
    run: (...params: unknown[]) => { changes: number | bigint };
    all: (...params: unknown[]) => unknown[];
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
          if (mockFault?.test(sql)) throw new Error("fault");
          return { changes: Number(db.prepare(sql).run(...params).changes) };
        },
        getAllAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).all(...params),
        closeAsync: async () => db.close(),
      };
    },
  };
});
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const VISITS: RiteVisit[] = [
  {
    rite: UMRAH_STAGE.TAWAF,
    enteredAt: "2026-11-23T18:10:00.000Z",
    leftAt: "2026-11-23T19:05:00.000Z",
  },
  {
    rite: UMRAH_STAGE.TAHALLUL,
    enteredAt: "2026-11-23T21:20:00.000Z",
    leftAt: "2026-11-23T21:45:00.000Z",
  },
];

const record = (id: string, overrides: Partial<UmrahRecord> = {}): UmrahRecord => ({
  id,
  startedAt: "2026-11-23T18:10:00.000Z",
  completedAt: "2026-11-23T21:45:00.000Z",
  durationMinutes: 215,
  hijriDate: "3 6 1448",
  gregorianDate: "2026-11-23",
  visits: VISITS,
  originalVisits: null,
  correctedAt: null,
  finishedBy: UMRAH_FINISH.COMPLETE,
  seen: false,
  resumed: false,
  ...overrides,
});

const saved = async (id: string) => (await UmrahDB.getHistory()).find((row) => row.id === id);

beforeAll(async () => {
  // The table as the app created it before visits were kept, with one record.
  await sharedDb.run(async (db) => {
    await db.execAsync(
      `CREATE TABLE ${UMRAH_HISTORY_TABLE} (
        id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        completed_at TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        hijri_date TEXT NOT NULL,
        gregorian_date TEXT NOT NULL
      );`
    );
    await db.runAsync(`INSERT INTO ${UMRAH_HISTORY_TABLE} VALUES (?, ?, ?, ?, ?, ?);`, [
      "old",
      "2025-12-30T17:00:00.000Z",
      "2025-12-30T19:40:00.000Z",
      160,
      "9 7 1447",
      "2025-12-30",
    ]);
  });
  await UmrahDB.initialize();
});

afterEach(() => {
  mockFault = null;
});

describe("umrah history storage", () => {
  it("keeps a record saved before visits as one total, already seen", async () => {
    expect(await saved("old")).toEqual({
      id: "old",
      startedAt: "2025-12-30T17:00:00.000Z",
      completedAt: "2025-12-30T19:40:00.000Z",
      durationMinutes: 160,
      hijriDate: "9 7 1447",
      gregorianDate: "2025-12-30",
      visits: null,
      originalVisits: null,
      correctedAt: null,
      finishedBy: UMRAH_FINISH.COMPLETE,
      seen: true,
      resumed: false,
    });
  });

  it("can run its setup again on a table that already has the columns", async () => {
    await expect(UmrahDB.initialize()).resolves.toBeUndefined();
  });

  it("reads back a resumed record as resumed", async () => {
    await UmrahDB.saveRecord(record("resumed", { resumed: true }));
    expect(await saved("resumed")).toEqual(record("resumed", { resumed: true }));
  });

  it("reads back a new record with its visits", async () => {
    await UmrahDB.saveRecord(record("new"));
    expect(await saved("new")).toEqual(record("new"));
  });

  it("saves a retried record once", async () => {
    await UmrahDB.saveRecord(record("twice"));
    await UmrahDB.saveRecord(record("twice", { durationMinutes: 1 }));
    const rows = (await UmrahDB.getHistory()).filter((row) => row.id === "twice");
    expect(rows.map((row) => row.durationMinutes)).toEqual([215]);
  });

  it("rejects when the write fails, so the record can be kept for later", async () => {
    mockFault = /INSERT/;
    await expect(UmrahDB.saveRecord(record("failed"))).rejects.toThrow("fault");
    mockFault = null;
    expect(await saved("failed")).toBeUndefined();
  });

  it("lists the newest record first", async () => {
    await UmrahDB.saveRecord(record("newest", { completedAt: "2026-11-30T21:45:00.000Z" }));
    expect((await UmrahDB.getHistory())[0]?.id).toBe("newest");
  });

  it("writes a correction over the saved record, keeping the first visits", async () => {
    await UmrahDB.saveRecord(record("fixed"));
    const moved = [{ ...VISITS[0], enteredAt: "2026-11-23T18:00:00.000Z" }, VISITS[1]];
    const corrected = record("fixed", {
      startedAt: moved[0].enteredAt,
      durationMinutes: 225,
      visits: moved,
      originalVisits: VISITS,
      correctedAt: "2026-11-24T08:00:00.000Z",
    });
    await UmrahDB.correctRecord(corrected);
    expect(await saved("fixed")).toEqual(corrected);
  });

  it("writes a record's one correction once", async () => {
    await UmrahDB.saveRecord(record("once"));
    const corrected = record("once", {
      originalVisits: VISITS,
      correctedAt: "2026-11-24T08:00:00.000Z",
    });
    await expect(UmrahDB.correctRecord(corrected)).resolves.toBe(true);
    await expect(UmrahDB.correctRecord({ ...corrected, durationMinutes: 1 })).resolves.toBe(false);
    expect((await saved("once"))?.durationMinutes).toBe(215);
  });

  it("rejects when the correction cannot be written", async () => {
    await UmrahDB.saveRecord(record("stuck"));
    mockFault = /UPDATE/;
    const corrected = record("stuck", { correctedAt: "2026-11-24T08:00:00.000Z" });
    await expect(UmrahDB.correctRecord(corrected)).rejects.toThrow("fault");
    mockFault = null;
    expect((await saved("stuck"))?.correctedAt).toBeNull();
  });

  it("marks a record seen, leaving the others new", async () => {
    await UmrahDB.saveRecord(record("opened"));
    await UmrahDB.saveRecord(record("unopened"));
    await UmrahDB.markSeen("opened");
    expect((await saved("opened"))?.seen).toBe(true);
    expect((await saved("unopened"))?.seen).toBe(false);
  });

  it("rejects when a record cannot be marked seen", async () => {
    await UmrahDB.saveRecord(record("unmarked"));
    mockFault = /UPDATE/;
    await expect(UmrahDB.markSeen("unmarked")).rejects.toThrow("fault");
    mockFault = null;
    expect((await saved("unmarked"))?.seen).toBe(false);
  });

  it("reads a record whose visits cannot be parsed as one total", async () => {
    await sharedDb.run((db) =>
      db.runAsync(
        `INSERT INTO ${UMRAH_HISTORY_TABLE} (id, started_at, completed_at, duration_minutes, hijri_date, gregorian_date, visits) VALUES (?, ?, ?, ?, ?, ?, ?);`,
        [
          "broken",
          "2026-01-01T00:00:00.000Z",
          "2026-01-01T01:00:00.000Z",
          60,
          "1 1 1447",
          "2026-01-01",
          "{",
        ]
      )
    );
    expect((await saved("broken"))?.visits).toBeNull();
  });
});
