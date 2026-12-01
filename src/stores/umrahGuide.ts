import { create } from "zustand";
import Storage from "expo-sqlite/kv-store";
import { createJSONStorage, devtools, persist } from "zustand/middleware";
import { differenceInDays } from "date-fns";

import { UmrahDB } from "@/services/umrah-db";
import { AUTO_RESET_DAYS, UMRAH_STAGES, UMRAH_TIMED_RITES } from "@/constants/UmrahGuide";
import { UMRAH_FINISH, type TimedRite } from "@/enums/umrah";
import type { ActiveProgress, Gender, StageId, UmrahRecord } from "@/types/umrah";
import type { UmrahSeed } from "@/screenshot-mode/presets/umrah";
import { AppLogger } from "@/utils/appLogger";
import { buildUmrahRecord } from "@/utils/umrahRecord";

const log = AppLogger.create("umrah");

const generateId = (): string => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
};

/** A finished Umrah, and whether it reached the table or waits to be saved. */
export type FinishedUmrah = { record: UmrahRecord; saved: boolean };

const STORE_VERSION = 1;

type UmrahGuideState = {
  activeProgress: ActiveProgress | null;
  history: UmrahRecord[];
  /** Finished Umrahs whose save failed; saved again at the next launch. */
  pendingRecords: UmrahRecord[];
  isDbInitialized: boolean;
  selectedGender: Gender | null;
  hasSeenFlipHint: boolean;
  preChecklist: Record<string, boolean>;

  // Actions
  initializeDb: () => Promise<void>;
  startUmrah: () => void;
  advanceStep: () => void;
  goToPreviousStep: () => void;
  completeStage: () => void;
  moveToNextStage: () => void;
  returnToPreviousStage: () => void;
  toggleChecklistItem: (item: string) => void;
  /** Opens a visit to the current rite; call the returned function on leaving. */
  enterRite: () => () => void;
  completeUmrah: () => Promise<FinishedUmrah>;
  /** Saves every record still waiting; true when none is left waiting. */
  savePendingRecords: () => Promise<boolean>;
  resetProgress: () => void;
  checkAutoReset: () => void;
  loadHistory: () => Promise<void>;
  setSelectedGender: (gender: Gender) => void;
  markFlipHintSeen: () => void;
  togglePreChecklistItem: (id: string) => void;
  resetPreChecklist: () => void;
  seedScreenshotProgress: (seed: UmrahSeed) => void;

  // Computed helpers
  getCurrentStage: () => (typeof UMRAH_STAGES)[number] | null;
  getCurrentStep: () => (typeof UMRAH_STAGES)[number]["steps"][number] | null;
  isStageCompleted: (stageId: StageId) => boolean;
  getOverallProgress: () => { completed: number; total: number };
  getProgressFraction: () => number;
};

const nowIso = () => new Date().toISOString();

const timedRiteAt = (stageIndex: number): TimedRite | null => {
  const id = UMRAH_STAGES[stageIndex]?.id;
  return UMRAH_TIMED_RITES.find((rite) => rite === id) ?? null;
};

const latest = (a: string, b: string) => (new Date(a) > new Date(b) ? a : b);

/** Closes the open visit, never before it was entered. */
const closeVisit = (progress: ActiveProgress, at: string): ActiveProgress => {
  const open = progress.openVisit;
  if (!open) return progress;
  return {
    ...progress,
    visits: [
      ...progress.visits,
      { rite: open.rite, enteredAt: open.enteredAt, leftAt: latest(at, open.enteredAt) },
    ],
    openVisit: null,
  };
};

const freshProgress = (now: string, seed?: UmrahSeed): ActiveProgress => ({
  currentStageIndex: seed?.stageIndex ?? 0,
  currentStepIndex: seed?.stepIndex ?? 0,
  completedStages: UMRAH_STAGES.slice(0, seed?.stageIndex ?? 0).map((stage) => stage.id),
  checklistState: {},
  visits: [],
  openVisit: null,
  legacyStartedAt: null,
  updatedAt: now,
});

/** Persisted state written before visits were kept (version 0). */
type StoredProgressV0 = Omit<ActiveProgress, "visits" | "openVisit" | "legacyStartedAt"> & {
  startedAt: string;
};

/** An Umrah under way at the update keeps one total from when timing began. */
const migrateProgress = (old: StoredProgressV0): ActiveProgress => {
  const { startedAt, ...rest } = old;
  return {
    ...rest,
    visits: [],
    openVisit: null,
    legacyStartedAt: old.currentStageIndex > 0 ? startedAt : null,
  };
};

