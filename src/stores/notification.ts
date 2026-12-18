import { create } from "zustand";
import { devtools, persist, createJSONStorage } from "zustand/middleware";
import Storage from "expo-sqlite/kv-store";

// Utils
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";
import {
  cancelAllAlerts,
  scheduleAllNotifications,
  shouldReschedule,
} from "@/utils/notificationScheduler";
import { buildUsedSoundsSet } from "@/utils/customSoundManager";
import { singleFlight } from "@/utils/singleFlight";
import { turnOffSilencedAlerts } from "@/utils/silencedAlerts";

// Stores
import locationStore from "@/stores/location";
import prayerTimesStore from "@/stores/prayerTimes";
import { clearTransientSchedulingState } from "@/stores/notificationTransientState";

// Types
import {
  AthkarNotificationSettings,
  ConfigForType,
  getEffectiveConfig,
  type NotificationAction,
  type NotificationDefaults,
  type NotificationSettings,
  type PrayerNotificationType,
  type NotificationState,
  type OtherTimingId,
  type OtherTimingNotifications,
  type DuhaTimePreference,
  type SchedulingResult,
} from "@/types/notification";
import { OTHER_TIMING } from "@/constants/Prayer";
import { SchedulingSkipReason } from "@/enums/notifications";
import { Platform } from "react-native";

// Constants
import { ATHKAR_TYPE } from "@/constants/Athkar";
import { DEFAULT_ATHAN_SOUND } from "@/constants/sounds";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { PlatformType } from "@/enums/app";
import { AppLogger } from "@/utils/appLogger";
import {
  BOOKING_KIND,
  BOOKING_LOG_EVENT,
  BOOKING_REASON,
  type BookingReason,
} from "@/constants/logEvents/booking";
import { NOTIFICATION_STORE_KEY } from "@/constants/DB";
import { reportFailedRead } from "@/utils/persistRead";

const log = AppLogger.create("notifications");

export type NotificationStore = NotificationState & NotificationAction;

// Seats a config at overrides[prayerId][type]. What the caller resolves into `config`
// is what distinguishes a merging write from a replacing one.
const writeOverride = <T extends PrayerNotificationType>(
  settings: NotificationSettings,
  prayerId: string,
  type: T,
  config: Partial<ConfigForType<T>>
): NotificationSettings => ({
  ...settings,
  overrides: {
    ...settings.overrides,
    [prayerId]: { ...settings.overrides[prayerId], [type]: config },
  },
});

const removeOverride = (
  settings: NotificationSettings,
  prayerId: string,
  type: PrayerNotificationType
): NotificationSettings => {
  const remainingTypes = { ...settings.overrides[prayerId] };
  delete remainingTypes[type];

  const overrides = { ...settings.overrides };

  // A prayer whose last overridden type is gone leaves no entry behind.
  if (Object.keys(remainingTypes).length > 0) {
    overrides[prayerId] = remainingTypes;
  } else {
    delete overrides[prayerId];
  }

  return { ...settings, overrides };
};

// Debts recorded so far; a run settles the debt only if none arrived since.
let debtsRecorded = 0;

// True when nothing is owed, or an open batch (a sheet's edit session) books on its close.
const bookingSettled = (state: NotificationStore): boolean =>
  state.batchDepth > 0 || !state.pendingReschedule;

// The latest caller's reason; a run reads it as it starts.
let requestedReason: BookingReason = BOOKING_REASON.OTHER;

const withReason =
  (run: () => Promise<SchedulingResult>) =>
  (reason: BookingReason = BOOKING_REASON.OTHER): Promise<SchedulingResult> => {
    requestedReason = reason;
    return run();
  };

// Runs the scheduler and clears the debt it covered; a failed run owes one,
// which the next return to the app pays.
const rescheduleAndSettle = async (
  get: () => NotificationStore,
  set: (partial: Pick<NotificationStore, "pendingReschedule">) => void,
  reason: BookingReason
): Promise<void> => {
  const debtsBefore = debtsRecorded;
  const result = await get().scheduleAllNotifications(reason);
  if (!result.success) {
    set({ pendingReschedule: true });
  } else if (debtsRecorded === debtsBefore && get().pendingReschedule) {
    set({ pendingReschedule: false });
  }
};

