const mockSync = jest.fn(async () => {});
jest.mock("@/services/widgetSnapshot", () => ({ syncWidgetSnapshot: () => mockSync() }));

type CountWrite = [date: number, id: string, count: number, target: number];
const mockWriteCount = jest.fn<Promise<boolean>, CountWrite>(async () => true);
const mockSessionItems = jest.fn<Promise<unknown[]>, [number, string]>(async () => []);
const mockSessionCompleted = jest.fn<Promise<boolean | null>, [number, string]>(async () => false);
const mockBothDone = jest.fn<Promise<boolean>, [number]>(async () => false);
const mockStreakDay = jest.fn<Promise<unknown>, [number]>(async () => null);
type Taken = { date: number; session: string }[] | null;
const mockRunPending = jest.fn<Promise<Taken>, []>(async () => []);
const mockValidate = jest.fn<Promise<null>, [number]>(async () => null);
const mockResetSession = jest.fn<Promise<boolean>, [number, string, string]>(async () => true);
const mockTotals = jest.fn<Promise<void>, [number]>(async () => {});
const mockStreakRow = jest.fn<Promise<unknown>, []>(async () => null);
const mockMark = jest.fn<Promise<void>, [number, string]>(async () => {});
const mockInitDB = jest.fn<Promise<void>, []>(async () => {});
// The stored prayer times load after launch; a test can hold them back.
let mockTimesHydrated = true;
const mockTimesHydration = new Set<() => void>();
jest.mock("@/services/athkar-db", () => ({
  AthkarDB: {
    updateAthkarCount: (...write: CountWrite) => mockWriteCount(...write),
    initialize: () => mockInitDB(),
    initializeDailyItems: jest.fn(async () => true),
    getSessionItems: (date: number, session: string) => mockSessionItems(date, session),
    isSessionCompleted: (date: number, session: string) => mockSessionCompleted(date, session),
    resetSessionCounts: (date: number, session: string, finish: string) =>
      mockResetSession(date, session, finish),
    updateTotalCounts: (date: number) => mockTotals(date),
    checkAndMarkSessionComplete: (date: number, session: string) => mockMark(date, session),
    areBothSessionsCompleted: (date: number) => mockBothDone(date),
    updateStreakForDay: (date: number) => mockStreakDay(date),
    runPendingTakebacks: () => mockRunPending(),
    validateStreakForToday: (date: number) => mockValidate(date),
    getStreakData: () => mockStreakRow(),
  },
}));
jest.mock("@/stores/location", () => ({
  __esModule: true,
  default: {
    getState: () => ({ locationDetails: { timezone: "Asia/Riyadh" } }),
    // Built here: a factory runs before the file's own consts exist.
    persist: { hasHydrated: () => true, onFinishHydration: () => () => {} },
  },
}));
// No prayer times by default: the clock's noon splits the calendar day.
jest.mock("@/stores/prayerTimes", () => {
  const state: Record<string, unknown> = {};
  return {
    usePrayerTimesStore: {
      getState: () => state,
      setState: (next: object) => Object.assign(state, next),
      persist: {
        hasHydrated: () => mockTimesHydrated,
        onFinishHydration: (done: () => void) => {
          mockTimesHydration.add(done);
          return () => mockTimesHydration.delete(done);
        },
      },
    },
  };
});
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => {}),
    removeItem: jest.fn(async () => {}),
  },
}));
const mockLogW = jest.fn();
const mockLogE = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({
      i: jest.fn(),
      w: (...line: unknown[]) => mockLogW(...line),
      e: (...line: unknown[]) => mockLogE(...line),
    }),
  },
}));

/* eslint-disable import/first -- imports must follow jest.mock hoisting */
import { ATHKAR_TYPE, DEFAULT_ATHKAR_GROUP_ORDER } from "@/constants/Athkar";
import { ADVANCE_PAUSE_MS, COUNT_WRITE_DELAY_MS } from "@/constants/AthkarSession";
import { RESET_FINISH } from "@/enums/athkar";
import { useAthkarStore } from "@/stores/athkar";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import type { Athkar } from "@/types/athkar";
import { PLAYER_STATE } from "@/types/athkar-audio";
/* eslint-enable import/first */

const dhikr = (order: number, count: number): Athkar => ({
  id: `${order}-${ATHKAR_TYPE.MORNING}`,
  title: `title.${order}`,
  text: `text.${order}`,
  count,
  type: ATHKAR_TYPE.MORNING,
  order,
});

const [first, second, third] = [dhikr(1, 1), dhikr(2, 3), dhikr(3, 1)];
const list = [first, second, third];

const state = () => useAthkarStore.getState();
const countOf = (item: Athkar) =>
  state().currentProgress.find((p) => p.athkarId === item.id)?.currentCount;
const tap = (item: Athkar) => state().incrementCount(item.id);
const pass = () => jest.advanceTimersByTime(ADVANCE_PAUSE_MS);

const RIYADH_NOON = {
  [20261116]: "2026-11-16T12:00:00+03:00",
  [20261117]: "2026-11-17T12:00:00+03:00",
};
const TODAY = 20261116;
const TOMORROW = 20261117;
const goToDay = (day: keyof typeof RIYADH_NOON) => jest.setSystemTime(new Date(RIYADH_NOON[day]));

/** Counts an item to its target and lets the move happen. */
const finish = (item: Athkar) => {
  for (let i = 0; i < item.count; i += 1) tap(item);
  pass();
};