export const useUmrahGuideStore = create<UmrahGuideState>()(
  devtools(
    persist(
      (set, get) => {
        /** Saves one record; on failure it stays waiting for the next try. */
        const saveRecord = async (record: UmrahRecord): Promise<boolean> => {
          try {
            await UmrahDB.saveRecord(record);
            set({ pendingRecords: get().pendingRecords.filter((r) => r.id !== record.id) });
            return true;
          } catch (error) {
            log.e("DB", "saveRecord failed", error instanceof Error ? error : undefined);
            return false;
          }
        };

        const updateProgress = (update: (progress: ActiveProgress) => ActiveProgress) => {
          const { activeProgress } = get();
          if (activeProgress) set({ activeProgress: update(activeProgress) });
        };

        return {
          activeProgress: null,
          history: [],
          pendingRecords: [],
          isDbInitialized: false,
          selectedGender: null,
          hasSeenFlipHint: false,
          preChecklist: {},

          initializeDb: async () => {
            if (get().isDbInitialized) return;
            // Launch setup awaits this, so a storage fault must not reject.
            try {
              await UmrahDB.initialize();
            } catch (error) {
              log.e("DB", "initialize failed", error instanceof Error ? error : undefined);
              return;
            }
            set({ isDbInitialized: true });
            await get().savePendingRecords();
            await get().loadHistory();
          },

          startUmrah: () => {
            set({ activeProgress: freshProgress(nowIso()) });
          },

          advanceStep: () => {
            const { activeProgress } = get();
            if (!activeProgress) return;

            const stage = UMRAH_STAGES[activeProgress.currentStageIndex];
            if (!stage) return;

            const nextStepIndex = activeProgress.currentStepIndex + 1;
            if (nextStepIndex < stage.steps.length) {
              set({
                activeProgress: {
                  ...activeProgress,
                  currentStepIndex: nextStepIndex,
                  updatedAt: nowIso(),
                },
              });
            }
          },

          goToPreviousStep: () => {
            const { activeProgress } = get();
            if (!activeProgress) return;

            if (activeProgress.currentStepIndex > 0) {
              set({
                activeProgress: {
                  ...activeProgress,
                  currentStepIndex: activeProgress.currentStepIndex - 1,
                  updatedAt: nowIso(),
                },
              });
            }
          },

          completeStage: () => {
            const { activeProgress } = get();
            if (!activeProgress) return;

            const stage = UMRAH_STAGES[activeProgress.currentStageIndex];
            if (!stage) return;

            const now = nowIso();
            set({
              activeProgress: {
                ...closeVisit(activeProgress, now),
                completedStages: [...activeProgress.completedStages, stage.id],
                checklistState: {},
                updatedAt: now,
              },
            });
          },

          moveToNextStage: () => {
            const { activeProgress } = get();
            if (!activeProgress) return;

            const nextStageIndex = activeProgress.currentStageIndex + 1;
            if (nextStageIndex < UMRAH_STAGES.length) {
              const now = nowIso();
              set({
                activeProgress: {
                  ...closeVisit(activeProgress, now),
                  currentStageIndex: nextStageIndex,
                  currentStepIndex: 0,
                  checklistState: {},
                  updatedAt: now,
                },
              });
            }
          },

          returnToPreviousStage: () => {
            const { activeProgress } = get();
            if (!activeProgress || activeProgress.currentStageIndex === 0) return;

            const prevStageIndex = activeProgress.currentStageIndex - 1;
            const prevStage = UMRAH_STAGES[prevStageIndex];
            if (!prevStage) return;

            // The step back undoes the rite being left: its visits go, so the
            // rite returned to runs on and no two rites overlap. Back in Ihram,
            // nothing is timed yet, so the Umrah is timed by its visits from here.
            const leaving = timedRiteAt(activeProgress.currentStageIndex);
            const backToUntimed = timedRiteAt(prevStageIndex) === null;
            const now = nowIso();
            set({
              activeProgress: {
                ...activeProgress,
                visits: activeProgress.visits.filter((visit) => visit.rite !== leaving),
                legacyStartedAt: backToUntimed ? null : activeProgress.legacyStartedAt,
                openVisit: null,
                currentStageIndex: prevStageIndex,
                currentStepIndex: prevStage.steps.length - 1,
                completedStages: activeProgress.completedStages.filter((id) => id !== prevStage.id),
                checklistState: {},
                updatedAt: now,
              },
            });
          },

          toggleChecklistItem: (item: string) => {
            const { activeProgress } = get();
            if (!activeProgress) return;

            const checklistState = {
              ...activeProgress.checklistState,
              [item]: !activeProgress.checklistState[item],
            };
            set({
              activeProgress: {
                ...activeProgress,
                checklistState,
                updatedAt: nowIso(),
              },
            });
          },

          enterRite: () => {
            const { activeProgress } = get();
            const rite = activeProgress && timedRiteAt(activeProgress.currentStageIndex);
            if (!activeProgress || !rite) return () => {};

            let entered = activeProgress.openVisit;
            if (entered?.rite !== rite) {
              const now = nowIso();
              entered = { rite, enteredAt: now };
              set({ activeProgress: { ...closeVisit(activeProgress, now), openVisit: entered } });
            }

            const own = entered;
            // Closes only this visit: the next rite's screen may have opened its own.
            return () =>
              updateProgress((progress) =>
                progress.openVisit?.rite === own.rite &&
                progress.openVisit.enteredAt === own.enteredAt
                  ? closeVisit(progress, nowIso())
                  : progress
              );
          },

          completeUmrah: async () => {
            const { activeProgress } = get();
            if (!activeProgress) throw new Error("completeUmrah: no Umrah under way");
            const now = new Date();
            const record = buildUmrahRecord({
              id: generateId(),
              progress: closeVisit(activeProgress, now.toISOString()),
              end: now,
              finishedBy: UMRAH_FINISH.COMPLETE,
            });
            // Kept before the write, so a crash mid-save cannot lose it.
            set({
              activeProgress: null,
              history: [record, ...get().history],
              pendingRecords: [...get().pendingRecords, record],
            });
            return { record, saved: await saveRecord(record) };
          },

          savePendingRecords: async () => {
            for (const record of get().pendingRecords) {
              await saveRecord(record);
            }
            return get().pendingRecords.length === 0;
          },

          resetProgress: () => {
            set({ activeProgress: null });
          },

          checkAutoReset: () => {
            const { activeProgress } = get();
            if (!activeProgress) return;

            const daysSinceUpdate = differenceInDays(
              new Date(),
              new Date(activeProgress.updatedAt)
            );
            if (daysSinceUpdate > AUTO_RESET_DAYS) {
              set({ activeProgress: null });
            }
          },

          loadHistory: async () => {
            let stored: UmrahRecord[];
            try {
              stored = await UmrahDB.getHistory();
            } catch (error) {
              log.e("DB", "getHistory failed", error instanceof Error ? error : undefined);
              return;
            }
            const storedIds = new Set(stored.map((record) => record.id));
            const waiting = get().pendingRecords.filter((record) => !storedIds.has(record.id));
            const history = [...waiting, ...stored].sort((a, b) =>
              b.completedAt.localeCompare(a.completedAt)
            );
            set({ history });
          },

          setSelectedGender: (gender: Gender) => {
            set({ selectedGender: gender });
          },

          markFlipHintSeen: () => {
            set({ hasSeenFlipHint: true });
          },

          togglePreChecklistItem: (id: string) => {
            const { preChecklist } = get();
            set({ preChecklist: { ...preChecklist, [id]: !preChecklist[id] } });
          },

          resetPreChecklist: () => {
            set({ preChecklist: {} });
          },

          // A synthetic mid-journey Umrah for store screenshots; every stage
          // before the seeded one counts as completed.
          seedScreenshotProgress: (seed: UmrahSeed) => {
            set({ activeProgress: freshProgress(nowIso(), seed) });
          },

          getCurrentStage: () => {
            const { activeProgress } = get();
            if (!activeProgress) return null;
            return UMRAH_STAGES[activeProgress.currentStageIndex] ?? null;
          },

          getCurrentStep: () => {
            const { activeProgress } = get();
            if (!activeProgress) return null;
            const stage = UMRAH_STAGES[activeProgress.currentStageIndex];
            if (!stage) return null;
            return stage.steps[activeProgress.currentStepIndex] ?? null;
          },

          isStageCompleted: (stageId: StageId) => {
            const { activeProgress } = get();
            if (!activeProgress) return false;
            return activeProgress.completedStages.includes(stageId);
          },

          getOverallProgress: () => {
            const { activeProgress } = get();
            if (!activeProgress) return { completed: 0, total: UMRAH_STAGES.length };
            return {
              completed: activeProgress.completedStages.length,
              total: UMRAH_STAGES.length,
            };
          },

          getProgressFraction: () => {
            const { activeProgress } = get();
            if (!activeProgress) return 0;

            const totalStages = UMRAH_STAGES.length;
            const completedStages = activeProgress.completedStages.length;

            const currentStage = UMRAH_STAGES[activeProgress.currentStageIndex];
            const stagePartial = currentStage
              ? activeProgress.currentStepIndex / currentStage.steps.length
              : 0;

            return (completedStages + stagePartial) / totalStages;
          },
        };
      },
      {
        name: "umrah-guide-storage",
        storage: createJSONStorage(() => Storage),
        version: STORE_VERSION,
        migrate: (persisted, version) => {
          const state = persisted as Partial<UmrahGuideState> & {
            activeProgress?: StoredProgressV0 | ActiveProgress | null;
          };
          if (version === 0 && state.activeProgress && "startedAt" in state.activeProgress) {
            return { ...state, activeProgress: migrateProgress(state.activeProgress) };
          }
          return state;
        },
        partialize: (state) => ({
          activeProgress: state.activeProgress,
          pendingRecords: state.pendingRecords,
          selectedGender: state.selectedGender,
          hasSeenFlipHint: state.hasSeenFlipHint,
          preChecklist: state.preChecklist,
        }),
        onRehydrateStorage: () => (state) => {
          state?.checkAutoReset();
        },
      }
    )
  )
);