const defaultSettings: NotificationSettings = {
  enabled: true,
  defaults: {
    prayer: {
      enabled: true,
      sound: DEFAULT_ATHAN_SOUND,
      vibration: true,
    },
    iqama: {
      enabled: false,
      sound: "iqama1",
      vibration: true,
      timing: 10,
    },
    preAthan: {
      enabled: false,
      sound: "tasbih",
      vibration: false,
      timing: 15,
    },
    qada: {
      enabled: false,
      sound: "tasbih",
      vibration: true,
    },
  },
  overrides: {
    // Set Maghrib iqama to 5 minutes by default
    maghrib: {
      iqama: {
        timing: 5,
      },
    },
  },
};

// A fresh install's stored value (Maghrib's 5-minute Iqama), while that
// type's defaults are still a fresh install's.
export const seededOverride = <T extends PrayerNotificationType>(
  prayerId: string,
  type: T,
  defaults: NotificationDefaults
): Partial<ConfigForType<T>> => {
  const fresh: Record<string, unknown> = defaultSettings.defaults[type];
  const current: Record<string, unknown> = defaults[type];
  const freshDefaults =
    Object.keys(fresh).length === Object.keys(current).length &&
    Object.entries(fresh).every(([field, value]) => current[field] === value);
  return freshDefaults ? (defaultSettings.overrides[prayerId]?.[type] ?? {}) : {};
};

const defaultOtherTimingNotifications: OtherTimingNotifications = {
  [OTHER_TIMING.ISHRAQ]: false,
  [OTHER_TIMING.DUHA]: false,
  [OTHER_TIMING.MIDNIGHT]: false,
  [OTHER_TIMING.FIRST_THIRD]: false,
  [OTHER_TIMING.LAST_THIRD]: false,
  [OTHER_TIMING.IMSAK]: false,
};

const defaultDuhaTime: DuhaTimePreference = {
  hour: 9,
  minute: 0,
};

// Android's native player takes its audio stream from the store.
const syncNativeAudioStreams = (
  state: Pick<NotificationStore, "athanAudioStream" | "iqamaAudioStream">
): void => {
  if (Platform.OS !== "android") return;
  import("expo-alarm")
    .then(({ setAthanAudioStream, setIqamaAudioStream }) => {
      setAthanAudioStream(state.athanAudioStream ?? "media");
      setIqamaAudioStream(state.iqamaAudioStream ?? "media");
    })
    .catch((e) => {
      log.w("Store", `native audio-stream pref sync failed: ${e?.message ?? e}`);
    });
};

