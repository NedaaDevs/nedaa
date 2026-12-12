import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import {
  ATHKAR_COMPLETED_DAYS_TABLE,
  ATHKAR_DAILY_ITEMS_TABLE,
  ATHKAR_KEPT_FINISHES_TABLE as KEPT,
  ATHKAR_PENDING_TAKEBACKS_TABLE as PENDING,
  ATHKAR_STREAK_CREDITS_TABLE as CREDITS,
  ATHKAR_STREAK_TABLE,
} from "@/constants/DB";
import { RESET_FINISH } from "@/enums/athkar";
import type { AthkarDB as AthkarDBType } from "@/services/athkar-db";

// One file on Node's SQLite; each open() is a fresh app launch on that file.
jest.mock("expo-sqlite", () => {
  type MockStatement = {
    run: (...params: unknown[]) => unknown;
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
      const db = new DatabaseSync((globalThis as { athkarDbFile?: string }).athkarDbFile ?? "");
      const transaction = async (task: (txn: unknown) => Promise<void>) => {
        db.exec("BEGIN");
        try {
          await task(handle);
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      };
      const handle = {
        execAsync: async (sql: string) => db.exec(sql),
        runAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).run(...params),
        getAllAsync: async (sql: string, params: unknown[] = []) => db.prepare(sql).all(...params),
        getFirstAsync: async (sql: string, params: unknown[] = []) =>
          db.prepare(sql).get(...params) ?? null,
        withTransactionAsync: transaction,
        withExclusiveTransactionAsync: transaction,
        closeAsync: async () => db.close(),
      };
      return handle;
    },
  };
});
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: { getState: () => ({ locationDetails: { timezone: "Asia/Riyadh" } }) },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

type DB = typeof AthkarDBType;
type Raw = {
  exec: (sql: string) => void;
  prepare: (sql: string) => { all: (...p: unknown[]) => unknown[]; run: (...p: unknown[]) => void };
  close: () => void;
};
const { DatabaseSync } = jest.requireActual<{ DatabaseSync: new (path: string) => Raw }>(
  "node:sqlite"
);

const BEFORE = 20261117;
const DAY = 20261118;
const NEXT = 20261119;
const MORNING_ID = `1-${ATHKAR_TYPE.MORNING}`;
const EVENING_ID = `1-${ATHKAR_TYPE.EVENING}`;
const STAMP = "2026-11-17T05:00:00.000Z";

let dir = "";

/** A launch of the app: a new module registry opens the same file. */
const launch = (): DB => {
  let db: DB | undefined;
  jest.isolateModules(() => {
    // A fresh registry is the relaunch; import() would share one module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    db = (require("@/services/athkar-db") as { AthkarDB: DB }).AthkarDB;
  });
  if (!db) throw new Error("athkar-db did not load");
  return db;
};