beforeEach(() => {
  jest.clearAllMocks();
  // clearAllMocks keeps a resolved value a test set.
  mockStreakRow.mockReset().mockResolvedValue(null);
  mockBothDone.mockReset().mockResolvedValue(false);
  mockMark.mockReset().mockResolvedValue();
  mockSessionCompleted.mockReset().mockResolvedValue(false);
  mockRunPending.mockReset().mockResolvedValue([]);
  mockTimesHydrated = true;
  mockTimesHydration.clear();
  jest.useFakeTimers();
  goToDay(TODAY);
  // A day's rows start at zero.
  mockSessionItems.mockImplementation(async (_date, session) =>
    session === ATHKAR_TYPE.MORNING
      ? list.map((a) => ({ thikr_id: a.id, current_count: 0, total_count: a.count }))
      : []
  );
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: null,
    tomorrowTimings: null,
  });
  useAthkarStore.setState({
    progressDay: TODAY,
    morningAthkarList: list,
    eveningAthkarList: [],
    currentType: ATHKAR_TYPE.MORNING,
    currentAthkarIndex: 0,
    lastMorningIndex: 0,
    lastEveningIndex: 0,
    advancePending: false,
    finishRead: { morning: false, evening: false },
    playerState: PLAYER_STATE.IDLE,
    currentAthkarId: null,
    loadingAthkarId: null,
    settings: {
      autoMoveToNext: true,
      showStreak: true,
      showTranslation: true,
      look: null,
      groupOrder: DEFAULT_ATHKAR_GROUP_ORDER,
    },
    currentProgress: list.map((a) => ({
      athkarId: a.id,
      currentCount: 0,
      totalCount: a.count,
      completed: false,
    })),
  });
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("the pause before the next dhikr", () => {
  test("reaching the target moves to the next open dhikr after the pause", () => {
    tap(first);
    expect(state().advancePending).toBe(true);
    expect(state().currentAthkarIndex).toBe(0);
    pass();
    expect(state().advancePending).toBe(false);
    expect(state().currentAthkarIndex).toBe(1);
    expect(state().lastMorningIndex).toBe(1);
  });

  test("a count below the target starts no pause", () => {
    tap(second);
    expect(state().advancePending).toBe(false);
  });

  test("undo during the pause cancels the move", () => {
    tap(first);
    state().decrementCount(first.id);
    pass();
    expect(state().advancePending).toBe(false);
    expect(state().currentAthkarIndex).toBe(0);
    expect(countOf(first)).toBe(0);
  });

  test("a tap during the pause does not count", () => {
    tap(first);
    tap(second);
    state().incrementCountBy(second.id, 2);
    expect(countOf(second)).toBe(0);
  });

  test("a tap does not count a dhikr whose audio is starting", () => {
    useAthkarStore.setState({ playerState: PLAYER_STATE.LOADING, loadingAthkarId: second.id });
    tap(second);
    expect(countOf(second)).toBe(0);
  });

  test("a tap does not count the dhikr audio waits on", () => {
    useAthkarStore.setState({ playerState: PLAYER_STATE.LOADING, currentAthkarId: second.id });
    tap(second);
    expect(countOf(second)).toBe(0);
  });

  test("hold-to-add does not count a dhikr whose audio is starting", () => {
    useAthkarStore.setState({ playerState: PLAYER_STATE.LOADING, loadingAthkarId: second.id });
    state().incrementCountBy(second.id, 2);
    expect(countOf(second)).toBe(0);
  });

  test("hold-to-add does not count the dhikr audio waits on", () => {
    useAthkarStore.setState({ playerState: PLAYER_STATE.LOADING, currentAthkarId: second.id });
    state().incrementCountBy(second.id, 2);
    expect(countOf(second)).toBe(0);
  });

  test("the audio count passes during the pause and starts none", () => {
    tap(first);
    state().incrementCount(second.id, true);
    expect(countOf(second)).toBe(1);
    pass();
    state().incrementCount(third.id, true);
    expect(state().advancePending).toBe(false);
  });

  test("the move skips a finished dhikr and wraps", () => {
    finish(first);
    state().jumpToIndex(2);
    finish(third);
    expect(state().currentAthkarIndex).toBe(1);
  });

  test("with auto-advance off the index stays", () => {
    useAthkarStore.setState({
      settings: {
        autoMoveToNext: false,
        showStreak: true,
        showTranslation: true,
        look: null,
        groupOrder: DEFAULT_ATHKAR_GROUP_ORDER,
      },
    });
    tap(first);
    expect(state().advancePending).toBe(false);
    pass();
    expect(state().currentAthkarIndex).toBe(0);
  });

  test("the last open dhikr leaves the index in place", () => {
    finish(first);
    finish(second);
    finish(third);
    expect(state().currentAthkarIndex).toBe(2);
    expect(state().advancePending).toBe(false);
  });

  test("hold-to-add that reaches the target starts the pause", () => {
    state().incrementCountBy(second.id, 10);
    expect(countOf(second)).toBe(second.count);
    expect(state().advancePending).toBe(true);
  });
});

describe("jumping", () => {
  test("jumping to a finished dhikr keeps its full count", () => {
    finish(first);
    state().jumpToIndex(0);
    expect(state().currentAthkarIndex).toBe(0);
    expect(state().lastMorningIndex).toBe(0);
    expect(countOf(first)).toBe(first.count);
  });

  test("a jump outside the list changes nothing", () => {
    state().jumpToIndex(1);
    state().jumpToIndex(99);
    state().jumpToIndex(-1);
    state().jumpToIndex(1.5);
    expect(state().currentAthkarIndex).toBe(1);
  });

  test("a jump during the pause cancels the move", () => {
    tap(first);
    state().jumpToIndex(2);
    pass();
    expect(state().advancePending).toBe(false);
    expect(state().currentAthkarIndex).toBe(2);
  });

  test.each([
    ["next", () => state().moveToNext(), 1],
    ["previous", () => state().moveToPrevious(), 2],
  ])("moving to the %s dhikr during the pause cancels the move", (_name, move, index) => {
    tap(first);
    move();
    pass();
    expect(state().currentAthkarIndex).toBe(index);
  });
});