export const useNotificationStore = create<NotificationStore>()(
  devtools(
    persist(
      (set, get) => ({
        settings: defaultSettings,
        isScheduling: false,
        batchDepth: 0,
        pendingReschedule: false,
        lastScheduledDate: null,
        migrationVersion: 0,
        morningNotification: {
          type: ATHKAR_TYPE.MORNING,
          enabled: false,
          hour: 6, // AM
          minute: 0,
        },
        eveningNotification: {
          type: ATHKAR_TYPE.EVENING,
          enabled: false,
          hour: 12, // PM
          minute: 0,
        },
        fullAthanPlayback: false,
        athanAudioStream: "media" as const,
        fullIqamaPlayback: false,
        iqamaAudioStream: "media" as const,
        otherTimingNotifications: defaultOtherTimingNotifications,
        duhaTime: defaultDuhaTime,

        updateOtherTimingNotification: async (id: OtherTimingId, enabled: boolean) => {
          set((state) => ({
            otherTimingNotifications: {
              ...state.otherTimingNotifications,
              [id]: enabled,
            },
          }));
          await get().requestReschedule();
        },

        updateDuhaTime: async (hour: number, minute: number) => {
          set({ duhaTime: { hour, minute } });
          if (get().otherTimingNotifications.duha) {
            await get().requestReschedule();
          }
        },

        updateFullAthanPlayback: async (enabled) => {
          set({ fullAthanPlayback: enabled });
          await get().requestReschedule();
        },

        updateAthanAudioStream: async (stream) => {
          set({ athanAudioStream: stream });
          if (Platform.OS === PlatformType.ANDROID) {
            const { setAthanAudioStream } = await import("expo-alarm");
            setAthanAudioStream(stream);
          }
        },

        updateFullIqamaPlayback: async (enabled) => {
          set({ fullIqamaPlayback: enabled });
          await get().requestReschedule();
        },

        updateIqamaAudioStream: async (stream) => {
          set({ iqamaAudioStream: stream });
          if (Platform.OS === PlatformType.ANDROID) {
            const { setIqamaAudioStream } = await import("expo-alarm");
            setIqamaAudioStream(stream);
          }
        },

        updateDefault: async (type, field, value) => {
          set((state) => ({
            settings: {
              ...state.settings,
              defaults: {
                ...state.settings.defaults,
                [type]: { ...state.settings.defaults[type], [field]: value },
              },
            },
          }));

          await get().requestReschedule();
        },

        updateOverride: async <T extends PrayerNotificationType, K extends keyof ConfigForType<T>>(
          prayerId: string,
          type: T,
          field: K,
          value: ConfigForType<T>[K]
        ) => {
          const { settings } = get();
          const stored: Partial<ConfigForType<T>> = settings.overrides[prayerId]?.[type] ?? {};
          // A value equal to the default is no override, so the field is dropped,
          // unless a fresh-install seed holds another value there.
          const seed: Partial<ConfigForType<T>> = seededOverride(prayerId, type, settings.defaults);
          const isDefault =
            settings.defaults[type][field] === value &&
            (seed[field] === undefined || seed[field] === value);
          if (isDefault ? stored[field] === undefined : stored[field] === value) return;

          const config: Partial<ConfigForType<T>> = { ...stored };
          if (isDefault) {
            delete config[field];
          } else {
            config[field] = value;
          }

          set((state) => ({
            settings:
              Object.keys(config).length > 0
                ? writeOverride(state.settings, prayerId, type, config)
                : removeOverride(state.settings, prayerId, type),
          }));

          await get().requestReschedule();
        },

        replaceOverride: async (prayerId, type, config) => {
          // A config that keeps no field leaves nothing to override.
          if (Object.keys(config).length === 0) {
            await get().resetOverride(prayerId, type);
            return;
          }

          set((state) => ({
            settings: writeOverride(state.settings, prayerId, type, config),
          }));

          await get().requestReschedule();
        },

        resetOverride: async (prayerId, type) => {
          // Nothing stored means nothing changes, so nothing is owed.
          if (get().settings.overrides[prayerId]?.[type] === undefined) return;

          set((state) => ({ settings: removeOverride(state.settings, prayerId, type) }));

          await get().requestReschedule();
        },

        applyToAllPrayers: async (prayerId) => {
          await get().withBatch(async () => {
            set((state) => {
              const { defaults, overrides } = state.settings;
              const effective = <T extends PrayerNotificationType>(type: T) =>
                getEffectiveConfig(prayerId, type, defaults, overrides);
              // A new overridable type fails to compile here until it is listed.
              const applied = {
                prayer: effective(NOTIFICATION_TYPE.PRAYER),
                iqama: effective(NOTIFICATION_TYPE.IQAMA),
                preAthan: effective(NOTIFICATION_TYPE.PRE_ATHAN),
              } satisfies Pick<NotificationDefaults, PrayerNotificationType>;
              return {
                settings: {
                  ...state.settings,
                  defaults: { ...defaults, ...applied },
                  overrides: {},
                },
              };
            });
            await get().requestReschedule();
          });
          // A failed booking stays owed; the caller says so rather than claim success.
          return bookingSettled(get());
        },

        withBatch: async (run) => {
          set((state) => ({ batchDepth: state.batchDepth + 1 }));

          let runFailed = false;
          try {
            return await run();
          } catch (error) {
            runFailed = true;
            throw error;
          } finally {
            const depth = Math.max(0, get().batchDepth - 1);
            set({ batchDepth: depth });

            // Only the outermost batch pays, and only for writes that happened. The debt
            // is cleared once the scheduler confirms, not before: a failed run has
            // already cancelled everything, so the work is still owed.
            if (depth === 0 && get().pendingReschedule) {
              try {
                await rescheduleAndSettle(get, set, BOOKING_REASON.SETTINGS_CHANGED);
              } catch (error) {
                // The run's own error is the one the caller needs.
                if (!runFailed) throw error;
                AppLogger.event(
                  BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
                  { kind: BOOKING_KIND.PRAYER_TIMES, reason: BOOKING_REASON.SETTINGS_CHANGED },
                  error
                );
              }
            }
          }
        },

        requestReschedule: async () => {
          if (get().batchDepth > 0) {
            debtsRecorded += 1;
            set({ pendingReschedule: true });
            return;
          }

          // A full reschedule covers whatever a previous failed flush still owed.
          await rescheduleAndSettle(get, set, BOOKING_REASON.SETTINGS_CHANGED);
        },

        // Runs cancel and rebuild every notification; two at once can duplicate them.
        scheduleAllNotifications: withReason(
          singleFlight(async (): Promise<SchedulingResult> => {
            // Read before any await: a run queued behind this one sets the next reason.
            const reason = requestedReason;
            // A screenshot build runs on a frozen clock, so every time to schedule is past.
            if (IS_SCREENSHOT_MODE) {
              AppLogger.event(BOOKING_LOG_EVENT.ALERTS_SKIPPED, {
                reason,
                skip: SchedulingSkipReason.SCREENSHOT_MODE,
              });
              return {
                success: true,
                scheduledCount: 0,
                skipReason: SchedulingSkipReason.SCREENSHOT_MODE,
              };
            }
            const {
              settings,
              morningNotification,
              eveningNotification,
              fullAthanPlayback,
              fullIqamaPlayback,
              otherTimingNotifications,
              duhaTime,
            } = get();
            // The in-app switch is gone; a stored false means `finishAlertsSwitchRemoval`
            // has not yet turned off what it silenced, so nothing is booked until it does.
            if (settings.enabled === false) {
              try {
                await cancelAllAlerts();
              } catch (error) {
                // The booking stays owed for the next run.
                AppLogger.event(
                  BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
                  { kind: BOOKING_KIND.PRAYER_TIMES, reason },
                  error
                );
                const failure = error instanceof Error ? error : undefined;
                return { success: false, scheduledCount: 0, error: failure };
              }
              AppLogger.event(BOOKING_LOG_EVENT.ALERTS_SKIPPED, {
                reason,
                skip: SchedulingSkipReason.ALERTS_SWITCH_PENDING,
              });
              return {
                success: true,
                scheduledCount: 0,
                skipReason: SchedulingSkipReason.ALERTS_SWITCH_PENDING,
              };
            }

            set({ isScheduling: true });

            try {
              const timezone = locationStore.getState().locationDetails.timezone;

              // Get two weeks worth of prayer data
              const prayersData = prayerTimesStore.getState().twoWeeksTimings;

              const result = await scheduleAllNotifications(
                settings,
                {
                  morningNotification,
                  eveningNotification,
                },
                prayersData,
                timezone,
                true,
                { fullAthanPlayback, fullIqamaPlayback },
                { reason },
                otherTimingNotifications,
                duhaTime
              );

              // The scheduler logged the run: its counts, refusals or failure.
              if (result.success) {
                set({ lastScheduledDate: new Date().toISOString() });
              }
              return result;
            } finally {
              set({ isScheduling: false });
            }
          })
        ),

        rescheduleIfNeeded: async (force = false) => {
          if (get().isScheduling) return;

          // A booking owed outside an edit session runs even on a day already booked.
          const owed = get().pendingReschedule && get().batchDepth === 0;
          if (shouldReschedule(get().lastScheduledDate, force || owed)) {
            const reason = force
              ? BOOKING_REASON.FORCED
              : owed
                ? BOOKING_REASON.OWED
                : BOOKING_REASON.NEW_DAY;
            await rescheduleAndSettle(get, set, reason);
          }
        },

        updateAthkarNotificationSetting: async (option: AthkarNotificationSettings) => {
          const key =
            option.type === ATHKAR_TYPE.MORNING ? "morningNotification" : "eveningNotification";
          set({
            [key]: {
              ...get()[key],
              ...option,
            },
          });

          await get().requestReschedule();
        },

        updateSettings: async (newSettings: NotificationSettings) => {
          set({ settings: newSettings });
          await get().requestReschedule();
        },

        getUsedCustomSounds: () => {
          const { settings } = get();
          return buildUsedSoundsSet(settings);
        },
      }),
      {
        name: NOTIFICATION_STORE_KEY,
        storage: createJSONStorage(() => Storage),
        onRehydrateStorage: reportFailedRead<NotificationStore>(
          (): object => useNotificationStore.persist,
          {
            onRead: (state) => {
              if (!state) return;

              clearTransientSchedulingState(state);

              // Migration v1: Add qada defaults for old users
              if (state.migrationVersion < 1) {
                if (!state.settings?.defaults?.qada) {
                  state.settings = state.settings || { ...defaultSettings };
                  state.settings.defaults = state.settings.defaults || {};
                  state.settings.defaults.qada = {
                    enabled: false,
                    sound: "tasbih",
                    vibration: true,
                  };
                  log.i("Store", "migration v1: added qada defaults");
                }
                state.migrationVersion = 1;
              }

              // Migration v2: Add fullAthanPlayback for existing users
              if (state.migrationVersion < 2) {
                if (state.fullAthanPlayback === undefined) {
                  state.fullAthanPlayback = false;
                  log.i("Store", "migration v2: added fullAthanPlayback default");
                }
                state.migrationVersion = 2;
              }

              // Migration v3: Add athanAudioStream for existing users
              if (state.migrationVersion < 3) {
                if (state.athanAudioStream === undefined) {
                  state.athanAudioStream = "media";
                  log.i("Store", "migration v3: added athanAudioStream default");
                }
                state.migrationVersion = 3;
              }

              // Migration v4: Add fullIqamaPlayback and iqamaAudioStream for existing users
              if (state.migrationVersion < 4) {
                if (state.fullIqamaPlayback === undefined) {
                  state.fullIqamaPlayback = false;
                  log.i("Store", "migration v4: added fullIqamaPlayback default");
                }
                if (state.iqamaAudioStream === undefined) {
                  state.iqamaAudioStream = "media";
                  log.i("Store", "migration v4: added iqamaAudioStream default");
                }
                state.migrationVersion = 4;
              }

              if (state.migrationVersion < 5) {
                if (!state.otherTimingNotifications) {
                  state.otherTimingNotifications = defaultOtherTimingNotifications;
                  log.i("Store", "migration v5: added otherTimingNotifications defaults");
                }
                state.migrationVersion = 5;
              }

              if (state.migrationVersion < 6) {
                if (!state.duhaTime) {
                  state.duhaTime = defaultDuhaTime;
                  log.i("Store", "migration v6: added duhaTime defaults");
                }
                state.migrationVersion = 6;
              }

              // Migration v7: the in-app switch is removed. With it off, every alert it silenced
              // turns off at its own switch; `finishAlertsSwitchRemoval` does the other stores.
              if (state.migrationVersion < 7) {
                if (state.settings?.enabled === false) {
                  Object.assign(state, turnOffSilencedAlerts(state));
                  log.i("Store", "migration v7: alerts the switch silenced turned off");
                }
                state.migrationVersion = 7;
              }

              syncNativeAudioStreams(state);
            },
            onUnreadable: (error): void => {
              log.w("Store", `Saved alert settings not read: ${String(error)}`);
              syncNativeAudioStreams(useNotificationStore.getState());
            },
          }
        ),
      }
    ),
    { name: "NotificationStore" }
  )
);

/** True when nothing is owed, or an open batch books on its close. */
export const isBookingSettled = (): boolean => bookingSettled(useNotificationStore.getState());
