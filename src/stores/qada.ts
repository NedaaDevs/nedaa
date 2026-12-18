import { withPersistWriteLog } from "@/utils/persistWriteLog";
import { safeLogEvent } from "@/utils/safeLogEvent";
import { LOG_EVENT } from "@/constants/LogEvents";
import { withPersistReadLog } from "@/utils/persistRead";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { create } from "zustand";
import { seededStoreStorage } from "@/screenshot-mode/shotStorage";
import { createJSONStorage, devtools, persist } from "zustand/middleware";

// Services
import { QadaDB } from "@/services/qada-db";
import {
  QADA_ENTRY_STATUS,
  QADA_ENTRY_TYPE,
  QADA_REMINDER_TYPE,
  type QadaReminderType,
} from "@/constants/Qada";

// Utils
import { mapSnakeToCamel } from "@/utils/caseConversion";

// Utils
import { scheduleQadaNotifications } from "@/utils/qadaNotificationScheduler";
import i18next from "@/localization/i18n";

// Stores
import { useNotificationStore } from "@/stores/notification";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { useScreenshotStore } from "@/stores/screenshotStore";

// Screenshot mode
import { SCREENSHOT_NOW_MS, screenshotNow } from "@/screenshot-mode/clock";
import { selectScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import type { QadaSeed } from "@/screenshot-mode/presets/qada";

// Types
import type {
  DeletedQadaEntry,
  EditedQadaEntry,
  QadaEntryChange,
  QadaHistory,
  QadaSettings,
} from "@/services/qada-db";

// iOS widgets read the Qada tables directly, so each write asks WidgetKit to reload
// them; a load that wrote nothing leaves the reload budget alone. A no-op on Android.
import { reloadQadaWidgets } from "expo-widget";
import { BOOKING_REASON } from "@/constants/logEvents/booking";

// Resolved at call time: the snapshot module reads this store, so a static import
// would close a cycle. Fire-and-forget — the snapshot must never block a store action.
// require, not import(): a dynamic import throws inside the Jest VM, which has no
// ES-module loader, so the wiring below would be untestable.
const syncWidgetSnapshot = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const m = require("@/services/widgetSnapshot") as typeof import("@/services/widgetSnapshot");
  void m.syncWidgetSnapshot();
};

/**
 * Writes the reminder schedule for the current settings and count, or cancels it
 * when reminders are off. Never rejects: a failure is logged.
 */
const runReminderSync = async () => {
  try {
    // The scheduler reads the stored settings and count when the run starts.
    await scheduleQadaNotifications(
      i18next.t,
      useNotificationStore.getState().settings,
      useCustomSoundsStore.getState().customSounds,
      BOOKING_REASON.QADA_CHANGED
    );
  } catch (error) {
    safeLogEvent(LOG_EVENT.QADA_STORE_REMINDER_SYNC_FAILED, {}, error);
  }
};

let syncRunning: Promise<void> | null = null;
let syncQueued: Promise<void> | null = null;

const startReminderSync = (): Promise<void> => {
  syncRunning = runReminderSync().finally(() => {
    syncRunning = null;
  });
  return syncRunning;
};

/**
 * One sync runs at a time. Calls made while one runs share a single follow-up,
 * which reads the state as it is then, so the schedule ends on the latest count.
 * Resolves once a sync that started after this call has finished.
 */
const syncQadaNotifications = (): Promise<void> => {
  if (syncQueued) return syncQueued;
  if (!syncRunning) return startReminderSync();
  syncQueued = syncRunning.then(() => {
    syncQueued = null;
    return startReminderSync();
  });
  return syncQueued;
};

/**
 * Starts a sync without waiting for it: a write is done once its row and state
 * are, and a slow or stuck notification center must not hold it.
 */
const syncQadaNotificationsLater = (): void => {
  syncQadaNotifications().catch((error: unknown) =>
    safeLogEvent(LOG_EVENT.QADA_STORE_REMINDER_SYNC_FAILED, {}, error)
  );
};

