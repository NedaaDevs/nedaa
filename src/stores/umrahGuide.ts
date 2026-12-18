import { withPersistWriteLog } from "@/utils/persistWriteLog";
import { safeLogEvent } from "@/utils/safeLogEvent";
import { LOG_EVENT } from "@/constants/LogEvents";
import { logPersistFailure, withPersistReadLog } from "@/utils/persistRead";
import { PERSIST_FAILURE, PERSIST_STORE } from "@/constants/logEvents/persist";
import { create } from "zustand";
import { seededStoreStorage } from "@/screenshot-mode/shotStorage";
import { createJSONStorage, devtools, persist } from "zustand/middleware";

import { UmrahDB } from "@/services/umrah-db";
import { IHRAM_INTENTION_STEP, UMRAH_LAPS, UMRAH_STAGES } from "@/constants/UmrahGuide";
import {
  UMRAH_COUNTED_RITE,
  UMRAH_FINISH,
  UMRAH_RESUME,
  UMRAH_STAGE,
  type TimedRite,
  type UmrahFinish,
} from "@/enums/umrah";
import type {
  ActiveProgress,
  Gender,
  LapCounts,
  MiqatId,
  RiteVisit,
  Stage,
  StageId,
  UmrahRecord,
} from "@/types/umrah";
import type { UmrahSeed } from "@/screenshot-mode/presets/umrah";
import { correctionChanges, isCorrectable } from "@/utils/umrahCorrection";
import { buildUmrahRecord, correctUmrahRecord } from "@/utils/umrahRecord";
import { countingRiteOf, fromLapPages, noLaps, type ProgressV1 } from "@/utils/umrahLaps";
import { closeVisit, umrahResumeOf } from "@/utils/umrahResume";
import { clampToBounds, endTimeBounds, isTimedRite } from "@/utils/umrahTime";
import { screenshotNow } from "@/screenshot-mode/clock";

const generateId = (): string => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
};

/** A finished Umrah, and whether it reached the table or waits to be saved. */
export type FinishedUmrah = { record: UmrahRecord; saved: boolean };

/** Where the guide keeps its state, and the shape's version there. */
export const UMRAH_GUIDE_STORAGE = { KEY: PERSIST_STORE.UMRAH_GUIDE, VERSION: 2 } as const;

type UmrahGuideState = {
  activeProgress: ActiveProgress | null;
  history: UmrahRecord[];
  /** The last read of past Umrahs failed; the list shows what it had. */
  historyFailed: boolean;
  /** A read of past Umrahs has settled since launch, landed or failed. */
  historyRead: boolean;
  /** Finished Umrahs whose save failed; saved again at the next launch. */
  pendingRecords: UmrahRecord[];
  isDbInitialized: boolean;
  selectedGender: Gender | null;
  /** The miqat last found in Prepare; kept when an Umrah starts over. */
  selectedMiqat: MiqatId | null;
  preChecklist: Record<string, boolean>;

  // Actions
  initializeDb: () => Promise<void>;
  startUmrah: () => void;
  advanceStep: () => void;
  goToPreviousStep: () => void;
  completeStage: () => void;
  moveToNextStage: () => void;
  returnToPreviousStage: () => void;
  /**
   * Takes back a rite just completed: at the step it ended on, Ihram at its
   * intention. Its visits and laps are kept.
   */
  reopenRite: () => void;
  toggleChecklistItem: (item: string) => void;
  /** Counts a lap of the rite the current step counts, up to seven. */
  countLap: () => void;
  /** Takes back the rite's last counted lap. */
  undoLap: () => void;
  /** Opens a visit to the current rite; call the returned function on leaving. */
  enterRite: () => () => void;
  /** Rests after the rite just finished, before the next begins. */
  startRest: () => void;
  /** Answers "Did you finish earlier?" with no; not asked again this visit. Counts as a step. */
  dismissTooLong: () => void;
  /** Finishes the rite under way at a time set by hand, held to its limits. */
  endRiteAt: (at: Date) => void;
  completeUmrah: () => Promise<FinishedUmrah>;
  /** Saves an Umrah left for days, ending at its last step. */
  finishFromAbsence: () => Promise<FinishedUmrah>;
  /** Goes on after a long absence; the total then adds up the visits alone. */
  resumeFromAbsence: () => void;
  /** Corrects a record's times, once; false when nothing was corrected. */
  correctRecord: (id: string, visits: RiteVisit[]) => Promise<boolean>;
  /** Saves every record still waiting; true when none is left waiting. */
  savePendingRecords: () => Promise<boolean>;
  resetProgress: () => void;
  loadHistory: () => Promise<void>;
  /** Marks a record opened; the list drops its New tag. */
  markRecordSeen: (id: string) => Promise<void>;
  setSelectedGender: (gender: Gender) => void;
  setSelectedMiqat: (miqat: MiqatId) => void;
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
  return isTimedRite(id) ? id : null;
};