const raw = <T>(read: (db: Raw) => T): T => {
  const db = new DatabaseSync((globalThis as { athkarDbFile?: string }).athkarDbFile ?? "");
  try {
    return read(db);
  } finally {
    db.close();
  }
};
const rows = (table: string) => raw((db) => db.prepare(`SELECT * FROM ${table};`).all());
const schema = () =>
  raw((db) => db.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name;").all());

/** The 2.x schema, as master builds it, with a streak and a finished day. */
const write2xFile = (streak: { current: number; longest: number }) =>
  raw((db) => {
    db.exec(`CREATE TABLE ${ATHKAR_STREAK_TABLE} (
        id INTEGER PRIMARY KEY,
        current_streak INTEGER NOT NULL DEFAULT 0,
        longest_streak INTEGER NOT NULL DEFAULT 0,
        last_streak_date INTEGER,
        is_paused INTEGER NOT NULL DEFAULT 0,
        tolerance_days INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`);
    db.exec(`CREATE TABLE ${ATHKAR_DAILY_ITEMS_TABLE} (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date INTEGER NOT NULL,
        thikr_id TEXT NOT NULL,
        current_count INTEGER NOT NULL DEFAULT 0,
        total_count INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(date, thikr_id)
      );`);
    db.exec(`CREATE TABLE ${ATHKAR_COMPLETED_DAYS_TABLE} (
        date INTEGER PRIMARY KEY,
        morning_completed_at TEXT NULL,
        evening_completed_at TEXT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`);
    db.prepare(`INSERT INTO ${ATHKAR_STREAK_TABLE} VALUES (1, ?, ?, ?, 0, 0, ?, ?);`).run(
      streak.current,
      streak.longest,
      BEFORE,
      STAMP,
      STAMP
    );
    for (const id of [MORNING_ID, EVENING_ID]) {
      db.prepare(
        `INSERT INTO ${ATHKAR_DAILY_ITEMS_TABLE} (date, thikr_id, current_count, total_count, created_at, updated_at)
         VALUES (?, ?, 1, 1, ?, ?);`
      ).run(BEFORE, id, STAMP, STAMP);
    }
    db.prepare(`INSERT INTO ${ATHKAR_COMPLETED_DAYS_TABLE} VALUES (?, ?, ?, ?, ?);`).run(
      BEFORE,
      STAMP,
      STAMP,
      STAMP,
      STAMP
    );
  });

const streakOf = async (db: DB) => {
  const row = await db.getStreakData();
  return { current: row?.current_streak, longest: row?.longest_streak, day: row?.last_streak_date };
};

const startDay = (db: DB, day: number) =>
  db.initializeDailyItems(
    day,
    [{ id: MORNING_ID, order: 1, count: 1, type: ATHKAR_TYPE.MORNING }],
    [{ id: EVENING_ID, order: 1, count: 1, type: ATHKAR_TYPE.EVENING }]
  );

const finish = async (db: DB, day: number, id: string) => {
  await db.updateAthkarCount(day, id, 1, 1);
  await db.checkAndMarkSessionComplete(
    day,
    id === MORNING_ID ? ATHKAR_TYPE.MORNING : ATHKAR_TYPE.EVENING
  );
};

/** Both sessions finished on a day, and the day credited. */
const finishDay = async (db: DB, day: number) => {
  await startDay(db, day);
  await finish(db, day, MORNING_ID);
  await finish(db, day, EVENING_ID);
  await db.updateStreakForDay(day);
};

const undo = (db: DB, day: number, id: string) => db.updateAthkarCount(day, id, 0, 1);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "athkar-takeback-"));
  (globalThis as { athkarDbFile?: string }).athkarDbFile = join(dir, "athkar.db");
  write2xFile({ current: 4, longest: 4 });
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("the take-back tables on a 2.x database", () => {
  it("opens twice with every streak, finish and count intact", async () => {
    const before2x = {
      streak: rows(ATHKAR_STREAK_TABLE),
      items: rows(ATHKAR_DAILY_ITEMS_TABLE),
      days: rows(ATHKAR_COMPLETED_DAYS_TABLE),
    };
    await launch().initialize();
    const once = schema();
    await launch().initialize();

    expect(schema()).toEqual(once);
    expect(rows(ATHKAR_STREAK_TABLE)).toEqual(before2x.streak);
    expect(rows(ATHKAR_DAILY_ITEMS_TABLE)).toEqual(before2x.items);
    expect(rows(ATHKAR_COMPLETED_DAYS_TABLE)).toEqual(before2x.days);
    expect(rows(PENDING)).toEqual([]);
    expect(rows(CREDITS)).toEqual([]);
  });
});