export type QadaState = {
  // Data
  totalMissed: number;
  totalCompleted: number;
  totalOriginal: number;
  history: QadaHistory[];
  pendingEntries: QadaHistory[];
  /** Writes that changed the data this session; a reader holding a result checks it. */
  writes: number;
  /** Whether the batches have been read this session; they are not persisted. */
  loaded: boolean;
  isLoading: boolean;
  hasError: boolean;
  errorMessage: string;

  // Settings
  reminderType: QadaReminderType;
  reminderDays: number | null;
  customDate: string | null;
  privacyMode: boolean;
  /** The reminder's turn-off is not yet on disk; a saved reminder type settles it. */
  reminderOffPending: boolean;

  // Actions
  loadData: () => Promise<void>;
  /** Reloads when the database's totals differ from the store's. */
  reloadIfChanged: () => Promise<boolean>;
  /** Reloads after the widget's taps changed the tables, even with equal totals. */
  reloadAfterWidgetWrite: () => Promise<boolean>;
  /** Owes `count` more days, named by a note or by the Hijri year of their Ramadan. */
  addMissed: (count: number, notes?: string, ramadanYear?: number) => Promise<boolean>;
  updateSettings: (
    settings: Partial<Omit<QadaSettings, "id" | "created_at" | "updated_at">>
  ) => Promise<boolean>;
  loadHistory: (limit?: number) => Promise<void>;
  loadPendingEntries: () => Promise<void>;
  /** Makes up one day; resolves to its ledger id, or null when nothing was recorded. */
  completeEntry: (id: number) => Promise<number | null>;
  /** Makes up every day left on a batch; resolves to its ledger id, or null when nothing was recorded. */
  completeSpecificEntry: (id: number) => Promise<number | null>;
  completeAllEntries: () => Promise<boolean>;
  deleteEntryWithUndo: (id: number) => Promise<DeletedQadaEntry | null>;
  restoreDeletedEntry: (deleted: DeletedQadaEntry) => Promise<boolean>;
  /** Rewrite an open batch as it was opened; resolves to what Undo needs, or null. */
  updateEntry: (opened: QadaHistory, change: QadaEntryChange) => Promise<EditedQadaEntry | null>;
  restoreEditedEntry: (edited: EditedQadaEntry) => Promise<boolean>;
  /** Unrecords a made-up day; it is owed again, on `batchId` while that batch is kept. */
  restoreDay: (completionId: number, batchId?: number) => Promise<boolean>;
  resetAll: () => Promise<boolean>;
  clearError: () => void;
  seedScreenshotState: (seed: QadaSeed) => void;

  // Computed
  getRemaining: () => number;
};

const wrote = (state: QadaState) => ({ writes: state.writes + 1 });

// An unread store loads in full when the Qada screen first opens.
const reloadable = (state: QadaState) =>
  state.loaded && !selectScreenshotSeed(useScreenshotStore.getState(), "qada");

// Another writer's change invalidates the app's Undo offer.
const reloadAfterWrite = async (
  get: () => QadaState,
  set: (partial: (state: QadaState) => Partial<QadaState>) => void
) => {
  await get().loadData();
  set(wrote);
};