/** Where a rite taken back opens: Ihram at the intention, where it is entered;
 * any other rite at the step it ended on, or its last step if that is gone. */
const reopenStepOf = (stage: Stage, stored: number) => {
  if (stage.id === UMRAH_STAGE.IHRAM) {
    const niyyah = stage.steps.findIndex((step) => step.id === IHRAM_INTENTION_STEP);
    if (niyyah >= 0) return niyyah;
  }
  return stored >= 0 && stored < stage.steps.length ? stored : stage.steps.length - 1;
};

/** Ends the current stage at `at`: its visit closed, the stage counted once. */
const completeStageAt = (progress: ActiveProgress, at: string): ActiveProgress => {
  const stage = UMRAH_STAGES[progress.currentStageIndex];
  if (!stage) return progress;
  const done = progress.completedStages.includes(stage.id);
  return {
    ...closeVisit(progress, at),
    completedStages: done ? progress.completedStages : [...progress.completedStages, stage.id],
    updatedAt: nowIso(),
  };
};

/**
 * Drops a visit left open on a rite already finished: it is no rite's time,
 * so it is never closed into the visits.
 */
const withoutStaleVisit = (progress: ActiveProgress): ActiveProgress =>
  progress.openVisit && progress.completedStages.includes(progress.openVisit.rite)
    ? { ...progress, openVisit: null }
    : progress;

/** The progress with no rest kept: a rest belongs to the rite just finished. */
const withoutRest = ({ resting: _resting, ...rest }: ActiveProgress): ActiveProgress => rest;

// A seeded lap took this long; the last one ended a lap's length ago.
const SEEDED_LAP_MS = 4 * 60_000;

/** The laps a seed counted on its step, each one lap apart, up to `now`. */
const seededLaps = (now: string, seed?: UmrahSeed): LapCounts => {
  const laps = noLaps();
  const counted = seed?.laps ?? 0;
  const rite = seed && UMRAH_STAGES[seed.stageIndex]?.steps[seed.stepIndex]?.counts;
  if (!rite) return laps;
  const end = Date.parse(now);
  laps[rite] = Array.from({ length: counted }, (_, lap) =>
    new Date(end - (counted - lap) * SEEDED_LAP_MS).toISOString()
  );
  return laps;
};

const freshProgress = (now: string, seed?: UmrahSeed): ActiveProgress => ({
  currentStageIndex: seed?.stageIndex ?? 0,
  currentStepIndex: seed?.stepIndex ?? 0,
  completedStages: UMRAH_STAGES.slice(0, seed?.stageIndex ?? 0).map((stage) => stage.id),
  checklistState: {},
  visits: [],
  openVisit: null,
  legacyStartedAt: null,
  laps: seededLaps(now, seed),
  updatedAt: now,
});