describe("going to the background", () => {
  /** Counts every item to its target at once, with no pause between. */
  const tapAll = () => {
    useAthkarStore.setState((s) => ({ settings: { ...s.settings, autoMoveToNext: false } }));
    for (const item of list) for (let i = 0; i < item.count; i += 1) tap(item);
  };

  test("marks and credits a finish whose check has not started", async () => {
    tapAll();
    // The finish's check starts 400 ms after the last tap.
    await jest.advanceTimersByTimeAsync(200);
    await state().flushCounts();
    // The app is killed here: no timer runs after the flush.
    jest.clearAllTimers();

    expect(mockMark).toHaveBeenCalledWith(TODAY, ATHKAR_TYPE.MORNING);
    expect(mockStreakDay).toHaveBeenCalledWith(TODAY);
    expect(mockMark.mock.invocationCallOrder[0]).toBeLessThan(
      mockStreakDay.mock.invocationCallOrder[0]
    );
  });

  test("writes the widgets after the mark and the credit", async () => {
    tapAll();
    await jest.advanceTimersByTimeAsync(200);
    await state().flushCounts();
    jest.clearAllTimers();

    const synced = mockSync.mock.invocationCallOrder.at(-1) ?? 0;
    expect(synced).toBeGreaterThan(mockStreakDay.mock.invocationCallOrder[0]);
  });

  test("a mark that fails is logged and the credit is still written", async () => {
    mockMark.mockRejectedValueOnce(new Error("closed"));
    tapAll();
    await jest.advanceTimersByTimeAsync(200);
    await expect(state().flushCounts()).resolves.toBeUndefined();
    jest.clearAllTimers();

    expect(mockStreakDay).toHaveBeenCalledWith(TODAY);
    expect(mockLogE).toHaveBeenCalledWith("Store", expect.any(String), new Error("closed"));
  });

  test("writes a reset made just before", async () => {
    finish(first);
    finish(second);
    finish(third);
    await jest.advanceTimersByTimeAsync(2000);
    mockMark.mockClear();
    void state().resetProgress(RESET_FINISH.GIVE_BACK);
    await state().flushCounts();
    jest.clearAllTimers();

    expect(mockResetSession).toHaveBeenCalledWith(
      TODAY,
      ATHKAR_TYPE.MORNING,
      RESET_FINISH.GIVE_BACK
    );
    // The zeroed session is not marked again after its reset.
    expect(mockMark).not.toHaveBeenCalled();
  });

  test("the finish's own timers after a return write the credit again, once each", async () => {
    mockBothDone.mockResolvedValue(true);
    tapAll();
    await jest.advanceTimersByTimeAsync(200);
    await state().flushCounts();
    // The app comes back: the finish's own timers run.
    await jest.advanceTimersByTimeAsync(5000);

    // The second write finds the day credited and changes nothing (SQL suite).
    expect(mockStreakDay.mock.calls).toEqual([[TODAY], [TODAY]]);
  });

  test("leaves an unfinished session to its own check", async () => {
    tap(first);
    await state().flushCounts();

    expect(mockMark).not.toHaveBeenCalled();
    expect(mockStreakDay).not.toHaveBeenCalled();
  });

  test("marks a finish whose check is still queued", async () => {
    void state().checkAndUpdateSessionCompletion(third.id);
    expect(mockMark).not.toHaveBeenCalled();

    await state().flushCounts();
    expect(mockMark).toHaveBeenCalledWith(TODAY, ATHKAR_TYPE.MORNING);
  });

  test("waits for a streak credit already being written", async () => {
    mockBothDone.mockResolvedValue(true);
    let land!: () => void;
    mockStreakDay.mockImplementationOnce(
      () => new Promise((resolve) => (land = () => resolve(null)))
    );
    finish(first);
    finish(second);
    finish(third);
    await jest.advanceTimersByTimeAsync(2500);
    expect(mockStreakDay).toHaveBeenCalledTimes(1);

    let flushed = false;
    const flushing = state()
      .flushCounts()
      .then(() => (flushed = true));
    await jest.advanceTimersByTimeAsync(0);
    expect(flushed).toBe(false);
    land();
    await flushing;
    expect(flushed).toBe(true);
  });

  test("writes a queued streak credit", async () => {
    mockBothDone.mockResolvedValue(true);
    finish(first);
    finish(second);
    finish(third);
    await jest.advanceTimersByTimeAsync(1500);
    expect(mockStreakDay).not.toHaveBeenCalled();

    await state().flushCounts();
    expect(mockStreakDay).toHaveBeenCalledWith(TODAY);
  });
});