export const useQadaStore = create<QadaState>()(
  devtools(
    persist(
      (set, get) => ({
        // Initial state
        totalMissed: 0,
        totalCompleted: 0,
        totalOriginal: 0,
        history: [],
        pendingEntries: [],
        writes: 0,
        loaded: false,
        isLoading: false,
        hasError: false,
        errorMessage: "",

        // Initial settings
        reminderType: QADA_REMINDER_TYPE.NONE,
        reminderOffPending: false,
        reminderDays: null,
        customDate: null,
        privacyMode: false,

        /**
         * Load Qada data from database
         */
        loadData: async () => {
          // In screenshot mode the qada SQLite store is empty; reading from it
          // would clobber the seeded dashboard set by seedScreenshotState().
          // The screen owns seeding, so skip the DB read entirely here.
          if (selectScreenshotSeed(useScreenshotStore.getState(), "qada")) {
            return;
          }

          try {
            set({ isLoading: true, hasError: false, errorMessage: "" });

            // Initialize database if not already done
            await QadaDB.initialize();

            // Load fast data
            const fastData = await QadaDB.getQadaFast();
            if (fastData) {
              const totalOriginal = fastData.total_missed + fastData.total_completed;

              set({
                totalMissed: fastData.total_missed,
                totalCompleted: fastData.total_completed,
                totalOriginal: totalOriginal,
              });
            }

            // Load settings
            const settings = await QadaDB.getSettings();
            if (settings) {
              set({
                reminderType: settings.reminder_type,
                reminderDays: settings.reminder_days,
                customDate: settings.custom_date,
                privacyMode: settings.privacy_mode === 1,
              });
            }

            // Every batch: the open ones and the counts read from it span all of them.
            const history = await QadaDB.getHistory();
            set({ history });

            // Load pending entries
            const pendingEntries = await QadaDB.getPendingEntries();
            set({ pendingEntries, loaded: true });

            // The reminder schedule follows the data; nothing here waits for it.
            syncQadaNotificationsLater();

            set({ isLoading: false });
            syncWidgetSnapshot();
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_LOAD_FAILED, {}, error);
            set({
              hasError: true,
              errorMessage: error instanceof Error ? error.message : "Failed to load Qada data",
              isLoading: false,
            });
          }
        },

        reloadIfChanged: async () => {
          const state = get();
          if (!reloadable(state)) return false;
          const fast = await QadaDB.getQadaFast();
          const same =
            fast?.total_missed === state.totalMissed &&
            fast?.total_completed === state.totalCompleted;
          if (!fast || same) return false;
          await reloadAfterWrite(get, set);
          return true;
        },

        // A record and its Undo leave the totals equal but still rewrite the rows.
        reloadAfterWidgetWrite: async () => {
          if (!reloadable(get())) return false;
          await reloadAfterWrite(get, set);
          return true;
        },

        /**
         * Add missed fasts
         */
        addMissed: async (count: number, notes?: string, ramadanYear?: number) => {
          try {
            set({ isLoading: true, hasError: false, errorMessage: "" });

            const success = await QadaDB.addMissedFasts(count, notes, ramadanYear);
            if (success) {
              const state = get();
              set({
                totalMissed: state.totalMissed + count,
                totalOriginal: state.totalOriginal + count,
                ...wrote(state),
              });

              // Reload history and pending entries
              await get().loadHistory();
              await get().loadPendingEntries();

              // Sync notifications with new count
              syncQadaNotificationsLater();
              syncWidgetSnapshot();
              reloadQadaWidgets();
            }

            set({ isLoading: false });
            return success;
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_ADD_FAILED, { count }, error);
            set({
              hasError: true,
              errorMessage: error instanceof Error ? error.message : "Failed to add missed fasts",
              isLoading: false,
            });
            return false;
          }
        },

        /**
         * Update settings
         */
        updateSettings: async (
          settings: Partial<Omit<QadaSettings, "id" | "created_at" | "updated_at">>
        ) => {
          // A reminder type settles an owed turn-off. Claimed before the write, so a
          // turn-off already queued commits first and this choice lands last.
          const settlesTurnOff = settings.reminder_type !== undefined && get().reminderOffPending;
          if (settlesTurnOff) set({ reminderOffPending: false });
          let written = false;
          try {
            set({ isLoading: true, hasError: false, errorMessage: "" });

            const success = await QadaDB.updateSettings(settings);
            written = success;
            if (!success && settlesTurnOff) set({ reminderOffPending: true });
            if (success) {
              // Map snake_case DB fields to camelCase state properties using utility
              const mappedSettings = mapSnakeToCamel(settings, {
                reminder_type: "reminderType",
                reminder_days: "reminderDays",
                custom_date: "customDate",
                privacy_mode: (val: number) => val === 1, // Convert to boolean for privacyMode
              });

              set((state) => ({
                ...state,
                ...Object.fromEntries(
                  Object.entries(mappedSettings).map(([key, value]) => [
                    key,
                    value !== undefined ? value : state[key as keyof typeof state],
                  ])
                ),
              }));

              // Sync notifications after settings update
              await syncQadaNotifications();
            }

            set({ isLoading: false });
            return success;
          } catch (error) {
            safeLogEvent(
              LOG_EVENT.QADA_STORE_SETTINGS_FAILED,
              { count: Object.keys(settings ?? {}).length },
              error
            );
            if (settlesTurnOff && !written) set({ reminderOffPending: true });
            set({
              hasError: true,
              errorMessage: error instanceof Error ? error.message : "Failed to update settings",
              isLoading: false,
            });
            return false;
          }
        },

        /**
         * Load history
         */
        loadHistory: async (limit?: number) => {
          try {
            const history = await QadaDB.getHistory(limit);
            set({ history });
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_HISTORY_LOAD_FAILED, {}, error);
          }
        },

        /**
         * Load pending entries
         */
        loadPendingEntries: async () => {
          try {
            const pendingEntries = await QadaDB.getPendingEntries();
            set({ pendingEntries });
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_PENDING_LOAD_FAILED, {}, error);
          }
        },

        /**
         * Complete an entry (swipe left action)
         */
        completeEntry: async (id: number) => {
          try {
            const state = get();
            safeLogEvent(LOG_EVENT.QADA_STORE_COMPLETE_BEFORE, {
              id,
              missed: state.totalMissed,
              completed: state.totalCompleted,
              remaining: state.getRemaining(),
            });

            const completionId = await QadaDB.completeOneDayFromEntry(id);
            if (completionId !== null) {
              set(wrote);
              reloadQadaWidgets();
              // Reloads totals and entries, and syncs the reminder with them
              await get().loadData();

              const newState = get();
              safeLogEvent(LOG_EVENT.QADA_STORE_COMPLETE_AFTER, {
                id,
                missed: newState.totalMissed,
                completed: newState.totalCompleted,
                remaining: newState.getRemaining(),
                count: newState.pendingEntries.length,
              });
            }
            return completionId;
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_COMPLETE_ONE_FAILED, { id, count: 1 }, error);
            return null;
          }
        },

        completeSpecificEntry: async (id: number) => {
          try {
            const completionId = await QadaDB.completeAllDaysFromEntry(id);
            if (completionId !== null) {
              set(wrote);
              reloadQadaWidgets();
              // Reloads totals and entries, and syncs the reminder with them
              await get().loadData();
            }
            return completionId;
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_COMPLETE_BATCH_FAILED, { id }, error);
            return null;
          }
        },

        /**
         * Complete all pending entries (full swipe action)
         */
        completeAllEntries: async () => {
          let batchCount = 0;
          try {
            const state = get();
            const pendingEntries = state.pendingEntries;
            batchCount = pendingEntries.length;

            // Complete all pending entries
            for (const entry of pendingEntries) {
              await QadaDB.completeAllDaysFromEntry(entry.id);
            }
            set(wrote);
            reloadQadaWidgets();

            // Reloads totals and entries, and syncs the reminder with them
            await get().loadData();
            return true;
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_COMPLETE_ALL_FAILED, { count: batchCount }, error);
            return false;
          }
        },

        deleteEntryWithUndo: async (id) => {
          try {
            const deleted = await QadaDB.deleteEntryWithUndo(id);
            if (deleted) {
              set(wrote);
              reloadQadaWidgets();
              await get().loadData();
            }
            return deleted;
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_DELETE_FAILED, { id }, error);
            return null;
          }
        },

        restoreDeletedEntry: async (deleted) => {
          try {
            const restored = await QadaDB.restoreDeletedEntry(deleted);
            if (restored) {
              set(wrote);
              reloadQadaWidgets();
              await get().loadData();
            }
            return restored;
          } catch (error) {
            safeLogEvent(
              LOG_EVENT.QADA_STORE_RESTORE_DELETED_FAILED,
              { id: deleted.entry.id, count: deleted.removed },
              error
            );
            return false;
          }
        },

        updateEntry: async (opened, change) => {
          try {
            const edited = await QadaDB.updateEntry(opened, change);
            if (edited) {
              set(wrote);
              reloadQadaWidgets();
              await get().loadData();
            }
            return edited;
          } catch (error) {
            safeLogEvent(
              LOG_EVENT.QADA_STORE_EDIT_FAILED,
              { id: opened.id, count: change.count },
              error
            );
            return null;
          }
        },

        restoreEditedEntry: async (edited) => {
          try {
            const restored = await QadaDB.restoreEditedEntry(edited);
            if (restored) {
              set(wrote);
              reloadQadaWidgets();
              await get().loadData();
            }
            return restored;
          } catch (error) {
            safeLogEvent(
              LOG_EVENT.QADA_STORE_RESTORE_EDITED_FAILED,
              { id: edited.entry.id, count: edited.entry.count },
              error
            );
            return false;
          }
        },

        restoreDay: async (completionId, batchId) => {
          try {
            const success = await QadaDB.restoreCompletion(completionId, batchId);
            if (success) {
              set(wrote);
              reloadQadaWidgets();
              await get().loadData();
            }
            return success;
          } catch (error) {
            safeLogEvent(
              LOG_EVENT.QADA_STORE_RESTORE_COMPLETION_FAILED,
              { completion_id: completionId, batch_id: batchId ?? 0 },
              error
            );
            return false;
          }
        },

        /**
         * Reset all Qada data
         */
        resetAll: async () => {
          try {
            set({ isLoading: true, hasError: false, errorMessage: "" });

            const success = await QadaDB.resetAll();
            if (success) {
              set((state) => ({
                totalMissed: 0,
                totalCompleted: 0,
                totalOriginal: 0,
                history: [],
                pendingEntries: [],
                ...wrote(state),
              }));

              // Queued behind any sync in flight; a zero count cancels the reminder.
              await syncQadaNotifications();
              syncWidgetSnapshot();
              reloadQadaWidgets();
            }

            set({ isLoading: false });
            return success;
          } catch (error) {
            safeLogEvent(LOG_EVENT.QADA_STORE_RESET_FAILED, {}, error);
            set({
              hasError: true,
              errorMessage: error instanceof Error ? error.message : "Failed to reset data",
              isLoading: false,
            });
            return false;
          }
        },

        /**
         * Clear error state
         */
        clearError: () => {
          set({ hasError: false, errorMessage: "" });
        },

        /**
         * Populate in-memory state for App Store screenshots. Screenshot mode
         * runs against an empty SQLite store, so the screen would otherwise
         * render zeros and the "no entries yet" empty state. This derives a
         * believable populated dashboard from the preset's per-prayer missed
         * counts without touching the database or scheduling notifications.
         */
        seedScreenshotState: (seed) => {
          const perEntry =
            "batches" in seed
              ? seed.batches
              : [seed.fajr, seed.dhuhr, seed.asr, seed.maghrib, seed.isha].filter(
                  (count) => count > 0
                );

          const totalMissed = perEntry.reduce((sum, count) => sum + count, 0);
          // A per-prayer seed names no made-up days, so it shows 60% done.
          const totalCompleted = "batches" in seed ? seed.completed : Math.round(totalMissed * 0.6);
          const totalOriginal = totalMissed + totalCompleted;

          // A day before the shot's moment, so the history reads as recent.
          const now = screenshotNow()?.getTime() ?? SCREENSHOT_NOW_MS;
          const baseTime = now - 86_400_000;
          const pendingEntries: QadaHistory[] = perEntry.map((count, index) => {
            // Space entries a few days apart so the list reads as real history.
            const createdAt = new Date(baseTime - index * 3 * 86_400_000).toISOString();
            return {
              id: index + 1,
              count,
              type: QADA_ENTRY_TYPE.ADDED,
              status: QADA_ENTRY_STATUS.PENDING,
              notes: null,
              created_at: createdAt,
              updated_at: createdAt,
            };
          });

          set({
            totalMissed,
            totalCompleted,
            totalOriginal,
            pendingEntries,
            history: pendingEntries,
            loaded: true,
            isLoading: false,
            hasError: false,
            errorMessage: "",
          });
        },

        /**
         * Get remaining fasts count
         */
        getRemaining: () => {
          const state = get();
          return Math.max(0, state.totalMissed);
        },
      }),
      withPersistReadLog({
        name: PERSIST_STORE.QADA,
        storage: createJSONStorage(() =>
          withPersistWriteLog(PERSIST_STORE.QADA, seededStoreStorage())
        ),
        partialize: (state) => ({
          totalMissed: state.totalMissed,
          totalCompleted: state.totalCompleted,
          totalOriginal: state.totalOriginal,
          reminderType: state.reminderType,
          reminderDays: state.reminderDays,
          customDate: state.customDate,
          privacyMode: state.privacyMode,
          reminderOffPending: state.reminderOffPending,
        }),
      })
    )
  )
);

export default useQadaStore;