describe("a take-back stored with the undone count", () => {
  it("runs at the next launch when the app was killed before it", async () => {
    const first = launch();
    await finishDay(first, DAY);
    expect(await streakOf(first)).toEqual({ current: 5, longest: 5, day: DAY });
    await undo(first, DAY, MORNING_ID);

    const next = launch();
    await expect(next.runPendingTakebacks()).resolves.toEqual([
      { date: DAY, session: ATHKAR_TYPE.MORNING },
    ]);
    await expect(next.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(false);
    await expect(next.isSessionCompleted(DAY, ATHKAR_TYPE.EVENING)).resolves.toBe(true);
    expect(await streakOf(next)).toEqual({ current: 4, longest: 4, day: BEFORE });
    expect(rows(PENDING)).toEqual([]);
    expect(rows(CREDITS)).toEqual([]);
  });

  it("gives the streak back exactly after a restart", async () => {
    await finishDay(launch(), DAY);

    const next = launch();
    await undo(next, DAY, EVENING_ID);
    await next.runPendingTakebacks();
    expect(await streakOf(next)).toEqual({ current: 4, longest: 4, day: BEFORE });
  });

  it("lets a give-back made before the day's credit keep the streak", async () => {
    const db = launch();
    await startDay(db, DAY);
    await finish(db, DAY, EVENING_ID);
    await finish(db, DAY, MORNING_ID);
    // Reset with the finish given back, before the queued credit is written.
    await db.resetSessionCounts(DAY, ATHKAR_TYPE.MORNING, RESET_FINISH.GIVE_BACK);
    await db.updateStreakForDay(DAY);

    expect(await streakOf(db)).toEqual({ current: 4, longest: 4, day: BEFORE });
    expect(rows(CREDITS)).toEqual([]);
    await expect(db.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(false);
  });

  it.each([
    ["the day holds the streak", async () => {}],
    // A day finished before the credits were kept has none.
    ["the day has no credit", async () => raw((r) => r.exec(`DELETE FROM ${CREDITS};`))],
    ["a later day holds the streak", (db: DB) => finishDay(db, NEXT)],
  ])("says whether giving the finish back moves the streak: %s", async (_, after) => {
    const db = launch();
    await finishDay(db, DAY);
    await after(db);

    const said = await db.holdsStreakCredit(DAY);
    const before = await streakOf(db);
    await db.resetSessionCounts(DAY, ATHKAR_TYPE.MORNING, RESET_FINISH.GIVE_BACK);
    expect(said).toBe(JSON.stringify(await streakOf(db)) !== JSON.stringify(before));
  });

  it("fails a completion read that fails, rather than reading it unfinished", async () => {
    const db = launch();
    await finishDay(db, DAY);
    raw((r) => r.exec(`DROP TABLE ${ATHKAR_COMPLETED_DAYS_TABLE};`));

    await expect(db.areBothSessionsCompleted(DAY)).rejects.toThrow();
  });

  it("runs stored take-backs all together or not at all", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await finishDay(db, NEXT);
    await undo(db, DAY, MORNING_ID);
    await undo(db, NEXT, MORNING_ID);
    raw((r) =>
      r.exec(`CREATE TRIGGER stop BEFORE DELETE ON ${PENDING} WHEN OLD.date = ${NEXT}
              BEGIN SELECT RAISE(ABORT, 'stop'); END;`)
    );

    await expect(db.runPendingTakebacks()).resolves.toBeNull();
    expect(rows(PENDING)).toHaveLength(2);
    await expect(db.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(true);

    raw((r) => r.exec(`DROP TRIGGER stop;`));
    await expect(db.runPendingTakebacks()).resolves.toEqual([
      { date: NEXT, session: ATHKAR_TYPE.MORNING },
      { date: DAY, session: ATHKAR_TYPE.MORNING },
    ]);
    await expect(db.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(false);
    await expect(db.isSessionCompleted(NEXT, ATHKAR_TYPE.MORNING)).resolves.toBe(false);
    expect(rows(PENDING)).toEqual([]);
  });

  it("keeps a take-back that has not run past the clean-up of old days", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await undo(db, DAY, MORNING_ID);
    await expect(db.cleanOldData(0)).resolves.toBe(true);
    expect(rows(ATHKAR_COMPLETED_DAYS_TABLE)).toEqual([]);
    expect(rows(ATHKAR_DAILY_ITEMS_TABLE)).toEqual([]);

    expect(rows(PENDING)).toHaveLength(1);
    expect(rows(CREDITS)).toHaveLength(1);
    await db.runPendingTakebacks();
    expect(await streakOf(db)).toEqual({ current: 4, longest: 4, day: BEFORE });
    expect(rows(CREDITS)).toEqual([]);
  });

  it("keeps a kept finish past the clean-up while its take-back waits", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await db.resetSessionCounts(DAY, ATHKAR_TYPE.MORNING, RESET_FINISH.KEEP);
    await finish(db, DAY, MORNING_ID);
    await undo(db, DAY, MORNING_ID);
    await expect(db.cleanOldData(0)).resolves.toBe(true);

    expect(rows(KEPT)).toHaveLength(1);
    await expect(db.runPendingTakebacks()).resolves.toEqual([]);
    expect(await streakOf(db)).toEqual({ current: 5, longest: 5, day: DAY });
  });

  it("leaves a streak that broke while the app was closed at zero", async () => {
    const first = launch();
    await finishDay(first, DAY);
    await undo(first, DAY, MORNING_ID);

    // Opened three days later: the check runs before the stored take-back.
    const next = launch();
    await next.validateStreakForToday(DAY + 3);
    await next.runPendingTakebacks();
    expect((await streakOf(next)).current).toBe(0);
    await next.validateStreakForToday(DAY + 3);
    expect((await streakOf(next)).current).toBe(0);
  });

  it("is dropped by a finish made again", async () => {
    const first = launch();
    await finishDay(first, DAY);
    await undo(first, DAY, MORNING_ID);
    expect(rows(PENDING)).toHaveLength(1);
    await finish(first, DAY, MORNING_ID);
    expect(rows(PENDING)).toEqual([]);

    const next = launch();
    await expect(next.runPendingTakebacks()).resolves.toEqual([]);
    await expect(next.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(true);
    expect(await streakOf(next)).toEqual({ current: 5, longest: 5, day: DAY });
  });

  it("gives a two-session credit back once, and a new finish credits once", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await undo(db, DAY, MORNING_ID);
    await db.runPendingTakebacks();
    await undo(db, DAY, EVENING_ID);
    await db.runPendingTakebacks();
    expect(await streakOf(db)).toEqual({ current: 4, longest: 4, day: BEFORE });

    await finish(db, DAY, MORNING_ID);
    await finish(db, DAY, EVENING_ID);
    await db.updateStreakForDay(DAY);
    expect(await streakOf(db)).toEqual({ current: 5, longest: 5, day: DAY });
  });

  it.each([
    // Each give-back steps back over the credit made last.
    ["newest first", [NEXT, DAY], { current: 4, longest: 4, day: BEFORE }],
    // DAY finds NEXT holding the streak; NEXT then steps back onto DAY.
    ["oldest first", [DAY, NEXT], { current: 5, longest: 5, day: DAY }],
  ])("gives back two credited days %s", async (_, order, streak) => {
    const db = launch();
    await finishDay(db, DAY);
    await finishDay(db, NEXT);
    for (const day of order) {
      await db.resetSessionCounts(day, ATHKAR_TYPE.MORNING, RESET_FINISH.GIVE_BACK);
    }
    expect(await streakOf(db)).toEqual(streak);
  });

  it("runs two stored take-backs newest first, counting neither day", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await finishDay(db, NEXT);
    await undo(db, DAY, MORNING_ID);
    await undo(db, NEXT, MORNING_ID);

    await expect(db.runPendingTakebacks()).resolves.toEqual([
      { date: NEXT, session: ATHKAR_TYPE.MORNING },
      { date: DAY, session: ATHKAR_TYPE.MORNING },
    ]);
    expect(await streakOf(db)).toEqual({ current: 4, longest: 4, day: BEFORE });
    expect(rows(CREDITS)).toEqual([]);
  });

  it("credits a day once when its streak write runs twice", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await db.updateStreakForDay(DAY);

    expect(await streakOf(db)).toEqual({ current: 5, longest: 5, day: DAY });
    expect(rows(CREDITS)).toHaveLength(1);
  });

  it("leaves a later day's streak alone and drains", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await finishDay(db, NEXT);
    await undo(db, DAY, MORNING_ID);

    await expect(db.runPendingTakebacks()).resolves.toEqual([
      { date: DAY, session: ATHKAR_TYPE.MORNING },
    ]);
    await expect(db.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(false);
    expect(await streakOf(db)).toEqual({ current: 6, longest: 6, day: NEXT });
    expect(rows(PENDING)).toEqual([]);
    expect((rows(CREDITS) as { date: number }[]).map((c) => c.date)).toEqual([NEXT]);
    await expect(db.runPendingTakebacks()).resolves.toEqual([]);
  });

  it("drains when the session's rows are gone", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await undo(db, DAY, MORNING_ID);
    await db.run((conn) =>
      conn.runAsync(`DELETE FROM ${ATHKAR_DAILY_ITEMS_TABLE} WHERE date = ?;`, [DAY])
    );

    await db.runPendingTakebacks();
    expect(rows(PENDING)).toEqual([]);
    await expect(db.runPendingTakebacks()).resolves.toEqual([]);
  });

  it("drains when the target was raised after the undo", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await undo(db, DAY, MORNING_ID);
    await db.updateTotalCounts(DAY, [{ order: 1, count: 3 }], [{ order: 1, count: 3 }]);

    await db.runPendingTakebacks();
    expect(rows(PENDING)).toEqual([]);
    expect(await streakOf(db)).toEqual({ current: 4, longest: 4, day: BEFORE });
  });
});

