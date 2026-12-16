import { act, renderHook } from "@testing-library/react-native";

import { ATHKAR_TYPE } from "@/constants/Athkar";
import {
  ATHKAR_COMPLETED_DAYS_TABLE,
  ATHKAR_DAILY_ITEMS_TABLE,
  ATHKAR_STREAK_CREDITS_TABLE,
  ATHKAR_STREAK_TABLE,
} from "@/constants/DB";
import { type StreakRun, useAthkarStreakRun } from "@/hooks/useAthkarStreakRun";
import { useAthkarStore } from "@/stores/athkar";
import type { Athkar, AthkarSessionType } from "@/types/athkar";

// The store's own streak writes run on Node's SQLite.
type MockDatabase = {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    run: (...params: unknown[]) => unknown;
    all: (...params: unknown[]) => unknown[];
    get: (...params: unknown[]) => unknown;
  };
};
let mockDb: MockDatabase;
jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: async () => {
    const { DatabaseSync } = jest.requireActual<{
      DatabaseSync: new (path: string) => MockDatabase;
    }>("node:sqlite");
    const db = new DatabaseSync(":memory:");
    mockDb = db;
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
    };
    return handle;
  },
}));
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: async () => {} }));
jest.mock("expo-widget", () => ({ reloadAthkarWidgets: () => {} }));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: {
    getState: () => ({ locationDetails: { timezone: "Asia/Riyadh" } }),
    persist: { hasHydrated: () => true, onFinishHydration: () => () => {} },
  },
}));
// No stored times: the calendar day is the Athkar day.
jest.mock("@/stores/prayerTimes", () => ({
  usePrayerTimesStore: {
    getState: () => ({ yesterdayTimings: null, todayTimings: null, tomorrowTimings: null }),
    persist: { hasHydrated: () => true, onFinishHydration: () => () => {} },
  },
}));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

const dhikrOf = (type: AthkarSessionType): Athkar => ({
  id: `1-${type}`,
  title: `title ${type}`,
  text: `text ${type}`,
  count: 1,
  type,
  order: 1,
});
const MORNING = dhikrOf(ATHKAR_TYPE.MORNING);
const EVENING = dhikrOf(ATHKAR_TYPE.EVENING);
/** Longer than the store takes to write a credit and read it back. */
const CREDIT_WAIT_MS = 6000;
const STEP_MS = 100;

const store = () => useAthkarStore.getState();
const at = (day: number, time: string) =>
  jest.setSystemTime(new Date(`2026-12-${day}T${time}+03:00`));
const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
/** The app comes back to the front, as the reader's session does it. */
const comeBack = () => act(() => store().syncDay());
const finish = (dhikr: Athkar) => act(() => store().incrementCount(dhikr.id));
const finishDay = async () => {
  await finish(MORNING);
  await finish(EVENING);
  await pass(CREDIT_WAIT_MS);
};

type Run = { current: StreakRun | undefined };
/** The days the line shows; an uncredited run only holds its place. */
const shown = ({ current }: Run) => (current?.credited ? current.days : undefined);

/** Every state of the run while a credit could land, each change once. */
const statesOver = async (run: Run) => {
  const seen = [run.current];
  for (let ms = 0; ms < CREDIT_WAIT_MS; ms += STEP_MS) {
    await pass(STEP_MS);
    if (run.current !== seen.at(-1)) seen.push(run.current);
  }
  return seen;
};
const pending = (days: number): StreakRun => ({ days, credited: false });
const credited = (days: number): StreakRun => ({ days, credited: true });

const renderRun = async () => (await renderHook(() => useAthkarStreakRun())).result;

beforeEach(async () => {
  jest.useFakeTimers();
  at(10, "12:00:00");
  const initial = useAthkarStore.getInitialState();
  useAthkarStore.setState({
    ...initial,
    // A tap during the move to the next dhikr counts nothing.
    settings: { ...initial.settings, autoMoveToNext: false },
    morningAthkarList: [MORNING],
    eveningAthkarList: [EVENING],
  });
  await store().initializeTodayData();
  [ATHKAR_COMPLETED_DAYS_TABLE, ATHKAR_DAILY_ITEMS_TABLE, ATHKAR_STREAK_CREDITS_TABLE].forEach(
    (table) => mockDb.exec(`DELETE FROM ${table};`)
  );
  mockDb.exec(
    `UPDATE ${ATHKAR_STREAK_TABLE} SET current_streak = 0, longest_streak = 0, last_streak_date = NULL;`
  );
  await store().initializeTodayData();
  await store().reloadStreakFromDB();
});

afterEach(async () => {
  await jest.advanceTimersByTimeAsync(CREDIT_WAIT_MS);
  jest.useRealTimers();
});

describe("useAthkarStreakRun", () => {
  it("says nothing after the morning alone", async () => {
    const run = await renderRun();
    await finish(MORNING);
    expect(await statesOver(run)).toEqual([undefined]);
  });

  it("holds the place from the evening's last count, then says the run once", async () => {
    const run = await renderRun();
    await finish(MORNING);
    await pass(CREDIT_WAIT_MS);
    await finish(EVENING);
    expect(await statesOver(run)).toEqual([pending(1), credited(1)]);
  });

  it("never says yesterday's run on a new day", async () => {
    const run = await renderRun();
    await finishDay();
    at(11, "12:00:00");
    await comeBack();

    await finish(MORNING);
    expect(await statesOver(run)).toEqual([undefined]);
    await finish(EVENING);
    expect(await statesOver(run)).toEqual([pending(2), credited(2)]);
  });

  it("says the run at once on a card opened again after the credit", async () => {
    await finishDay();
    expect((await renderRun()).current).toEqual(credited(1));
  });

  it("says no old run after a missed day in an app kept open", async () => {
    const run = await renderRun();
    await finishDay();
    at(11, "12:00:00");
    await comeBack();
    await finishDay();
    expect(shown(run)).toBe(2);

    at(13, "12:00:00");
    await comeBack();
    await pass(CREDIT_WAIT_MS);
    expect(run.current).toBeUndefined();
    expect(store().streak).toMatchObject({ currentStreak: 0, longestStreak: 2 });

    await finish(MORNING);
    await finish(EVENING);
    expect(await statesOver(run)).toEqual([pending(1), credited(1)]);
  });

  it("keeps the run of a day finished just before it ends", async () => {
    const run = await renderRun();
    await finishDay();
    at(11, "12:00:00");
    await comeBack();
    await finish(MORNING);
    await pass(CREDIT_WAIT_MS);
    // The evening's credit is still queued when the day changes.
    at(11, "23:59:59");
    await finish(EVENING);
    at(12, "00:00:00");
    await comeBack();
    await pass(CREDIT_WAIT_MS);

    await finish(MORNING);
    await finish(EVENING);
    expect(await statesOver(run)).toEqual([pending(3), credited(3)]);
  });

  it("goes when the day's credit is taken back", async () => {
    const run = await renderRun();
    await finishDay();
    expect(shown(run)).toBe(1);

    await act(() => store().decrementCount(EVENING.id));
    await pass(CREDIT_WAIT_MS);
    expect(run.current).toBeUndefined();
  });

  it("says nothing to a person who turned the streak off", async () => {
    const run = await renderRun();
    await act(() => store().toggleShowStreak());
    await finishDay();
    expect(store().streak.currentStreak).toBe(1);
    expect(run.current).toBeUndefined();
  });
});