/** Persisted state written before visits were kept (version 0). */
type StoredProgressV0 = Omit<ProgressV1, "visits" | "openVisit" | "legacyStartedAt"> & {
  startedAt: string;
};

/** An Umrah under way at the update keeps one total from when timing began. */
const migrateProgress = (old: StoredProgressV0): ProgressV1 => {
  const { startedAt, ...rest } = old;
  return {
    ...rest,
    visits: [],
    openVisit: null,
    legacyStartedAt: old.currentStageIndex > 0 ? startedAt : null,
  };
};

type StoredProgress = StoredProgressV0 | ProgressV1 | ActiveProgress;

/** Brings an Umrah stored by an older version up to this one. */
const upgradeProgress = (stored: StoredProgress): ActiveProgress => {
  if ("laps" in stored) return stored;
  return fromLapPages("startedAt" in stored ? migrateProgress(stored) : stored);
};

/** True when every counted rite has its list of count times. */
const lapsReadable = (laps: unknown): boolean =>
  typeof laps === "object" &&
  laps !== null &&
  Object.values(UMRAH_COUNTED_RITE).every((rite) =>
    Array.isArray((laps as Record<string, unknown>)[rite])
  );

/** A stored record, kept seen or corrected where the local copy already is. */
const latestOf = (stored: UmrahRecord, local: UmrahRecord | undefined): UmrahRecord => {
  if (!local) return stored;
  const base = local.correctedAt && !stored.correctedAt ? local : stored;
  return local.seen && !base.seen ? { ...base, seen: true } : base;
};