describe("reset", () => {
  test("a morning reset zeroes only the morning index", async () => {
    useAthkarStore.setState({ lastMorningIndex: 2, lastEveningIndex: 4 });
    await state().resetProgress();
    expect(state().lastMorningIndex).toBe(0);
    expect(state().lastEveningIndex).toBe(4);
  });

  test("an evening reset zeroes only the evening index", async () => {
    useAthkarStore.setState({
      currentType: ATHKAR_TYPE.EVENING,
      lastMorningIndex: 2,
      lastEveningIndex: 4,
    });
    await state().resetProgress();
    expect(state().lastMorningIndex).toBe(2);
    expect(state().lastEveningIndex).toBe(0);
  });

  test("a kept finish whose read fails stays shown", async () => {
    finish(first);
    finish(second);
    finish(third);
    await jest.advanceTimersByTimeAsync(2000);
    mockSessionCompleted.mockResolvedValue(null);
    await state().resetProgress(RESET_FINISH.KEEP);
    await jest.advanceTimersByTimeAsync(1000);

    expect(state().todayCompleted.morning).toBe(true);
  });

  test("a kept finish whose check ran early is marked before the reset", async () => {
    finish(first);
    finish(second);
    finish(third);
    await jest.advanceTimersByTimeAsync(2000);
    mockMark.mockClear();
    await state().resetProgress(RESET_FINISH.KEEP);
    await jest.advanceTimersByTimeAsync(1000);

    expect(mockMark).toHaveBeenCalledWith(TODAY, ATHKAR_TYPE.MORNING);
    expect(mockMark.mock.invocationCallOrder[0]).toBeLessThan(
      mockResetSession.mock.invocationCallOrder[0]
    );
  });

  test("a finish that lands during the kept-finish read stays shown", async () => {
    finish(first);
    finish(second);
    finish(third);
    await jest.advanceTimersByTimeAsync(2000);
    mockSessionCompleted.mockImplementation(async () => {
      const { todayCompleted } = state();
      useAthkarStore.setState({ todayCompleted: { ...todayCompleted, evening: true } });
      return false;
    });
    await state().resetProgress(RESET_FINISH.KEEP);
    await jest.advanceTimersByTimeAsync(1000);

    expect(state().todayCompleted).toEqual({ morning: false, evening: true });
  });

  test("the same session finished again during the kept-finish read stays shown", async () => {
    finish(first);
    finish(second);
    finish(third);
    await jest.advanceTimersByTimeAsync(2000);
    mockSessionCompleted.mockImplementation(async () => {
      useAthkarStore.setState((s) => ({
        currentProgress: s.currentProgress.map((p) => ({
          ...p,
          currentCount: p.totalCount,
          completed: true,
        })),
      }));
      return false;
    });
    await state().resetProgress(RESET_FINISH.KEEP);
    await jest.advanceTimersByTimeAsync(1000);

    expect(state().todayCompleted.morning).toBe(true);
  });

  test("a reset before the finish shows gives the stored finish back", async () => {
    useAthkarStore.setState((s) => ({
      settings: { ...s.settings, autoMoveToNext: false },
      todayCompleted: { morning: false, evening: false },
    }));
    // The day's load reads no stored finish.
    await state().loadTodayProgress();
    for (const item of list) for (let i = 0; i < item.count; i += 1) tap(item);
    // The finish shows 400 ms after the last tap; its check runs 500 ms later.
    await jest.advanceTimersByTimeAsync(200);
    expect(state().todayCompleted.morning).toBe(false);
    await state().resetProgress();
    await jest.advanceTimersByTimeAsync(1300);

    // The check marks the stored finish before the reset lands.
    expect(mockMark.mock.invocationCallOrder[0]).toBeLessThan(
      mockResetSession.mock.invocationCallOrder[0]
    );
    expect(mockResetSession).toHaveBeenCalledWith(
      TODAY,
      ATHKAR_TYPE.MORNING,
      RESET_FINISH.GIVE_BACK
    );
    expect(state().todayCompleted.morning).toBe(false);
  });

  test.each([
    ["its finish read fails", () => mockSessionCompleted.mockResolvedValue(null)],
    ["the day's read fails", () => mockSessionItems.mockRejectedValue(new Error("closed"))],
  ])("a cold launch keeps a stored finish it could not read: %s", async (_, fail) => {
    // Every item was counted and the finish stored before the kill.
    mockSessionItems.mockImplementation(async (_date, session) =>
      session === ATHKAR_TYPE.MORNING
        ? list.map((a) => ({ thikr_id: a.id, current_count: a.count, total_count: a.count }))
        : []
    );
    useAthkarStore.setState({
      progressDay: null,
      todayCompleted: { morning: false, evening: false },
    });
    fail();
    await state().loadTodayProgress();
    expect(state().todayCompleted.morning).toBe(false);
    await state().resetProgress();
    await jest.advanceTimersByTimeAsync(1000);

    expect(mockResetSession).toHaveBeenCalledWith(TODAY, ATHKAR_TYPE.MORNING, RESET_FINISH.KEEP);
  });

  test("a reset keeps a finish that shows", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: false, evening: false } });
    mockSessionCompleted.mockResolvedValue(true);
    finish(first);
    finish(second);
    finish(third);
    await jest.advanceTimersByTimeAsync(2000);
    expect(state().todayCompleted.morning).toBe(true);
    await state().resetProgress();
    await jest.advanceTimersByTimeAsync(1000);

    expect(mockResetSession).toHaveBeenCalledWith(TODAY, ATHKAR_TYPE.MORNING, RESET_FINISH.KEEP);
    expect(state().todayCompleted.morning).toBe(true);
  });

  test("a reset the DB did not take shows the counts it still holds", async () => {
    mockSessionItems.mockImplementation(async (_date, session) =>
      session === ATHKAR_TYPE.MORNING
        ? list.map((a) => ({
            thikr_id: a.id,
            current_count: a === second ? 2 : 0,
            total_count: a.count,
          }))
        : []
    );
    mockResetSession.mockResolvedValueOnce(false);
    tap(second);
    tap(second);
    await state().resetProgress();
    expect(countOf(second)).toBe(0);

    await jest.advanceTimersByTimeAsync(1000);
    expect(countOf(second)).toBe(2);
  });

  test("a reset during the pause cancels the move and returns to the first dhikr", async () => {
    finish(first);
    finish(second);
    tap(third);
    await state().resetProgress();
    pass();
    expect(state().advancePending).toBe(false);
    expect(state().currentAthkarIndex).toBe(0);
    expect(countOf(third)).toBe(0);
  });

  test("a finished session keeps its finish unless told to give it back", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: true, evening: true } });
    mockSessionCompleted.mockResolvedValue(true);
    await state().resetProgress();
    expect(state().todayCompleted).toEqual({ morning: true, evening: true });
    await state().flushCounts();
    await jest.advanceTimersByTimeAsync(1000);
    expect(mockResetSession).toHaveBeenLastCalledWith(
      TODAY,
      ATHKAR_TYPE.MORNING,
      RESET_FINISH.KEEP
    );

    // The day's credit goes back in the DB; the streak shown follows it.
    mockStreakRow.mockResolvedValue({
      current_streak: 4,
      longest_streak: 4,
      last_streak_date: 20261115,
      is_paused: 0,
      tolerance_days: 0,
    });
    await state().resetProgress(RESET_FINISH.GIVE_BACK);
    expect(state().todayCompleted).toEqual({ morning: false, evening: true });
    await jest.advanceTimersByTimeAsync(1000);
    expect(mockResetSession).toHaveBeenLastCalledWith(
      TODAY,
      ATHKAR_TYPE.MORNING,
      RESET_FINISH.GIVE_BACK
    );
    expect(state().streak).toMatchObject({ currentStreak: 4, lastCompletedDate: "2026-11-15" });
  });

  test("a reset that keeps a finish writes the finish first", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: false, evening: true } });
    mockSessionCompleted.mockResolvedValue(true);
    finish(first);
    finish(second);
    // Reset with the last count's check still queued.
    tap(third);
    // The finish shows after 400 ms; its check is queued for 500 ms more.
    await jest.advanceTimersByTimeAsync(400);
    expect(state().todayCompleted.morning).toBe(true);
    const before = mockMark.mock.calls.length;
    await state().resetProgress(RESET_FINISH.KEEP);
    await jest.advanceTimersByTimeAsync(1000);

    // The last count's check, not a later one the list's totals queue.
    const marked = mockMark.mock.invocationCallOrder[before] ?? Infinity;
    expect(marked).toBeLessThan(mockResetSession.mock.invocationCallOrder[0]);
    expect(state().todayCompleted.morning).toBe(true);
  });

  test("a kept finish the DB never marked shows the session unfinished", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: true, evening: true } });
    await state().resetProgress(RESET_FINISH.KEEP);
    await jest.advanceTimersByTimeAsync(1000);

    expect(mockResetSession).toHaveBeenCalledWith(TODAY, ATHKAR_TYPE.MORNING, RESET_FINISH.KEEP);
    expect(state().todayCompleted).toEqual({ morning: false, evening: true });
  });
});

