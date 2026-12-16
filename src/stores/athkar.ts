import { create } from "zustand";
import { persist, createJSONStorage, devtools } from "zustand/middleware";
import { seededStoreStorage } from "@/screenshot-mode/shotStorage";

// Types
import {
  Athkar,
  AthkarActions,
  AthkarProgress,
  AthkarSessionType,
  AthkarState,
} from "@/types/athkar";
import { PLAYER_STATE } from "@/types/athkar-audio";

// Constants
import {
  ATHKAR_SESSIONS,
  ATHKAR_TYPE,
  DEFAULT_ATHKAR_GROUP_ORDER,
  isAthkarGroupOrder,
} from "@/constants/Athkar";
import { isAthkarLookId } from "@/constants/AthkarLook";
import { COUNT_WRITE_DELAY_MS } from "@/constants/AthkarSession";

// Services
import { AthkarDB, type TakenBack } from "@/services/athkar-db";
import { RESET_FINISH, type ResetFinish } from "@/enums/athkar";

// Stores

// Utils
import { dateIntToString } from "@/utils/athkar";
import { athkarTimesLoaded, currentAthkarDay } from "@/utils/athkarPeriod";
import {
  audioOwnsCount,
  createAdvance,
  nextOpenIndex,
  toCounts,
  toSessionItems,
} from "@/utils/athkarSession";
import { asError } from "@/utils/asError";
import { createDebouncedQueue } from "@/utils/debounce";
import { AppLogger } from "@/utils/appLogger";
import { ATHKAR_STORE_KEY } from "@/constants/DB";
import { reportFailedRead } from "@/utils/persistRead";
import { reloadAthkarWidgets } from "expo-widget";

const log = AppLogger.create("athkar");

type AthkarStore = AthkarState & AthkarActions;

// Resolved at call time so the snapshot module's own imports stay off this store's
// import graph. Fire-and-forget — the snapshot must never block a store action.
// require, not import(): a dynamic import throws inside the Jest VM, which has no
// ES-module loader, so the wiring below would be untestable.
const syncWidgetSnapshot = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const m = require("@/services/widgetSnapshot") as typeof import("@/services/widgetSnapshot");
  void m.syncWidgetSnapshot();
  // iOS widgets read the database, not the snapshot; a no-op on Android.
  reloadAthkarWidgets();
};

// Debounced DB update queue - keeps existing pattern for DB lock prevention
const debouncedDBUpdate = createDebouncedQueue(
  async (dateInt: number, thikrId: string, count: number, target: number) => {
    const written = await AthkarDB.updateAthkarCount(dateInt, thikrId, count, target);
    if (!written) throw new Error(`count of ${thikrId} not written`);
  },
  COUNT_WRITE_DELAY_MS,
  { retainFailed: true }
);

// Moves with every queued count write; a reload reads again when it moved.
let countRevision = 0;

// Debounced session completion check
const debouncedSessionCheck = createDebouncedQueue(
  async (dateInt: number, session: AthkarSessionType) => {
    await AthkarDB.checkAndMarkSessionComplete(dateInt, session);
    syncWidgetSnapshot();
  },
  500 // 500ms delay
);

// Debounced streak update
const debouncedStreakUpdate = createDebouncedQueue(
  async (dateInt: number) => {
    try {
      await AthkarDB.updateStreakForDay(dateInt);
    } finally {
      creditLanded(dateInt);
    }
  },
  1000 // 1s delay
);

// The finish that last set streakCrediting. Its own check, or the day's
// streak write, clears the field; earlier finishes' checks leave it.
let creditingFinish = 0;

// Settings reads a day still crediting as credited, until this clears it.
const creditLanded = (dateInt: number) => {
  if (useAthkarStore.getState().streakCrediting === dateInt) {
    useAthkarStore.setState({ streakCrediting: null });
  }
};

// Debounced cleanup operations
const debouncedCleanup = createDebouncedQueue(
  async (daysToKeep: number) => {
    await AthkarDB.cleanOldData(daysToKeep);
  },
  2000 // 2s delay
);

// Debounced total count updates (for shortVersion changes)
const debouncedTotalCountUpdate = createDebouncedQueue(
  async (
    dateInt: number,
    morningList: { order: number; count: number }[],
    eveningList: { order: number; count: number }[]
  ) => {
    await AthkarDB.updateTotalCounts(dateInt, morningList, eveningList);
    syncWidgetSnapshot();
  },
  800 // 800ms delay
);

/** Shows a session finished only when the DB holds its finish. */
const showStoredFinish = async (dateInt: number, session: AthkarSessionType) => {
  const { progressDay, todayCompleted } = useAthkarStore.getState();
  if (dateInt !== progressDay || !todayCompleted[session]) return;
  // A read that fails keeps the finish shown.
  if ((await AthkarDB.isSessionCompleted(dateInt, session)) !== false) return;
  // A finish can land during the read: write against the state as it is now.
  useAthkarStore.setState((state) => {
    if (dateInt !== state.progressDay) return {};
    const finishRead = { ...state.finishRead, [session]: true };
    return state.todayCompleted[session] && !sessionFinished(state.currentProgress, session)
      ? { finishRead, todayCompleted: { ...state.todayCompleted, [session]: false } }
      : { finishRead };
  });
};