describe("a day that only looks unfinished", () => {
  it("keeps its finish when the target was raised after it", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await db.updateTotalCounts(DAY, [{ order: 1, count: 3 }], [{ order: 1, count: 3 }]);
    await db.updateAthkarCount(DAY, MORNING_ID, 2, 3);

    const next = launch();
    await expect(next.runPendingTakebacks()).resolves.toEqual([]);
    await expect(next.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(true);
    expect(await streakOf(next)).toEqual({ current: 5, longest: 5, day: DAY });
  });

  it("keeps its finish when a count finished it again before a kill", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await undo(db, DAY, MORNING_ID);
    await db.updateAthkarCount(DAY, MORNING_ID, 1, 1);
    expect(rows(PENDING)).toHaveLength(1);

    const next = launch();
    await expect(next.runPendingTakebacks()).resolves.toEqual([]);
    expect(rows(PENDING)).toEqual([]);
    await expect(next.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(true);
    expect(await streakOf(next)).toEqual({ current: 5, longest: 5, day: DAY });
  });

  it("keeps its finish when an update adds a dhikr at zero", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await db.initializeDailyItems(
      DAY,
      [
        { id: MORNING_ID, order: 1, count: 1, type: ATHKAR_TYPE.MORNING },
        { id: `2-${ATHKAR_TYPE.MORNING}`, order: 2, count: 1, type: ATHKAR_TYPE.MORNING },
      ],
      [{ id: EVENING_ID, order: 1, count: 1, type: ATHKAR_TYPE.EVENING }]
    );

    const next = launch();
    await expect(next.runPendingTakebacks()).resolves.toEqual([]);
    await expect(next.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(true);
    expect(await streakOf(next)).toEqual({ current: 5, longest: 5, day: DAY });
  });
});