describe("finishing a session", () => {
  test("marks today's session finished once its last dhikr is counted", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: false, evening: false } });
    finish(first);
    finish(second);
    await jest.advanceTimersByTimeAsync(5000);
    expect(state().todayCompleted.morning).toBe(false);

    finish(third);
    await jest.advanceTimersByTimeAsync(5000);
    expect(state().todayCompleted).toEqual({ morning: true, evening: false });
  });

  test("holds the day as crediting until its streak write lands", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: false, evening: true } });
    mockBothDone.mockResolvedValue(true);
    finish(first);
    finish(second);
    finish(third);

    // Finished on screen; the credit row is still seconds away.
    await jest.advanceTimersByTimeAsync(600);
    expect(state().todayCompleted.morning).toBe(true);
    expect(mockStreakDay).not.toHaveBeenCalled();
    expect(state().streakCrediting).toBe(TODAY);

    await jest.advanceTimersByTimeAsync(5000);
    expect(mockStreakDay).toHaveBeenCalledWith(TODAY);
    expect(state().streakCrediting).toBeNull();
  });

  test("an earlier dhikr's check does not end the last one's crediting", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: false, evening: true } });
    // The DB marks the morning once a check finds every dhikr finished.
    let marked = false;
    mockMark.mockImplementation(async (_date, session) => {
      const items = state().currentProgress.filter((p) => p.athkarId.endsWith(`-${session}`));
      marked ||= items.every((p) => p.completed);
    });
    mockBothDone.mockImplementation(async () => marked);
    let landed = false;
    mockStreakDay.mockImplementation(async () => {
      landed = true;
      return null;
    });
    // A pause apart: the first dhikr's check fires before the last one's mark.
    finish(first);
    finish(second);
    finish(third);

    // Every tick until the credit lands, the day stays crediting.
    for (let t = 0; t < 6000 && !landed; t += 100) {
      expect(state().streakCrediting).toBe(TODAY);
      await jest.advanceTimersByTimeAsync(100);
    }
    expect(landed).toBe(true);
    expect(state().streakCrediting).toBeNull();
  });

  test("keeps the day crediting when its finish cannot be read", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: false, evening: true } });
    mockBothDone.mockRejectedValue(new Error("database is locked"));
    let landed = false;
    mockStreakDay.mockImplementation(async () => {
      landed = true;
      return null;
    });
    finish(first);
    finish(second);
    finish(third);

    // The streak write checks the day itself, then lets the day go.
    for (let t = 0; t < 6000 && !landed; t += 100) {
      expect(state().streakCrediting).toBe(TODAY);
      await jest.advanceTimersByTimeAsync(100);
    }
    expect(mockStreakDay).toHaveBeenCalledWith(TODAY);
    expect(state().streakCrediting).toBeNull();
  });

  test("lets the day go when the other session is not finished", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: false, evening: false } });
    mockBothDone.mockResolvedValue(false);
    finish(first);
    finish(second);
    finish(third);

    await jest.advanceTimersByTimeAsync(5000);
    expect(state().streakCrediting).toBeNull();
  });
});

describe("undoing the last count of a finished session", () => {
  // Lets the finish's checks and the streak credit run.
  const settle = () => jest.advanceTimersByTimeAsync(5000);
  const finishAll = async () => {
    list.forEach(finish);
    await settle();
  };
  const morningTaken = [{ date: TODAY, session: ATHKAR_TYPE.MORNING }];

  beforeEach(() => {
    mockWriteCount.mockImplementation(async () => true);
    mockBothDone.mockResolvedValue(true);
    mockStreakDay.mockResolvedValue({ success: true, currentStreak: 5 });
  });

  test("runs the stored take-back and shows it, widgets too", async () => {
    await finishAll();
    useAthkarStore.setState({ todayCompleted: { morning: true, evening: true } });
    mockSync.mockClear();
    mockRunPending.mockClear();
    mockRunPending.mockResolvedValueOnce(morningTaken);

    state().decrementCount(third.id, TODAY);
    await settle();

    expect(mockRunPending).toHaveBeenCalledTimes(1);
    expect(state().todayCompleted).toEqual({ morning: false, evening: true });
    expect(mockSync).toHaveBeenCalled();
  });

  test("finishing again credits the day once more", async () => {
    await finishAll();
    state().decrementCount(third.id, TODAY);
    await settle();
    tap(third);
    pass();
    await settle();

    expect(mockStreakDay).toHaveBeenCalledTimes(2);
  });

  test("keeps the finish until the undone count is written", async () => {
    await finishAll();
    useAthkarStore.setState({ todayCompleted: { morning: true, evening: true } });
    const undone = (id: string, count: number) => id === third.id && count === third.count - 1;
    mockWriteCount.mockImplementation(async (_, id, count) => !undone(id, count));
    mockRunPending.mockClear();

    state().decrementCount(third.id, TODAY);
    await settle();
    expect(mockRunPending).not.toHaveBeenCalled();
    expect(state().todayCompleted.morning).toBe(true);

    mockWriteCount.mockImplementation(async () => true);
    mockRunPending.mockResolvedValueOnce(morningTaken);
    await state().flushCounts();
    await settle();
    expect(mockWriteCount).toHaveBeenLastCalledWith(TODAY, third.id, third.count - 1, third.count);
    expect(mockRunPending).toHaveBeenCalledTimes(1);
    expect(state().todayCompleted.morning).toBe(false);
  });

  test("keeps the finish and tries again when taking it back fails", async () => {
    await finishAll();
    useAthkarStore.setState({ todayCompleted: { morning: true, evening: true } });
    mockRunPending.mockClear();
    mockRunPending.mockResolvedValueOnce(null).mockResolvedValueOnce(morningTaken);

    state().decrementCount(third.id, TODAY);
    await settle();
    expect(mockRunPending).toHaveBeenCalledTimes(1);
    expect(state().todayCompleted.morning).toBe(true);

    await state().flushCounts();
    await settle();
    expect(mockRunPending).toHaveBeenCalledTimes(2);
    expect(state().todayCompleted.morning).toBe(false);
  });

  test("a take-back for another day leaves today's finish shown", async () => {
    await finishAll();
    useAthkarStore.setState({ todayCompleted: { morning: true, evening: true } });
    mockSessionCompleted.mockResolvedValue(true);
    mockRunPending.mockResolvedValueOnce([{ date: TODAY - 1, session: ATHKAR_TYPE.MORNING }]);

    state().decrementCount(third.id, TODAY);
    await settle();
    expect(state().todayCompleted).toEqual({ morning: true, evening: true });
  });

  test("a take-back left by a killed app runs before the day loads", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: true, evening: true } });
    mockRunPending.mockResolvedValueOnce(morningTaken);
    mockSync.mockClear();

    await state().loadTodayProgress();

    const [ran] = mockRunPending.mock.invocationCallOrder;
    expect(mockSessionCompleted).toHaveBeenCalledTimes(2);
    expect(ran).toBeLessThan(Math.min(...mockSessionCompleted.mock.invocationCallOrder));
    expect(state().todayCompleted.morning).toBe(false);
    expect(mockSync).toHaveBeenCalled();
  });

  test("an undo before the finish is marked clears the finish shown", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: false, evening: true } });
    list.forEach(finish);
    expect(state().todayCompleted.morning).toBe(true);

    state().decrementCount(third.id, TODAY);
    await settle();
    expect(mockRunPending).toHaveBeenCalled();
    expect(state().todayCompleted).toEqual({ morning: false, evening: true });
  });

  test("an undo inside a session takes back nothing", async () => {
    finish(first);
    mockRunPending.mockClear();
    state().decrementCount(first.id);
    await settle();

    expect(mockRunPending).not.toHaveBeenCalled();
  });

  test("an undo made before the day turned does nothing on the new day", async () => {
    await finishAll();
    goToDay(TOMORROW);
    mockRunPending.mockClear();
    state().decrementCount(third.id, TODAY);
    await settle();

    expect(mockWriteCount).not.toHaveBeenCalledWith(TOMORROW, third.id, 0, third.count);
    expect(mockWriteCount).not.toHaveBeenCalledWith(TODAY, third.id, 0, third.count);
  });
});