// Debounced session reset
const debouncedSessionReset = createDebouncedQueue(
  async (dateInt: number, session: AthkarSessionType, finish: ResetFinish) => {
    // The finish shown is marked before the reset keeps or gives it back.
    await debouncedDBUpdate.flush();
    await debouncedSessionCheck.flush();
    // A finish shown whose own check ran before its counts landed.
    if (finish === RESET_FINISH.KEEP && useAthkarStore.getState().todayCompleted[session]) {
      await AthkarDB.checkAndMarkSessionComplete(dateInt, session);
    }
    if (!(await AthkarDB.resetSessionCounts(dateInt, session, finish))) {
      // A reset the DB did not take shows the counts it still holds.
      log.e("Store", `the ${session} reset was not written`);
      const store = useAthkarStore.getState();
      if (dateInt === store.progressDay) await store.loadTodayProgress();
      return;
    }
    if (finish === RESET_FINISH.KEEP) await showStoredFinish(dateInt, session);
    // A give-back can move the streak; its reload syncs the widgets too.
    if (finish === RESET_FINISH.GIVE_BACK) {
      await useAthkarStore.getState().reloadStreakFromDB();
    } else {
      syncWidgetSnapshot();
    }
  },
  300 // 300ms delay
);

const listOf = (state: AthkarState, type: AthkarSessionType) =>
  type === ATHKAR_TYPE.MORNING ? state.morningAthkarList : state.eveningAthkarList;

/** A place in a period's list, kept as that period's last place too. */
const placeAt = (type: AthkarSessionType, index: number): Partial<AthkarState> => ({
  currentAthkarIndex: index,
  ...(type === ATHKAR_TYPE.MORNING ? { lastMorningIndex: index } : { lastEveningIndex: index }),
});

// Every action that changes the place cancels it.
const advance = createAdvance();

// The evening after midnight still belongs to the day whose Asr opened it.
const today = () => currentAthkarDay();

/** Queues a count write under the day the counts in memory belong to. */
const queueCountWrite = (state: AthkarState, athkarId: string) => {
  const item = state.currentProgress.find((p) => p.athkarId === athkarId);
  if (!item) return;
  countRevision += 1;
  const day = state.progressDay ?? today();
  // Keyed by day too: a count replaces only its own day's.
  debouncedDBUpdate.add(`${day}:${athkarId}`, day, athkarId, item.currentCount, item.totalCount);
};

type Get = () => AthkarStore;
type Set = (partial: Partial<AthkarState>) => void;

/** Logs an undo that could not finish; the queue keeps it to try again. */
const failed = (reason: string) => {
  const error = new Error(reason);
  log.e("Store", "undo of a finish failed", error);
  return error;
};

const sessionOf = (athkarId: string): AthkarSessionType =>
  athkarId.includes(`-${ATHKAR_TYPE.MORNING}`) ? ATHKAR_TYPE.MORNING : ATHKAR_TYPE.EVENING;

/** Whether every item of a session is counted to its target. */
export const sessionFinished = (progress: AthkarProgress[], session: AthkarSessionType) => {
  const items = progress.filter((p) => sessionOf(p.athkarId) === session);
  return items.length > 0 && items.every((p) => p.completed);
};

const NONE_FINISHED = { morning: false, evening: false } as const;

/** Shows what the stored take-backs undid: today's finishes, the streak, widgets. */
const applyTakenBack = async (taken: TakenBack[], get: Get, set: Set) => {
  if (taken.length === 0) return;
  const { progressDay, todayCompleted, finishRead } = get();
  const own: Partial<Record<AthkarSessionType, boolean>> = {};
  const read: Partial<Record<AthkarSessionType, boolean>> = {};
  taken
    .filter((t) => t.date === progressDay)
    .forEach((t) => {
      own[t.session] = false;
      read[t.session] = true;
    });
  set({
    todayCompleted: { ...todayCompleted, ...own },
    finishRead: { ...finishRead, ...read },
  });
  // Reloads the widgets too.
  await get().reloadStreakFromDB();
};

/**
 * Takes back a finished session. The undone count stores the take-back with
 * it, so one that fails here runs again on the next flush or launch.
 */
const debouncedUncredit = createDebouncedQueue(
  async (day: number, session: AthkarSessionType, get: Get, set: Set) => {
    // What the finish queued lands first, so nothing credits it again after.
    await debouncedDBUpdate.flush();
    await debouncedSessionCheck.flush();
    await debouncedStreakUpdate.flush();
    const unwritten = debouncedDBUpdate
      .pending()
      .some(([d, id]) => d === day && sessionOf(id) === session);
    // The stored count is still the finished one: the credit stays with it.
    if (unwritten) throw failed("the undone count is not written yet");
    const taken = await AthkarDB.runPendingTakebacks();
    if (!taken) throw failed("the finish was not taken back");
    await applyTakenBack(taken, get, set);
    // An undo before the finish was marked leaves nothing to take back.
    await showStoredFinish(day, session);
  },
  0,
  { retainFailed: true }
);