export const useUmrahGuideStore = create<UmrahGuideState>()(
  devtools(
    persist(
      (set, get) => {
        /** Saves one waiting record; on failure it stays for the next try. */
        const saveRecord = async (id: string): Promise<boolean> => {
          // The latest copy, so a record opened while it waited is saved seen.
          const record = get().pendingRecords.find((r) => r.id === id);
          if (!record) return true;
          try {
            await UmrahDB.saveRecord(record);
          } catch (error) {
            safeLogEvent(LOG_EVENT.UMRAH_SAVE_FAILED, { count: 1 }, error);
            return false;
          }
          set({ pendingRecords: get().pendingRecords.filter((r) => r.id !== id) });
          // Opened during the write, or a row an earlier try left unseen.
          if (get().history.find((r) => r.id === id)?.seen) await writeSeen(id);
          return true;
        };

        /** Writes a record seen; a failed write leaves it seen until relaunch. */
        const writeSeen = async (id: string) => {
          try {
            await UmrahDB.markSeen(id);
          } catch (error) {
            safeLogEvent(LOG_EVENT.UMRAH_MARK_SEEN_FAILED, { count: 1 }, error);
          }
        };

        /** The read under way, which a second call shares. */
        let reading: Promise<void> | null = null;

        /** Reads past Umrahs; a local seen or correction made meanwhile wins. */
        const readHistory = async () => {
          let stored: UmrahRecord[];
          try {
            stored = await UmrahDB.getHistory();
          } catch (error) {
            safeLogEvent(LOG_EVENT.UMRAH_HISTORY_READ_FAILED, {}, error);
            set({ historyFailed: true, historyRead: true });
            return;
          }
          const local = new Map(get().history.map((record) => [record.id, record]));
          const storedIds = new Set(stored.map((record) => record.id));
          const waiting = get().pendingRecords.filter((record) => !storedIds.has(record.id));
          const merged = stored.map((record) => latestOf(record, local.get(record.id)));
          const history = [...waiting, ...merged].sort((a, b) =>
            b.completedAt.localeCompare(a.completedAt)
          );
          set({ history, historyFailed: false, historyRead: true });
        };

        /** Records a finished Umrah and saves it; a failed save keeps it waiting. */
        const finish = async (
          progress: ActiveProgress,
          end: Date,
          finishedBy: UmrahFinish
        ): Promise<FinishedUmrah> => {
          const record = buildUmrahRecord({ id: generateId(), progress, end, finishedBy });
          // Kept before the write, so a crash mid-save cannot lose it.
          set({
            activeProgress: null,
            history: [record, ...get().history],
            pendingRecords: [...get().pendingRecords, record],
          });
          return { record, saved: await saveRecord(record.id) };
        };

        // An update that changes nothing sets nothing, so no one is told.
        const updateProgress = (update: (progress: ActiveProgress) => ActiveProgress) => {
          const { activeProgress } = get();
          if (!activeProgress) return;
          const next = update(activeProgress);
          if (next !== activeProgress) set({ activeProgress: next });
        };

        return {
          activeProgress: null,
          history: [],
          historyFailed: false,
          historyRead: false,
          pendingRecords: [],
          isDbInitialized: false,
          selectedGender: null,
          selectedMiqat: null,
          preChecklist: {},

          initializeDb: async () => {
            if (get().isDbInitialized) return;
            // Launch setup awaits this, so a storage fault must not reject.
            try {
              await UmrahDB.initialize();
            } catch (error) {
              safeLogEvent(LOG_EVENT.UMRAH_INITIALIZE_FAILED, {}, error);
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
            updateProgress((progress) => completeStageAt(progress, nowIso()));
          },

          moveToNextStage: () => {
            const { activeProgress } = get();
            if (!activeProgress) return;

            const nextStageIndex = activeProgress.currentStageIndex + 1;
            if (nextStageIndex < UMRAH_STAGES.length) {
              const now = nowIso();
              set({
                activeProgress: {
                  ...withoutRest(closeVisit(activeProgress, now)),
                  currentStageIndex: nextStageIndex,
                  currentStepIndex: 0,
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

            // The step back undoes the rite being left: its visits go and it is
            // unfinished again, so the rite returned to runs on and no two rites
            // overlap. Back in Ihram, nothing is timed yet, so the Umrah is timed
            // by its visits from here.
            const leaving = timedRiteAt(activeProgress.currentStageIndex);
            const undone = [prevStage.id, UMRAH_STAGES[activeProgress.currentStageIndex]?.id];
            const backToUntimed = timedRiteAt(prevStageIndex) === null;
            const now = nowIso();
            set({
              activeProgress: {
                ...withoutRest(activeProgress),
                visits: activeProgress.visits.filter((visit) => visit.rite !== leaving),
                laps:
                  leaving && leaving in activeProgress.laps
                    ? { ...activeProgress.laps, [leaving]: [] }
                    : activeProgress.laps,
                legacyStartedAt: backToUntimed ? null : activeProgress.legacyStartedAt,
                openVisit: null,
                currentStageIndex: prevStageIndex,
                currentStepIndex: prevStage.steps.length - 1,
                completedStages: activeProgress.completedStages.filter(
                  (id) => !undone.includes(id)
                ),
                updatedAt: now,
              },
            });
          },

          reopenRite: () => {
            updateProgress((progress) => {
              const stage = UMRAH_STAGES[progress.currentStageIndex];
              if (!stage || !progress.completedStages.includes(stage.id)) return progress;
              return {
                ...withoutRest(progress),
                currentStepIndex: reopenStepOf(stage, progress.currentStepIndex),
                completedStages: progress.completedStages.filter((id) => id !== stage.id),
                updatedAt: nowIso(),
              };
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

          countLap: () => {
            updateProgress((progress) => {
              const rite = countingRiteOf(progress);
              if (!rite || progress.laps[rite].length >= UMRAH_LAPS) return progress;
              const now = nowIso();
              return {
                ...progress,
                laps: { ...progress.laps, [rite]: [...progress.laps[rite], now] },
                updatedAt: now,
              };
            });
          },

          undoLap: () => {
            updateProgress((progress) => {
              const rite = countingRiteOf(progress);
              if (!rite || progress.laps[rite].length === 0) return progress;
              return {
                ...progress,
                laps: { ...progress.laps, [rite]: progress.laps[rite].slice(0, -1) },
                updatedAt: nowIso(),
              };
            });
          },

          enterRite: () => {
            const { activeProgress } = get();
            const rite = activeProgress && timedRiteAt(activeProgress.currentStageIndex);
            if (!activeProgress || !rite) return () => {};
            // A finished rite is not entered again: its time has ended.
            if (activeProgress.completedStages.includes(rite)) {
              const settled = withoutStaleVisit(activeProgress);
              if (settled !== activeProgress) set({ activeProgress: settled });
              return () => {};
            }

            let entered = activeProgress.openVisit;
            if (entered?.rite !== rite) {
              const now = nowIso();
              entered = { rite, enteredAt: now };
              set({ activeProgress: { ...closeVisit(activeProgress, now), openVisit: entered } });
            }

            const own = entered;
            // Closes only this visit: the next rite's screen may have opened its own.
            // Left after days away, it ends at the last step, not across the absence.
            return () =>
              updateProgress((progress) =>
                progress.openVisit?.rite === own.rite &&
                progress.openVisit.enteredAt === own.enteredAt
                  ? closeVisit(
                      progress,
                      umrahResumeOf(progress, new Date()) === UMRAH_RESUME.LONG_ABSENCE
                        ? progress.updatedAt
                        : nowIso()
                    )
                  : progress
              );
          },

          startRest: () => {
            updateProgress((progress) => {
              // A rest follows a timed rite just finished; Ihram has no end time.
              const rite = timedRiteAt(progress.currentStageIndex);
              if (!rite || !progress.completedStages.includes(rite) || progress.resting) {
                return progress;
              }
              return { ...progress, resting: true, updatedAt: nowIso() };
            });
          },

          dismissTooLong: () => {
            // The answer is the person's last confirmed moment, so `updatedAt`
            // moves: a visit left after an absence ends here.
            updateProgress((progress) =>
              progress.openVisit && !progress.openVisit.asked
                ? {
                    ...progress,
                    openVisit: { ...progress.openVisit, asked: true },
                    updatedAt: nowIso(),
                  }
                : progress
            );
          },

          endRiteAt: (at: Date) => {
            updateProgress((progress) => {
              const rite = timedRiteAt(progress.currentStageIndex);
              const bounds = endTimeBounds(progress, new Date());
              if (!rite || !bounds || progress.openVisit?.rite !== rite) return progress;
              // A visit left open on a finished rite is dropped, never kept as time.
              if (progress.completedStages.includes(rite)) return withoutStaleVisit(progress);
              return completeStageAt(progress, clampToBounds(at, bounds).toISOString());
            });
          },

          completeUmrah: async () => {
            const { activeProgress } = get();
            if (!activeProgress) throw new Error("completeUmrah: no Umrah under way");
            const now = new Date();
            return finish(
              closeVisit(activeProgress, now.toISOString()),
              now,
              UMRAH_FINISH.COMPLETE
            );
          },

          finishFromAbsence: async () => {
            const { activeProgress } = get();
            if (!activeProgress) throw new Error("finishFromAbsence: no Umrah under way");
            const lastStep = activeProgress.updatedAt;
            return finish(
              closeVisit(activeProgress, lastStep),
              new Date(lastStep),
              UMRAH_FINISH.ABSENCE
            );
          },

          resumeFromAbsence: () => {
            const { activeProgress } = get();
            if (!activeProgress) return;
            set({
              activeProgress: {
                ...closeVisit(activeProgress, activeProgress.updatedAt),
                updatedAt: nowIso(),
                resumedAfterAbsence: true,
                // A 2.x start would time the absence too; visits time it from here.
                legacyStartedAt: null,
              },
            });
          },

          correctRecord: async (id, visits) => {
            const record = get().history.find((r) => r.id === id);
            if (!record || !isCorrectable(record)) return false;
            // The correction updates a saved row, so a waiting record is saved first.
            if (get().pendingRecords.some((r) => r.id === id)) return false;
            const corrected = correctUmrahRecord(record, visits, new Date());
            if (correctionChanges(corrected).length === 0) return false;
            try {
              // A row corrected by an earlier call keeps that correction.
              if (!(await UmrahDB.correctRecord(corrected))) return false;
            } catch (error) {
              safeLogEvent(LOG_EVENT.UMRAH_CORRECTION_FAILED, { count: visits.length }, error);
              return false;
            }
            set({ history: get().history.map((r) => (r.id === id ? corrected : r)) });
            return true;
          },

          savePendingRecords: async () => {
            for (const { id } of get().pendingRecords) {
              await saveRecord(id);
            }
            return get().pendingRecords.length === 0;
          },

          resetProgress: () => {
            set({ activeProgress: null });
          },

          loadHistory: () => {
            reading ??= readHistory().finally(() => {
              reading = null;
            });
            return reading;
          },

          markRecordSeen: async (id) => {
            const opened = (record: UmrahRecord) =>
              record.id === id ? { ...record, seen: true } : record;
            const record = get().history.find((each) => each.id === id);
            if (!record || record.seen) return;
            const waiting = get().pendingRecords.some((each) => each.id === id);
            set({
              history: get().history.map(opened),
              pendingRecords: get().pendingRecords.map(opened),
            });
            // A waiting record is written seen when it is saved.
            if (waiting) return;
            await writeSeen(id);
          },

          setSelectedGender: (gender: Gender) => {
            set({ selectedGender: gender });
          },

          setSelectedMiqat: (miqat: MiqatId) => {
            set({ selectedMiqat: miqat });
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
            const now = (screenshotNow() ?? new Date()).toISOString();
            set({ activeProgress: freshProgress(now, seed) });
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
      withPersistReadLog({
        name: UMRAH_GUIDE_STORAGE.KEY,
        storage: createJSONStorage(() =>
          withPersistWriteLog(PERSIST_STORE.UMRAH_GUIDE, seededStoreStorage())
        ),
        version: UMRAH_GUIDE_STORAGE.VERSION,
        migrate: (persisted, version) => {
          const state = persisted as Omit<Partial<UmrahGuideState>, "activeProgress"> & {
            activeProgress?: StoredProgress | null;
          };
          const stored = state.activeProgress ?? null;
          // A shape it cannot read loses only the Umrah, not what waits to be saved.
          try {
            return { ...state, activeProgress: stored && upgradeProgress(stored) };
          } catch {
            logPersistFailure(PERSIST_STORE.UMRAH_GUIDE, PERSIST_FAILURE.REPAIR, version);
            return { ...state, activeProgress: null };
          }
        },
        // Every launch passes here, migrated or not: an Umrah whose counts
        // cannot be read is dropped alone, and what waits to be saved stays.
        merge: (persisted, current) => {
          const state = persisted as Partial<UmrahGuideState> | undefined;
          if (state?.activeProgress && !lapsReadable(state.activeProgress.laps)) {
            logPersistFailure(
              PERSIST_STORE.UMRAH_GUIDE,
              PERSIST_FAILURE.REPAIR,
              UMRAH_GUIDE_STORAGE.VERSION
            );
            return { ...current, ...state, activeProgress: null };
          }
          const activeProgress = state?.activeProgress && withoutStaleVisit(state.activeProgress);
          return { ...current, ...state, ...(activeProgress ? { activeProgress } : {}) };
        },
        partialize: (state) => ({
          activeProgress: state.activeProgress,
          pendingRecords: state.pendingRecords,
          selectedGender: state.selectedGender,
          selectedMiqat: state.selectedMiqat,
          preChecklist: state.preChecklist,
        }),
      })
    )
  )
);