describe("count writes", () => {
  test("a count is written with its day and its target", async () => {
    tap(second);
    await state().flushCounts();
    expect(mockWriteCount.mock.calls).toEqual([[TODAY, second.id, 1, second.count]]);
  });

  test("leaving writes the pending count at once and refreshes the widget", async () => {
    tap(second);
    tap(second);
    expect(mockWriteCount).not.toHaveBeenCalled();
    await state().flushCounts();
    expect(mockWriteCount).toHaveBeenCalledTimes(1);
    expect(mockWriteCount).toHaveBeenLastCalledWith(TODAY, second.id, 2, second.count);
    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  test("leaving with nothing pending writes nothing", async () => {
    await state().flushCounts();
    expect(mockWriteCount).not.toHaveBeenCalled();
    expect(mockSync).not.toHaveBeenCalled();
  });
});

describe("the day changes during a session", () => {
  const settle = () => jest.advanceTimersByTimeAsync(0);

  test("a tap after midnight counts on the new day from zero", async () => {
    tap(second);
    tap(second);
    goToDay(TOMORROW);
    tap(second);
    await settle();
    expect(state().progressDay).toBe(TOMORROW);
    expect(countOf(second)).toBe(1);
    await state().flushCounts();
    expect(mockWriteCount).toHaveBeenLastCalledWith(TOMORROW, second.id, 1, second.count);
  });

  test("the old day's pending count is written before the new day loads", async () => {
    tap(second);
    tap(second);
    goToDay(TOMORROW);
    mockSessionItems.mockImplementationOnce(async () => {
      expect(mockWriteCount.mock.calls).toEqual([[TODAY, second.id, 2, second.count]]);
      return [];
    });
    tap(second);
    await settle();
    expect(mockSessionItems).toHaveBeenCalledWith(TOMORROW, ATHKAR_TYPE.MORNING);
    expect.assertions(2);
  });

  test("taps that arrive while the new day loads all count on it", async () => {
    goToDay(TOMORROW);
    tap(second);
    tap(second);
    await settle();
    expect(countOf(second)).toBe(2);
    expect(mockSessionItems).toHaveBeenCalledTimes(2);
  });

  test("undo after midnight does not carry the old count over", async () => {
    tap(second);
    tap(second);
    goToDay(TOMORROW);
    state().decrementCount(second.id);
    await settle();
    expect(countOf(second)).toBe(0);
    await state().flushCounts();
    expect(mockWriteCount).toHaveBeenLastCalledWith(TOMORROW, second.id, 0, second.count);
  });

  test("the audio count after midnight is written on the new day", async () => {
    goToDay(TOMORROW);
    state().incrementCount(second.id, true);
    await settle();
    await state().flushCounts();
    expect(mockWriteCount.mock.calls).toEqual([[TOMORROW, second.id, 1, second.count]]);
  });

  test("a reset after a failed new-day load keeps an unread finish", async () => {
    // The old day read no stored morning finish.
    useAthkarStore.setState({
      todayCompleted: { morning: false, evening: false },
      finishRead: { morning: true, evening: true },
    });
    goToDay(TOMORROW);
    mockInitDB.mockRejectedValueOnce(new Error("locked"));
    tap(second);
    await settle();
    expect(state().progressDay).toBeNull();
    await state().resetProgress();
    await jest.advanceTimersByTimeAsync(1000);

    expect(mockResetSession).toHaveBeenCalledWith(TOMORROW, ATHKAR_TYPE.MORNING, RESET_FINISH.KEEP);
  });

  test("a tap is dropped when the new day cannot load", async () => {
    goToDay(TOMORROW);
    mockSessionItems.mockRejectedValue(new Error("locked"));
    tap(second);
    await settle();
    await state().flushCounts();
    expect(mockWriteCount).not.toHaveBeenCalled();
  });
});

/** A DB that keeps each written count under its day and reads it back. */
const useStoredCounts = () => {
  const stored = new Map<string, number>();
  mockWriteCount.mockImplementation(async (date, id, count) => {
    stored.set(`${date}:${id}`, count);
    return true;
  });
  mockSessionItems.mockImplementation(async (date, session) =>
    session === ATHKAR_TYPE.MORNING
      ? list.map((a) => ({
          thikr_id: a.id,
          current_count: stored.get(`${date}:${a.id}`) ?? 0,
          total_count: a.count,
        }))
      : []
  );
};

describe("reloading the day's counts", () => {
  beforeEach(useStoredCounts);

  test.each([
    ["the day shown keeps it", TODAY, true],
    ["another day's finish is not carried", 20261115, false],
  ])("a completion read that fails leaves the finish as shown: %s", async (_, day, kept) => {
    useAthkarStore.setState({
      progressDay: day,
      todayCompleted: { morning: true, evening: false },
    });
    mockSessionCompleted.mockResolvedValue(null);
    await state().loadTodayProgress();

    expect(state().todayCompleted).toEqual({ morning: kept, evening: false });
  });

  test("a finish taken back at load shows unfinished when its read fails", async () => {
    useAthkarStore.setState({ todayCompleted: { morning: true, evening: false } });
    mockRunPending.mockResolvedValue([{ date: TODAY, session: ATHKAR_TYPE.MORNING }]);
    mockSessionCompleted.mockResolvedValue(null);
    await state().loadTodayProgress();

    expect(state().todayCompleted.morning).toBe(false);
  });

  test("a reload keeps a count not yet written", async () => {
    tap(second);
    tap(second);
    await state().loadTodayProgress();
    expect(countOf(second)).toBe(2);
  });

  test("a count that arrives while the reload reads is kept", async () => {
    const read = mockSessionItems.getMockImplementation();
    mockSessionItems.mockImplementationOnce(async (date, session) => {
      tap(second);
      return (await read?.(date, session)) ?? [];
    });
    await state().loadTodayProgress();
    expect(countOf(second)).toBe(1);
  });

  test("a count that arrives after the rows are read is kept", async () => {
    mockSessionCompleted.mockImplementationOnce(async () => {
      tap(second);
      return false;
    });
    await state().loadTodayProgress();
    expect(countOf(second)).toBe(1);
  });

  test("a count written while the reload reads is kept", async () => {
    const read = mockSessionItems.getMockImplementation();
    mockSessionItems.mockImplementationOnce(async (date, session) => {
      const rows = (await read?.(date, session)) ?? [];
      tap(second);
      await jest.advanceTimersByTimeAsync(COUNT_WRITE_DELAY_MS);
      return rows;
    });
    await state().loadTodayProgress();
    expect(countOf(second)).toBe(1);
  });

  test("a reload waits for a write already under way", async () => {
    const write = mockWriteCount.getMockImplementation();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockWriteCount.mockImplementationOnce(async (...args) => {
      await held;
      return (await write?.(...args)) ?? true;
    });
    tap(second);
    tap(third);
    await jest.advanceTimersByTimeAsync(COUNT_WRITE_DELAY_MS);
    const reload = state().loadTodayProgress();
    release();
    await reload;
    expect(countOf(third)).toBe(1);
  });

  test("a count the DB did not take stays, and the next write sends it", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockWriteCount.mockResolvedValueOnce(false);
    tap(second);
    await state().loadTodayProgress();
    expect(countOf(second)).toBe(1);

    await state().flushCounts();
    expect(mockWriteCount).toHaveBeenLastCalledWith(TODAY, second.id, 1, second.count);
  });
});

describe("the day changes with no tap", () => {
  beforeEach(useStoredCounts);

  test("the old day's counts are written under it, then the new day shows", async () => {
    tap(second);
    tap(second);
    goToDay(TOMORROW);
    await state().syncDay();
    expect(mockWriteCount.mock.calls).toEqual([[TODAY, second.id, 2, second.count]]);
    expect(state().progressDay).toBe(TOMORROW);
    expect(countOf(second)).toBe(0);
  });

  test("a count the old day could not write is sent beside the new day's", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    tap(second);
    mockWriteCount.mockResolvedValueOnce(false);
    goToDay(TOMORROW);
    await state().syncDay();
    mockWriteCount.mockClear();

    tap(second);
    await state().flushCounts();
    expect(mockWriteCount.mock.calls).toEqual(
      expect.arrayContaining([
        [TODAY, second.id, 1, second.count],
        [TOMORROW, second.id, 1, second.count],
      ])
    );
  });

  test("the same day reads and writes nothing", async () => {
    tap(second);
    await state().syncDay();
    expect(mockSessionItems).not.toHaveBeenCalled();
    expect(mockWriteCount).not.toHaveBeenCalled();
    expect(countOf(second)).toBe(1);
  });

  test("a new day that cannot load leaves no counts and writes none under it", async () => {
    tap(second);
    goToDay(TOMORROW);
    mockSessionItems.mockRejectedValue(new Error("locked"));
    await state().syncDay();
    expect(state().progressDay).toBeNull();
    expect(state().currentProgress).toEqual([]);
    tap(second);
    await state().flushCounts();
    expect(mockWriteCount.mock.calls).toEqual([[TODAY, second.id, 1, second.count]]);
  });

  test("a tap during the load counts once, on one load", async () => {
    goToDay(TOMORROW);
    const synced = state().syncDay();
    tap(second);
    await synced;
    await jest.advanceTimersByTimeAsync(0);
    expect(countOf(second)).toBe(1);
    // One read per period.
    expect(mockSessionItems).toHaveBeenCalledTimes(2);
  });

  test("the new day opens on its first dhikr", async () => {
    finish(first);
    finish(second);
    expect(state().lastMorningIndex).toBe(2);
    goToDay(TOMORROW);
    await state().syncDay();
    expect(state().currentAthkarIndex).toBe(0);
    expect(state().lastMorningIndex).toBe(0);
  });
});