/** Holds the finished dhikr for the pause, then opens the next unfinished one. */
const startAdvance = (get: Get, set: Set, athkarId: string) => {
  const state = get();
  if (!state.settings.autoMoveToNext) return;
  const type = state.currentType;
  const from = listOf(state, type).findIndex((a) => a.id === athkarId);
  if (from === -1) return;

  set({ advancePending: true });
  advance.start(() => {
    const now = get();
    const next = nextOpenIndex(
      toSessionItems(listOf(now, type), now.settings.groupOrder),
      toCounts(now.currentProgress),
      from
    );
    if (next === null) return set({ advancePending: false });
    set({
      ...placeAt(type, next),
      advancePending: false,
      advanceArrivals: get().advanceArrivals + 1,
    });
  });
};

// One load of the new day serves every caller that arrives while it runs.
let dayLoad: Promise<void> | null = null;

/**
 * Null when the counts in memory are today's or none are loaded. Otherwise the old
 * day's pending writes land and the new day loads; a failed load leaves no day loaded.
 */
const loadNewDay = (get: Get, set: Set): Promise<void> | null => {
  const { progressDay } = get();
  if (progressDay === null || progressDay === today()) return null;

  dayLoad ??= (async () => {
    advance.cancel();
    set({ advancePending: false });
    // A finish still queued is credited to the old day, or its run would break.
    const { currentProgress } = get();
    if (ATHKAR_SESSIONS.some((s) => sessionFinished(currentProgress, s))) await get().flushCounts();
    await get().initializeTodayData();
    // A missed day breaks the run; a tap held for the new day does not wait for it.
    void get().validateDailyStreak();
  })()
    .catch((error: unknown) => {
      log.e("Store", "the new day did not load", asError(error));
      // The old day's finishes and reads say nothing about the new day.
      set({
        currentProgress: [],
        progressDay: null,
        todayCompleted: NONE_FINISHED,
        finishRead: NONE_FINISHED,
      });
    })
    .finally(() => {
      dayLoad = null;
    });
  return dayLoad;
};

/**
 * True when the counts in memory belong to another day: `count` runs once the new
 * day has loaded, and is dropped when the load fails.
 */
const deferToNewDay = (get: Get, set: Set, count: () => void) => {
  const load = loadNewDay(get, set);
  if (load === null) return false;
  void load.then(() => {
    if (get().progressDay === today()) count();
  });
  return true;
};

