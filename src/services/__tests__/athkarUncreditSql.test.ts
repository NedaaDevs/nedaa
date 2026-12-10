import { ATHKAR_TYPE } from "@/constants/Athkar";
import { AthkarDB } from "@/services/athkar-db";
import type { AthkarSessionType } from "@/types/athkar";

// The expo-sqlite calls under test run on Node's SQLite, so the SQL executes.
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
      const db = new DatabaseSync(":memory:");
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

const DAY = 20261118;
const MORNING_ID = `1-${ATHKAR_TYPE.MORNING}`;
const EVENING_ID = `1-${ATHKAR_TYPE.EVENING}`;

const finish = async (session: AthkarSessionType) => {
  await AthkarDB.updateAthkarCount(DAY, `1-${session}`, 1, 1);
  await AthkarDB.checkAndMarkSessionComplete(DAY, session);
};

const streak = async () => {
  const row = await AthkarDB.getStreakData();
  return { current: row?.current_streak, longest: row?.longest_streak, day: row?.last_streak_date };
};

describe("AthkarDB.uncreditSession on SQLite", () => {
  beforeAll(async () => {
    await AthkarDB.initializeDailyItems(
      DAY,
      [{ id: MORNING_ID, order: 1, count: 1, type: ATHKAR_TYPE.MORNING }],
      [{ id: EVENING_ID, order: 1, count: 1, type: ATHKAR_TYPE.EVENING }]
    );
  });

  it("takes back the finish and the day's credit, and a new finish credits once", async () => {
    const start = await streak();
    await finish(ATHKAR_TYPE.EVENING);
    await finish(ATHKAR_TYPE.MORNING);
    const credit = await AthkarDB.updateStreakForDay(DAY);
    expect(await streak()).toEqual({ current: 1, longest: 1, day: DAY });

    await AthkarDB.updateAthkarCount(DAY, MORNING_ID, 0, 1);
    await expect(
      AthkarDB.uncreditSession(DAY, ATHKAR_TYPE.MORNING, credit?.before ?? null)
    ).resolves.toBe(true);
    await expect(AthkarDB.isSessionCompleted(DAY, ATHKAR_TYPE.MORNING)).resolves.toBe(false);
    await expect(AthkarDB.isSessionCompleted(DAY, ATHKAR_TYPE.EVENING)).resolves.toBe(true);
    expect(await streak()).toEqual(start);

    await finish(ATHKAR_TYPE.MORNING);
    await AthkarDB.updateStreakForDay(DAY);
    await AthkarDB.updateStreakForDay(DAY);
    expect(await streak()).toEqual({ current: 1, longest: 1, day: DAY });
  });
});