/** A Makkah day: Fajr at 05:13 and Asr at 15:15. */
const makkahDay = (date: string): DayPrayerTimes => ({
  date: Number(date.replaceAll("-", "")),
  timezone: "Asia/Riyadh",
  timings: {
    fajr: `${date}T05:13:00+03:00`,
    dhuhr: `${date}T11:50:00+03:00`,
    asr: `${date}T15:15:00+03:00`,
    maghrib: `${date}T17:35:00+03:00`,
    isha: `${date}T19:05:00+03:00`,
  },
  otherTimings: {} as DayPrayerTimes["otherTimings"],
});

// A period belongs to the day whose Fajr or Asr opened it.
describe("the day of the period, not the calendar", () => {
  const at = (iso: string) => jest.setSystemTime(new Date(`${iso}+03:00`));
  const timesOn = (yesterday: string, today: string, tomorrow: string) =>
    usePrayerTimesStore.setState({
      yesterdayTimings: makkahDay(yesterday),
      todayTimings: makkahDay(today),
      tomorrowTimings: makkahDay(tomorrow),
    });

  beforeEach(() => {
    useStoredCounts();
    timesOn("2026-11-15", "2026-11-16", "2026-11-17");
  });

  test("counts made at 21:00 still show at 01:00", async () => {
    at("2026-11-16T21:00:00");
    finish(first);
    finish(second);
    await state().flushCounts();

    at("2026-11-17T01:00:00");
    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    await state().syncDay();
    await state().loadTodayProgress();

    expect(state().progressDay).toBe(TODAY);
    expect(countOf(first)).toBe(first.count);
    expect(countOf(second)).toBe(second.count);
    expect(mockSessionItems).toHaveBeenCalledWith(TODAY, ATHKAR_TYPE.MORNING);
    expect(mockSessionItems).not.toHaveBeenCalledWith(TOMORROW, expect.anything());
  });

  test("the session done at 21:00 shows done at 01:00", async () => {
    mockSessionCompleted.mockImplementation(
      async (date, session) => date === TODAY && session === ATHKAR_TYPE.EVENING
    );
    at("2026-11-17T01:00:00");
    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    await state().loadTodayProgress();

    expect(state().todayCompleted.evening).toBe(true);
  });

  test("a count made at 01:00 is written under the day before", async () => {
    at("2026-11-17T01:00:00");
    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    tap(second);
    await state().flushCounts();

    expect(mockWriteCount.mock.calls).toEqual([[TODAY, second.id, 1, second.count]]);
  });

  test("the next day starts at its Fajr", async () => {
    at("2026-11-17T05:13:00");
    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    await state().syncDay();

    expect(state().progressDay).toBe(TOMORROW);
  });

  test("finishing both at 01:00 keeps the streak of the day before", async () => {
    mockBothDone.mockResolvedValue(true);
    at("2026-11-17T01:00:00");
    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    finish(third);
    await jest.advanceTimersByTimeAsync(5000);

    expect(mockBothDone).toHaveBeenCalledWith(TODAY);
    expect(mockStreakDay).toHaveBeenCalledWith(TODAY);
  });

  test("opening the app at 01:00 waits for the stored times to judge the day", async () => {
    at("2026-11-17T01:00:00");
    usePrayerTimesStore.setState({
      yesterdayTimings: null,
      todayTimings: null,
      tomorrowTimings: null,
    });
    mockTimesHydrated = false;
    const started = state().initializeStore();
    await jest.advanceTimersByTimeAsync(100);
    expect(mockValidate).not.toHaveBeenCalled();

    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    mockTimesHydrated = true;
    mockTimesHydration.forEach((done) => done());
    await started;

    expect(mockValidate).toHaveBeenCalledWith(TODAY);
    expect(mockValidate).not.toHaveBeenCalledWith(TOMORROW);
  });

  test("a take-back stored before a kill runs before the streak is judged", async () => {
    at("2026-11-16T12:00:00");
    timesOn("2026-11-15", "2026-11-16", "2026-11-17");
    await state().initializeStore();

    expect(mockValidate).toHaveBeenCalledWith(TODAY);
    expect(mockRunPending.mock.invocationCallOrder[0]).toBeLessThan(
      mockValidate.mock.invocationCallOrder[0]
    );
  });

  test("a stored take-back that fails at start leaves the streak unjudged", async () => {
    at("2026-11-16T12:00:00");
    timesOn("2026-11-15", "2026-11-16", "2026-11-17");
    mockRunPending.mockResolvedValue(null);
    await state().initializeStore();

    expect(mockRunPending).toHaveBeenCalled();
    expect(mockValidate).not.toHaveBeenCalled();
  });

  test("the Athkar tab runs stored take-backs before it judges the streak", async () => {
    at("2026-11-16T12:00:00");
    timesOn("2026-11-15", "2026-11-16", "2026-11-17");
    mockRunPending.mockResolvedValueOnce(null);
    await state().validateDailyStreak();
    expect(mockValidate).not.toHaveBeenCalled();

    await state().validateDailyStreak();
    expect(mockValidate).toHaveBeenCalledWith(TODAY);
    expect(mockRunPending.mock.invocationCallOrder[1]).toBeLessThan(
      mockValidate.mock.invocationCallOrder[0]
    );
  });

  test("stored times that never load leave the streak unjudged at start", async () => {
    at("2026-11-17T01:00:00");
    mockTimesHydrated = false;
    const started = state().initializeStore();
    await jest.advanceTimersByTimeAsync(6000);
    await started;

    expect(mockValidate).not.toHaveBeenCalled();
  });

  test("the streak check on the Athkar tab waits for the stored times", async () => {
    at("2026-11-17T01:00:00");
    usePrayerTimesStore.setState({
      yesterdayTimings: null,
      todayTimings: null,
      tomorrowTimings: null,
    });
    mockTimesHydrated = false;
    const checked = state().validateDailyStreak();
    await jest.advanceTimersByTimeAsync(100);
    expect(mockValidate).not.toHaveBeenCalled();

    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    mockTimesHydrated = true;
    mockTimesHydration.forEach((done) => done());
    await checked;

    expect(mockValidate).toHaveBeenCalledWith(TODAY);
  });

  test("the streak check on the Athkar tab is skipped when times never load", async () => {
    at("2026-11-17T01:00:00");
    mockTimesHydrated = false;
    const checked = state().validateDailyStreak();
    await jest.advanceTimersByTimeAsync(6000);
    await checked;

    expect(mockValidate).not.toHaveBeenCalled();
  });

  test("a reset after Fajr on a held evening zeroes the evening's own day", async () => {
    useAthkarStore.setState({ currentType: ATHKAR_TYPE.EVENING });
    at("2026-11-17T06:00:00");
    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    await state().resetProgress();
    await jest.advanceTimersByTimeAsync(1000);

    // The evening's stored finish was never read: whatever it is, it is kept.
    expect(mockResetSession).toHaveBeenCalledWith(TODAY, ATHKAR_TYPE.EVENING, RESET_FINISH.KEEP);
    expect(mockResetSession).not.toHaveBeenCalledWith(
      TOMORROW,
      expect.anything(),
      expect.anything()
    );
  });

  test("a list change after Fajr on a held evening updates the evening's own day", async () => {
    at("2026-11-17T06:00:00");
    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    await state().updateAthkarLists(list, []);
    await jest.advanceTimersByTimeAsync(1000);

    expect(mockTotals).toHaveBeenCalledWith(TODAY);
    expect(mockTotals).not.toHaveBeenCalledWith(TOMORROW);
  });

  test("opening the app at 01:00 does not judge the evening missed yet", async () => {
    at("2026-11-17T01:00:00");
    timesOn("2026-11-16", "2026-11-17", "2026-11-18");
    await state().validateDailyStreak();

    expect(mockValidate).toHaveBeenCalledWith(TODAY);
  });

  // The calendar day and the period's day agree between Fajr and midnight.
  test("an update during the day keeps that day's counts and place", async () => {
    at("2026-11-16T10:00:00");
    tap(second);
    await state().flushCounts();
    useAthkarStore.setState({ lastMorningIndex: 1 });

    await state().syncDay();
    await state().loadTodayProgress();

    expect(state().progressDay).toBe(TODAY);
    expect(countOf(second)).toBe(1);
    expect(state().lastMorningIndex).toBe(1);
  });
});

describe("the Focus hint", () => {
  test("is seen once marked, and the mark is stored", () => {
    useAthkarStore.setState({ focusHintSeen: false });
    const stored = () =>
      useAthkarStore.persist.getOptions().partialize?.(useAthkarStore.getState());
    expect(stored()).toMatchObject({ focusHintSeen: false });
    useAthkarStore.getState().markFocusHintSeen();
    expect(stored()).toMatchObject({ focusHintSeen: true });
  });
});

describe("a stored take-back that does not run", () => {
  test.each([
    ["at launch", () => state().initializeStore()],
    ["on the way back", () => state().validateDailyStreak()],
  ])("leaves a trace %s", async (_, judge) => {
    mockRunPending.mockResolvedValue(null);
    await judge();

    expect(mockValidate).not.toHaveBeenCalled();
    expect(mockLogW).toHaveBeenCalledWith("Store", expect.stringContaining("take-back"));
  });
});