describe("a reset of a finished session", () => {
  it("keeps the finish and the credit, and a second finish credits nothing", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await db.resetSessionCounts(DAY, ATHKAR_TYPE.MORNING, RESET_FINISH.KEEP);

    const [morning] = await db.getSessionItems(DAY, ATHKAR_TYPE.MORNING);
    expect(morning.current_count).toBe(0);
    await expect(db.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(true);
    expect(await streakOf(db)).toEqual({ current: 5, longest: 5, day: DAY });

    await finish(db, DAY, MORNING_ID);
    await db.updateStreakForDay(DAY);
    expect(await streakOf(db)).toEqual({ current: 5, longest: 5, day: DAY });
    expect(rows(CREDITS)).toHaveLength(1);
  });

  it("keeps the finish when the second reader undoes theirs", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await db.resetSessionCounts(DAY, ATHKAR_TYPE.MORNING, RESET_FINISH.KEEP);
    await finish(db, DAY, MORNING_ID);
    await undo(db, DAY, MORNING_ID);

    const next = launch();
    await expect(next.runPendingTakebacks()).resolves.toEqual([]);
    await expect(next.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(true);
    expect(await streakOf(next)).toEqual({ current: 5, longest: 5, day: DAY });
    expect(rows(PENDING)).toEqual([]);
  });

  it("gives the finish and the credit back, and a new finish credits once", async () => {
    const db = launch();
    await finishDay(db, DAY);
    await db.resetSessionCounts(DAY, ATHKAR_TYPE.MORNING, RESET_FINISH.KEEP);
    await db.resetSessionCounts(DAY, ATHKAR_TYPE.MORNING, RESET_FINISH.GIVE_BACK);

    await expect(db.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(false);
    expect(await streakOf(db)).toEqual({ current: 4, longest: 4, day: BEFORE });
    expect(rows(CREDITS)).toEqual([]);
    expect(rows(KEPT)).toEqual([]);

    await finish(db, DAY, MORNING_ID);
    await db.updateStreakForDay(DAY);
    expect(await streakOf(db)).toEqual({ current: 5, longest: 5, day: DAY });
  });

  it.each([RESET_FINISH.KEEP, RESET_FINISH.GIVE_BACK])(
    "an unfinished session resets the same way with %s",
    async (choice) => {
      const db = launch();
      await finishDay(db, DAY);
      await startDay(db, NEXT);
      await db.resetSessionCounts(NEXT, ATHKAR_TYPE.MORNING, choice);

      await expect(db.isSessionCompleted(NEXT, ATHKAR_TYPE.MORNING)).resolves.toBe(false);
      expect(rows(KEPT)).toEqual([]);
      expect(await streakOf(db)).toEqual({ current: 5, longest: 5, day: DAY });
      expect((rows(CREDITS) as { date: number }[]).map((c) => c.date)).toEqual([DAY]);
    }
  );
});