export const useAthkarStore = create<AthkarStore>()(
  devtools(
    persist(
      (set, get) => ({
        // Initial State
        morningAthkarList: [],
        eveningAthkarList: [],
        currentProgress: [],
        streak: {
          currentStreak: 0,
          longestStreak: 0,
          lastCompletedDate: null,
          isPaused: false,
          toleranceDays: 0,
        },
        currentAthkarIndex: 0,
        advancePending: false,
        advanceArrivals: 0,
        progressDay: null,
        currentType: ATHKAR_TYPE.MORNING,
        todayCompleted: {
          morning: false,
          evening: false,
        },
        finishRead: NONE_FINISHED,
        settings: {
          autoMoveToNext: true,
          showStreak: true,
          showTranslation: true,
          look: null,
          groupOrder: DEFAULT_ATHKAR_GROUP_ORDER,
        },
        shortVersion: false,
        focusHintSeen: false,
        lastMorningIndex: 0,
        lastEveningIndex: 0,

        // Audio playback state (sole writer: player singleton)
        playerState: "idle",
        loadingAthkarId: null,
        smartPausing: false,
        currentAthkarId: null,
        currentThikrId: null,
        repeatProgress: { current: 0, total: 0 },
        sessionProgress: { current: 0, total: 0 },
        groupProgress: null,
        streakCrediting: null,

        // Initialize DB and load data
        initializeStore: async () => {
          try {
            await AthkarDB.initialize();
            // The day comes from the stored times: before they load, the clock
            // would put the night under the next day and break the streak.
            // Times that never load leave the check to validateDailyStreak.
            if (await athkarTimesLoaded()) {
              // A stored take-back first, or it could revive a broken streak.
              // One that fails leaves the streak to be judged after it runs.
              if (await AthkarDB.runPendingTakebacks()) {
                await AthkarDB.validateStreakForToday(currentAthkarDay());
              } else {
                log.w("Store", "the streak waits for a stored take-back that did not run");
              }
            }

            // The streak as stored, judged once the stored take-backs ran.
            const streakData = await AthkarDB.getStreakData();
            if (streakData) {
              set({
                streak: {
                  currentStreak: streakData.current_streak,
                  longestStreak: streakData.longest_streak,
                  lastCompletedDate: streakData.last_streak_date
                    ? dateIntToString(streakData.last_streak_date)
                    : null,
                  isPaused: streakData.is_paused === 1,
                  toleranceDays: streakData.tolerance_days,
                },
              });
            }

            // Auto-initialize today's data and load progress
            await get().initializeTodayData();

            // Clean up old data
            await get().cleanUpOldData();
          } catch (error) {
            log.e(
              "Store",
              "store initialization failed",
              error instanceof Error ? error : undefined
            );
          }
        },

        // Auto-initialize today's data if needed
        initializeTodayData: async () => {
          // Ensure DB tables exist before any queries — prevents race where
          // component effects query before onRehydrateStorage finishes table creation
          await AthkarDB.initialize();

          const todayInt = currentAthkarDay();
          const state = get();

          // Process morning and evening lists separately
          const morningList = state.morningAthkarList.map((a) => ({
            id: a.id,
            order: a.order,
            count: a.count,
            type: a.type,
          }));

          const eveningList = state.eveningAthkarList.map((a) => ({
            id: a.id,
            order: a.order,
            count: a.count,
            type: a.type,
          }));

          if (morningList.length > 0 || eveningList.length > 0) {
            // Initialize daily items in DB (will only run once per day)
            await AthkarDB.initializeDailyItems(todayInt, morningList, eveningList);
          } else {
            log.w("Store", "initializeTodayData: both lists empty — DB rows NOT initialized");
          }

          // Load today's progress
          await get().loadTodayProgress();
        },
        // Update athkar lists and sync DB total counts
        updateAthkarLists: async (morningList: Athkar[], eveningList: Athkar[]) => {
          // The day of the counts in memory, which a held tab keeps.
          const todayInt = get().progressDay ?? today();

          // Update store state immediately
          set({
            morningAthkarList: morningList,
            eveningAthkarList: eveningList,
          });

          // Create separate lists for DB update
          const morningDbList = morningList.map((a) => ({ order: a.order, count: a.count }));
          const eveningDbList = eveningList.map((a) => ({ order: a.order, count: a.count }));

          if (morningDbList.length > 0 || eveningDbList.length > 0) {
            // Debounce the DB update
            debouncedTotalCountUpdate.add(`${todayInt}`, todayInt, morningDbList, eveningDbList);

            // After total counts are updated, check both sessions for completion
            setTimeout(() => {
              debouncedSessionCheck.add(`${todayInt}-morning-update`, todayInt, "morning");
              debouncedSessionCheck.add(`${todayInt}-evening-update`, todayInt, "evening");
            }, 1000); // Wait for total count update to complete

            // Reload progress after all updates
            setTimeout(async () => {
              await get().loadTodayProgress();
            }, 1500); // Wait for all DB operations to complete
          }
        },

        // Load today's progress from DB
        loadTodayProgress: async () => {
          const todayInt = currentAthkarDay();

          try {
            // A take-back stored before a kill runs before the day is read.
            const taken = await AthkarDB.runPendingTakebacks();
            // A count queued during the reads is not in the rows: write and read again.
            let revision, morningItems, eveningItems, morningRead, eveningRead;
            do {
              revision = countRevision;
              await debouncedDBUpdate.flush();
              morningItems = await AthkarDB.getSessionItems(todayInt, ATHKAR_TYPE.MORNING);
              eveningItems = await AthkarDB.getSessionItems(todayInt, ATHKAR_TYPE.EVENING);
              morningRead = await AthkarDB.isSessionCompleted(todayInt, ATHKAR_TYPE.MORNING);
              eveningRead = await AthkarDB.isSessionCompleted(todayInt, ATHKAR_TYPE.EVENING);
            } while (revision !== countRevision);

            // A count the DB did not take is newer than its row.
            const unwritten = new Map(
              debouncedDBUpdate
                .pending()
                .filter(([date]) => date === todayInt)
                .map(([, id, count]) => [id, count])
            );

            const currentProgress = [...morningItems, ...eveningItems].map((item) => {
              const currentCount = unwritten.get(item.thikr_id) ?? item.current_count;
              return {
                athkarId: item.thikr_id,
                currentCount,
                totalCount: item.total_count,
                completed: currentCount >= item.total_count,
              };
            });

            const completedCount = currentProgress.filter((p) => p.completed).length;
            if (completedCount === currentProgress.length && currentProgress.length > 0) {
              log.w(
                "Store",
                `loadTodayProgress: all ${currentProgress.length} items are completed on load — focus mode will show done screen`
              );
            }

            // Warn on suspicious per-item states
            currentProgress.forEach((p) => {
              if (p.completed && p.currentCount === 0) {
                log.w(
                  "Store",
                  `loadTodayProgress: ${p.athkarId} is completed with count=0 (total=${p.totalCount})`
                );
              }
            });

            // Another day's place means nothing on this one.
            const { progressDay, todayCompleted } = get();
            const newDay = progressDay !== null && progressDay !== todayInt;
            // A read that fails leaves the finish as shown, as showStoredFinish does.
            const shown = progressDay === todayInt ? todayCompleted : NONE_FINISHED;
            // A finish taken back just now is not shown, whatever the read says.
            const gone = new Set(taken?.filter((t) => t.date === todayInt).map((t) => t.session));
            set({
              ...(newDay
                ? { currentAthkarIndex: 0, lastMorningIndex: 0, lastEveningIndex: 0 }
                : {}),
              currentProgress,
              progressDay: todayInt,
              todayCompleted: {
                morning: !gone.has(ATHKAR_TYPE.MORNING) && (morningRead ?? shown.morning),
                evening: !gone.has(ATHKAR_TYPE.EVENING) && (eveningRead ?? shown.evening),
              },
              finishRead: {
                morning: gone.has(ATHKAR_TYPE.MORNING) || morningRead !== null,
                evening: gone.has(ATHKAR_TYPE.EVENING) || eveningRead !== null,
              },
            });
            // Reloads the widgets too.
            if (taken?.length) await get().reloadStreakFromDB();
          } catch (error) {
            console.error("Error loading today's progress:", error);
            log.e("Store", "loadTodayProgress failed", asError(error));
            // Start with empty progress if loading fails
            set({
              currentProgress: [],
              progressDay: null,
              todayCompleted: { morning: false, evening: false },
              finishRead: NONE_FINISHED,
            });
          }
        },

        reloadStreakFromDB: async () => {
          const streakData = await AthkarDB.getStreakData();
          syncWidgetSnapshot();
          if (streakData) {
            set({
              streak: {
                currentStreak: streakData.current_streak,
                longestStreak: streakData.longest_streak,
                lastCompletedDate: streakData.last_streak_date
                  ? dateIntToString(streakData.last_streak_date)
                  : null,
                isPaused: streakData.is_paused === 1,
                toleranceDays: streakData.tolerance_days,
              },
            });
          }
        },

        // Check and validate streak daily (called when app becomes active)
        validateDailyStreak: async () => {
          try {
            // A streak judged on the clock's day can break for good.
            if (!(await athkarTimesLoaded())) return;
            const todayInt = currentAthkarDay();

            // A take-back still stored would be judged on the broken streak.
            const taken = await AthkarDB.runPendingTakebacks();
            if (!taken) {
              log.w("Store", "the streak waits for a stored take-back that did not run");
              return;
            }
            await applyTakenBack(taken, get, set);

            const validationResult = await AthkarDB.validateStreakForToday(todayInt);

            if (validationResult?.success) {
              // Update streak state immediately if it was changed
              set((state) => ({
                streak: {
                  ...state.streak,
                  currentStreak: validationResult.currentStreak,
                  longestStreak: validationResult.longestStreak,
                },
              }));

              // If streak was broken, also reload today's progress
              if (validationResult.streakBroken) {
                console.log("[Athkar Store] Streak was broken due to missed days");
                syncWidgetSnapshot();
                await get().initializeTodayData();
              }
            }
          } catch (error) {
            console.error("Error validating daily streak:", error);
          }
        },

        setMorningAthkarList: (list) => set({ morningAthkarList: list }),
        setEveningAthkarList: (list) => set({ eveningAthkarList: list }),
        setCurrentType: (type) => {
          advance.cancel();
          set({ currentType: type, advancePending: false });
        },
        setCurrentAthkarIndex: (index: number) => {
          advance.cancel();
          set({ currentAthkarIndex: index, advancePending: false });
        },

        jumpToIndex: (index) => {
          const state = get();
          const inRange =
            Number.isInteger(index) &&
            index >= 0 &&
            index < listOf(state, state.currentType).length;
          if (!inRange) return;
          advance.cancel();
          set({ ...placeAt(state.currentType, index), advancePending: false });
        },

        // Audio state actions (sole writer: player singleton)
        setPlayerState: (playerState) =>
          set((s) => ({
            playerState,
            // Clear the pending-load marker once we leave the loading state.
            loadingAthkarId: playerState === PLAYER_STATE.LOADING ? s.loadingAthkarId : null,
          })),
        setLoadingAthkarId: (loadingAthkarId) => set({ loadingAthkarId }),
        setSmartPausing: (smartPausing) => set({ smartPausing }),
        setCurrentTrack: (thikrId, athkarId) =>
          set({ currentThikrId: thikrId, currentAthkarId: athkarId }),
        setRepeatProgress: (repeatProgress) => set({ repeatProgress }),
        setSessionProgress: (sessionProgress) => set({ sessionProgress }),
        setGroupProgress: (groupProgress) => set({ groupProgress }),

        transitionTrack: (params) => {
          const {
            previousAthkarId,
            newAthkarId,
            newThikrId,
            repeatProgress,
            sessionProgress,
            newIndex,
          } = params;

          set((state) => {
            const updates: Partial<AthkarState> = {
              currentAthkarId: newAthkarId,
              currentThikrId: newThikrId,
              repeatProgress,
              sessionProgress,
              currentAthkarIndex: newIndex,
            };

            if (state.currentType === ATHKAR_TYPE.MORNING) {
              updates.lastMorningIndex = newIndex;
            } else {
              updates.lastEveningIndex = newIndex;
            }

            if (previousAthkarId) {
              updates.currentProgress = state.currentProgress.map((p) => {
                if (p.athkarId === previousAthkarId) {
                  const newCount = Math.min(p.currentCount + 1, p.totalCount);
                  return { ...p, currentCount: newCount, completed: newCount >= p.totalCount };
                }
                return p;
              });
            }

            return updates;
          });

          if (previousAthkarId) {
            const updatedItem = get().currentProgress.find((p) => p.athkarId === previousAthkarId);
            if (updatedItem) {
              queueCountWrite(get(), previousAthkarId);
              if (updatedItem.completed) {
                setTimeout(async () => {
                  await get().checkAndUpdateSessionCompletion(previousAthkarId);
                }, 400);
              }
            }
          }
        },

        resetPlaybackState: () =>
          set({
            playerState: "idle",
            loadingAthkarId: null,
            smartPausing: false,
            currentAthkarId: null,
            currentThikrId: null,
            repeatProgress: { current: 0, total: 0 },
            sessionProgress: { current: 0, total: 0 },
            groupProgress: null,
          }),

        // Find the optimal starting index for focus mode
        findOptimalAthkarIndex: (type: AthkarSessionType) => {
          const state = get();
          const currentList =
            type === ATHKAR_TYPE.MORNING ? state.morningAthkarList : state.eveningAthkarList;

          if (currentList.length === 0) return 0;

          // Get the last known index for this session type
          const lastKnownIndex =
            type === ATHKAR_TYPE.MORNING ? state.lastMorningIndex : state.lastEveningIndex;

          // Ensure the last known index is within bounds
          const safeLastIndex = Math.min(Math.max(lastKnownIndex, 0), currentList.length - 1);

          // Starting from last position, wrap around to find first incomplete
          for (let offset = 0; offset < currentList.length; offset++) {
            const i = (safeLastIndex + offset) % currentList.length;
            if (!state.currentProgress.find((p) => p.athkarId === currentList[i].id)?.completed) {
              return i;
            }
          }

          // All completed — stay at last position
          return safeLastIndex;
        },

        // Update last index for the current session type
        updateLastIndex: (type: AthkarSessionType, index: number) => {
          if (type === ATHKAR_TYPE.MORNING) {
            set({ lastMorningIndex: index });
          } else {
            set({ lastEveningIndex: index });
          }
        },

        // Get last index for a specific session type
        getLastIndex: (type: AthkarSessionType) => {
          const state = get();
          return type === ATHKAR_TYPE.MORNING ? state.lastMorningIndex : state.lastEveningIndex;
        },

        moveToNext: () => {
          advance.cancel();
          set((state) => {
            const { length } = listOf(state, state.currentType);
            const index = state.currentAthkarIndex + 1 >= length ? 0 : state.currentAthkarIndex + 1;
            return { ...placeAt(state.currentType, index), advancePending: false };
          });
        },

        moveToPrevious: () => {
          advance.cancel();
          set((state) => {
            const { length } = listOf(state, state.currentType);
            const index =
              state.currentAthkarIndex - 1 < 0 ? length - 1 : state.currentAthkarIndex - 1;
            return { ...placeAt(state.currentType, index), advancePending: false };
          });
        },

        incrementCount: (athkarId, skipAutoMove) => {
          if (deferToNewDay(get, set, () => get().incrementCount(athkarId, skipAutoMove))) return;
          const state = get();

          // Audio owns this dhikr's count; the player's own counts pass skipAutoMove.
          if (!skipAutoMove && audioOwnsCount(state, athkarId)) return;

          // The finished dhikr is still on screen; a tap now belongs to no dhikr.
          if (!skipAutoMove && state.advancePending) return;

          const progressItem = state.currentProgress.find((p) => p.athkarId === athkarId);

          if (!progressItem) {
            log.w(
              "Store",
              `incrementCount: no progressItem for ${athkarId} — currentProgress has ${state.currentProgress.length} items: [${state.currentProgress.map((p) => p.athkarId).join(", ")}]`
            );
            return;
          }

          // Update in memory
          set((state) => {
            const updatedProgress = state.currentProgress.map((p) => {
              if (p.athkarId === athkarId) {
                const newCount = Math.min(p.currentCount + 1, p.totalCount);
                return {
                  ...p,
                  currentCount: newCount,
                  completed: newCount >= p.totalCount,
                };
              }
              return p;
            });

            return { currentProgress: updatedProgress };
          });

          // Sync lastIndex so focus mode knows where the user was
          const athkarList =
            state.currentType === ATHKAR_TYPE.MORNING
              ? state.morningAthkarList
              : state.eveningAthkarList;
          const tappedIndex = athkarList.findIndex((a) => a.id === athkarId);
          if (tappedIndex !== -1) {
            get().updateLastIndex(state.currentType, tappedIndex);
          }

          // Get the updated progress item
          const updatedState = get();
          const updatedItem = updatedState.currentProgress.find((p) => p.athkarId === athkarId);

          if (updatedItem) {
            queueCountWrite(updatedState, athkarId);

            // The audio player moves the place itself.
            if (!skipAutoMove && updatedItem.completed) startAdvance(get, set, athkarId);

            // Check if session just completed
            if (updatedItem.completed) {
              setTimeout(async () => {
                await get().checkAndUpdateSessionCompletion(athkarId);
              }, 400); // Wait for debounced update
            }
          }
        },

        incrementCountBy: (athkarId, by) => {
          if (deferToNewDay(get, set, () => get().incrementCountBy(athkarId, by))) return;
          const state = get();

          // Audio that counts this dhikr closes the hand's count.
          if (audioOwnsCount(state, athkarId)) return;
          if (state.advancePending) return;

          const progressItem = state.currentProgress.find((p) => p.athkarId === athkarId);
          if (!progressItem || progressItem.completed) return;
          if (by <= 0) return;

          // Clamp so we never overshoot the remaining count.
          const newCount = Math.min(progressItem.currentCount + by, progressItem.totalCount);

          set((currentState) => ({
            currentProgress: currentState.currentProgress.map((p) =>
              p.athkarId === athkarId
                ? { ...p, currentCount: newCount, completed: newCount >= p.totalCount }
                : p
            ),
          }));

          // Keep lastIndex in sync so focus mode resumes where the user was.
          const athkarList =
            state.currentType === ATHKAR_TYPE.MORNING
              ? state.morningAthkarList
              : state.eveningAthkarList;
          const tappedIndex = athkarList.findIndex((a) => a.id === athkarId);
          if (tappedIndex !== -1) {
            get().updateLastIndex(state.currentType, tappedIndex);
          }

          queueCountWrite(get(), athkarId);

          // Fire completion side-effects only once if we just finished.
          if (newCount >= progressItem.totalCount) {
            startAdvance(get, set, athkarId);
            setTimeout(async () => {
              await get().checkAndUpdateSessionCompletion(athkarId);
            }, 400);
          }
        },

        decrementCount: (athkarId, day) => {
          // An undo never lands on a later day: the replay keeps its day.
          if (day !== undefined && day !== get().progressDay) return;
          if (deferToNewDay(get, set, () => get().decrementCount(athkarId, day))) return;
          const state = get();
          const progressItem = state.currentProgress.find((p) => p.athkarId === athkarId);

          if (!progressItem) return;
          const session = sessionOf(athkarId);
          const sessionFinished = state.currentProgress
            .filter((p) => sessionOf(p.athkarId) === session)
            .every((p) => p.completed);

          advance.cancel();

          // Update in memory
          set((state) => {
            const updatedProgress = state.currentProgress.map((p) => {
              if (p.athkarId === athkarId) {
                const newCount = Math.max(p.currentCount - 1, 0);
                return {
                  ...p,
                  currentCount: newCount,
                  completed: newCount >= p.totalCount,
                };
              }
              return p;
            });

            return { currentProgress: updatedProgress, advancePending: false };
          });

          // Get the updated progress item
          const updatedState = get();
          const updatedItem = updatedState.currentProgress.find((p) => p.athkarId === athkarId);

          if (updatedItem) queueCountWrite(updatedState, athkarId);
          if (sessionFinished && updatedItem && !updatedItem.completed) {
            const day = updatedState.progressDay ?? today();
            debouncedUncredit.add(`${day}:${session}`, day, session, get, set);
          }
        },

        // Initialize session - switch between morning/evening
        initializeSession: async (type) => {
          await get().initializeTodayData(); // Ensure today is initialized
          const optimalIndex = get().findOptimalAthkarIndex(type);
          advance.cancel();
          set({
            currentType: type,
            currentAthkarIndex: 0,
            advancePending: false,
          });

          get().updateLastIndex(type, optimalIndex);
        },

        // Check and update session completion after item completion
        checkAndUpdateSessionCompletion: async (athkarId: string) => {
          // The day the finished counts were made on, even past its end.
          const todayInt = get().progressDay ?? today();

          // Determine session from athkar ID
          const session = sessionOf(athkarId);

          // Debounce session completion check
          debouncedSessionCheck.add(`${todayInt}-${session}`, todayInt, session);

          // Settings offers its reset choice only on a finished session.
          const { currentProgress, todayCompleted } = get();
          const items = currentProgress.filter((p) => sessionOf(p.athkarId) === session);
          let finishing: number | undefined;
          if (items.length > 0 && items.every((p) => p.completed) && !todayCompleted[session]) {
            finishing = ++creditingFinish;
            set({
              todayCompleted: { ...todayCompleted, [session]: true },
              streakCrediting: todayInt,
            });
          }

          // Set up a callback to check for streak updates after session completion
          setTimeout(async () => {
            // The finish's own check reads the session once it is marked.
            if (finishing !== undefined) await debouncedSessionCheck.flush();
            const bothCompleted = await AthkarDB.areBothSessionsCompleted(todayInt).catch(
              (error: unknown) => {
                log.e("Store", "the day's finish could not be read", asError(error));
                // The streak write re-checks the day, then clears the field.
                return true;
              }
            );
            if (!bothCompleted && finishing === creditingFinish) creditLanded(todayInt);
            if (bothCompleted) {
              console.log(
                `[Athkar Store] Both sessions complete for day ${todayInt}, updating streak...`
              );

              // Debounce streak update
              debouncedStreakUpdate.add(`${todayInt}`, todayInt);

              // Reload streak data after a delay
              setTimeout(async () => {
                await get().reloadStreakFromDB();
              }, 1500); // Wait for debounced operations to complete
            }
          }, 1000); // Wait for session completion to process
        },

        // Reset progress for current session
        resetProgress: async (finish = RESET_FINISH.KEEP) => {
          // The day of the counts it zeroes, which a held tab keeps.
          const todayInt = get().progressDay ?? today();
          const type = get().currentType;
          const session = type === ATHKAR_TYPE.MORNING ? ATHKAR_TYPE.MORNING : ATHKAR_TYPE.EVENING;
          // A finish not shown goes back only when the read says none was
          // stored: one marked since was never seen. Unread, it is kept.
          const { todayCompleted, finishRead } = get();
          const unseen = !todayCompleted[session] && finishRead[session];
          const kept = unseen ? RESET_FINISH.GIVE_BACK : finish;
          advance.cancel();
          // Reset in memory immediately for better UX
          set((state) => ({
            ...placeAt(session, 0),
            advancePending: false,
            currentProgress: state.currentProgress.map((p) => {
              if (p.athkarId.includes(`-${type}`)) {
                return {
                  ...p,
                  currentCount: 0,
                  completed: false,
                };
              }
              return p;
            }),
            todayCompleted: {
              ...state.todayCompleted,
              [session]: kept === RESET_FINISH.KEEP && state.todayCompleted[session],
            },
          }));

          // Debounce the DB reset operation
          debouncedSessionReset.add(`${todayInt}-${session}`, todayInt, session, kept);
        },

        // Streak Management
        pauseStreak: async () => {
          await AthkarDB.updateStreakSettings({ isPaused: true });
          await get().reloadStreakFromDB();
        },

        resumeStreak: async () => {
          await AthkarDB.updateStreakSettings({ isPaused: false });
          await get().reloadStreakFromDB();
        },

        updateToleranceDays: async (days: number) => {
          await AthkarDB.updateStreakSettings({ toleranceDays: days });
          await get().reloadStreakFromDB();
        },

        // Settings
        toggleAutoMove: () =>
          set((state) => ({
            settings: {
              ...state.settings,
              autoMoveToNext: !state.settings.autoMoveToNext,
            },
          })),

        toggleShowStreak: () =>
          set((state) => ({
            settings: {
              ...state.settings,
              showStreak: !state.settings.showStreak,
            },
          })),

        toggleShowTranslation: () =>
          set((state) => ({
            settings: {
              ...state.settings,
              showTranslation: !state.settings.showTranslation,
            },
          })),

        toggleShortVersion: () => set((state) => ({ shortVersion: !state.shortVersion })),
        markFocusHintSeen: () => set({ focusHintSeen: true }),
        setLook: (look) => set((state) => ({ settings: { ...state.settings, look } })),
        setGroupOrder: (groupOrder) =>
          set((state) => ({ settings: { ...state.settings, groupOrder } })),

        syncDay: async () => {
          await loadNewDay(get, set);
        },

        flushCounts: async () => {
          // Each write is tried even when one before it fails.
          const write = async (what: string, run: () => Promise<unknown>) => {
            try {
              await run();
            } catch (error) {
              log.e("Store", `${what} was not written before the background`, asError(error));
            }
          };
          // The widgets are written again after a queued write, landed or not,
          // and whenever a session is finished in memory.
          let wrote =
            debouncedDBUpdate.hasPending() ||
            debouncedSessionReset.hasPending() ||
            debouncedUncredit.hasPending();
          if (debouncedDBUpdate.hasPending()) {
            await write("a count", () => debouncedDBUpdate.flush());
          }
          // A reset zeroes the counts before the marks read them.
          await write("a reset", () => debouncedSessionReset.flush());
          // A finish whose take-back failed tries again.
          if (debouncedUncredit.hasPending()) {
            await write("a take-back", () => debouncedUncredit.flush());
          }
          // A flush also waits for a write already running.
          await write("a session check", () => debouncedSessionCheck.flush());
          await write("a streak write", () => debouncedStreakUpdate.flush());
          // A finish whose check has not started is marked before a kill; the
          // streak write checks both sessions itself.
          const { progressDay, currentProgress } = get();
          const finished = ATHKAR_SESSIONS.filter((s) => sessionFinished(currentProgress, s));
          if (progressDay !== null && finished.length > 0) {
            for (const session of finished) {
              await write(`the ${session} finish`, () =>
                AthkarDB.checkAndMarkSessionComplete(progressDay, session)
              );
            }
            await write("the streak credit", () => AthkarDB.updateStreakForDay(progressDay));
            wrote = true;
          }
          // The widgets read the stored day once every write above has landed.
          if (wrote) syncWidgetSnapshot();
        },

        cleanUpOldData: async () => {
          // Flush all pending DB operations before cleanup
          await debouncedDBUpdate.flush();
          await debouncedSessionCheck.flush();
          await debouncedStreakUpdate.flush();
          await debouncedTotalCountUpdate.flush();
          await debouncedSessionReset.flush();

          // Debounce the cleanup operation
          debouncedCleanup.add("cleanup", 5); // Keep only last 5 days
        },
      }),
      {
        name: ATHKAR_STORE_KEY,
        storage: createJSONStorage(seededStoreStorage),
        partialize: (state) => ({
          morningAthkarList: state.morningAthkarList,
          eveningAthkarList: state.eveningAthkarList,
          todayCompleted: state.todayCompleted,
          settings: state.settings,
          shortVersion: state.shortVersion,
          focusHintSeen: state.focusHintSeen,
        }),
        // A saved record replaces `settings` whole: keys it lacks keep their defaults.
        merge: (persisted, current) => {
          const saved = (persisted ?? {}) as Partial<AthkarStore>;
          // The look comes from the record alone: one it lacks is not chosen.
          const savedLook = saved.settings?.look;
          const look = isAthkarLookId(savedLook) ? savedLook : null;
          // So is the order: a record from before the setting reads by round.
          const savedOrder = saved.settings?.groupOrder;
          const groupOrder = isAthkarGroupOrder(savedOrder)
            ? savedOrder
            : DEFAULT_ATHKAR_GROUP_ORDER;
          return {
            ...current,
            ...saved,
            settings: { ...current.settings, ...saved.settings, look, groupOrder },
          };
        },
        // The database opens on the saved record or on the defaults.
        onRehydrateStorage: reportFailedRead<AthkarStore>((): object => useAthkarStore.persist, {
          onRead: (state) => state?.initializeStore(),
          onUnreadable: (error): void => {
            log.w("Store", `Saved athkar settings not read: ${String(error)}`);
            void useAthkarStore.getState().initializeStore();
          },
        }),
      }
    )
  )
);
