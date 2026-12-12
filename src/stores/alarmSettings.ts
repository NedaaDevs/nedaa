import { create } from "zustand";
import { devtools, persist, createJSONStorage } from "zustand/middleware";
import { seededStoreStorage } from "@/screenshot-mode/shotStorage";

import { ALARM_TIMING_MODE, ALARM_TYPE, timingForMode } from "@/constants/Alarm";
import {
  AlarmType,
  AlarmTypeSettings,
  ChallengeConfig,
  GentleWakeUpConfig,
  VibrationConfig,
  SnoozeConfig,
  TimingConfig,
  DEFAULT_ALARM_TYPE_SETTINGS,
  DEFAULT_TIMING_CONFIG,
  MIN_ALARM_VOLUME,
} from "@/types/alarm";
import { readSavedWakeTaskFields, syncWakeTaskFields } from "@/utils/wakeTasks";
import { ALARM_SETTINGS_STORE_KEY } from "@/constants/DB";
import { AppLogger } from "@/utils/appLogger";
import { reportFailedRead } from "@/utils/persistRead";

const log = AppLogger.create("alarm");

interface AlarmSettingsState {
  fajr: AlarmTypeSettings;
  friday: AlarmTypeSettings;
}

interface AlarmSettingsActions {
  setEnabled: (alarmType: AlarmType, enabled: boolean) => void;
  setSound: (alarmType: AlarmType, sound: string) => void;
  setVolume: (alarmType: AlarmType, volume: number) => void;
  setTiming: (alarmType: AlarmType, config: TimingConfig) => void;
  setChallenge: (alarmType: AlarmType, challenge: ChallengeConfig) => void;
  setGentleWakeUp: (alarmType: AlarmType, config: GentleWakeUpConfig) => void;
  setVibration: (alarmType: AlarmType, config: VibrationConfig) => void;
  setSnooze: (alarmType: AlarmType, config: SnoozeConfig) => void;
  updateSettings: (alarmType: AlarmType, settings: Partial<AlarmTypeSettings>) => void;
  getSettings: (alarmType: AlarmType) => AlarmTypeSettings;
}

export type AlarmSettingsStore = AlarmSettingsState & AlarmSettingsActions;

// Friday offers no at-prayer mode.
const FRIDAY_DEFAULT_TIMING = timingForMode(
  ALARM_TYPE.FRIDAY,
  ALARM_TIMING_MODE.BEFORE_PRAYER_TIME
);

const defaultState: AlarmSettingsState = {
  fajr: { ...DEFAULT_ALARM_TYPE_SETTINGS },
  friday: {
    ...DEFAULT_ALARM_TYPE_SETTINGS,
    timing: FRIDAY_DEFAULT_TIMING,
  },
};

export const useAlarmSettingsStore = create<AlarmSettingsStore>()(
  devtools(
    persist(
      (set, get) => ({
        ...defaultState,

        setEnabled: (alarmType, enabled) => {
          set((state) => ({
            [alarmType]: { ...state[alarmType], enabled },
          }));
        },

        setSound: (alarmType, sound) => {
          set((state) => ({
            [alarmType]: { ...state[alarmType], sound },
          }));
        },

        setVolume: (alarmType, volume) => {
          const clampedVolume = Math.max(0, Math.min(1, volume));
          set((state) => ({
            [alarmType]: { ...state[alarmType], volume: clampedVolume },
          }));
        },

        setTiming: (alarmType, timing) => {
          set((state) => ({
            [alarmType]: { ...state[alarmType], timing },
          }));
        },

        setChallenge: (alarmType, challenge) => {
          get().updateSettings(alarmType, { challenge });
        },

        setGentleWakeUp: (alarmType, config) => {
          set((state) => ({
            [alarmType]: { ...state[alarmType], gentleWakeUp: config },
          }));
        },

        setVibration: (alarmType, config) => {
          set((state) => ({
            [alarmType]: { ...state[alarmType], vibration: config },
          }));
        },

        setSnooze: (alarmType, config) => {
          set((state) => ({
            [alarmType]: { ...state[alarmType], snooze: config },
          }));
        },

        updateSettings: (alarmType, settings) => {
          set((state) => ({
            [alarmType]: { ...state[alarmType], ...syncWakeTaskFields(settings) },
          }));
        },

        getSettings: (alarmType) => {
          return get()[alarmType];
        },
      }),
      {
        name: ALARM_SETTINGS_STORE_KEY,
        storage: createJSONStorage(seededStoreStorage),
        onRehydrateStorage: reportFailedRead((): object => useAlarmSettingsStore.persist, {
          onUnreadable: (error) =>
            log.w("Store", `Saved alarm settings not read: ${String(error)}`),
        }),
        merge: (persistedState, currentState) => {
          const persisted = persistedState as AlarmSettingsState | undefined;
          if (!persisted) return currentState;

          // Ensure timing field exists with defaults for old data
          const savedFajrTiming = persisted.fajr?.timing ?? DEFAULT_TIMING_CONFIG;
          // Zero minutes before rings at prayer time: Fajr's at-prayer mode.
          const fajrTiming =
            savedFajrTiming.mode === ALARM_TIMING_MODE.BEFORE_PRAYER_TIME &&
            savedFajrTiming.minutesBefore <= 0
              ? timingForMode(ALARM_TYPE.FAJR, ALARM_TIMING_MODE.AT_PRAYER_TIME)
              : savedFajrTiming;
          const fridayTiming = persisted.friday?.timing ?? FRIDAY_DEFAULT_TIMING;

          // Volumes saved before the floor existed can be zero, which rings silently.
          const liftVolume = (volume: number | undefined) =>
            Math.max(volume ?? DEFAULT_ALARM_TYPE_SETTINGS.volume, MIN_ALARM_VOLUME);

          return {
            ...currentState,
            fajr: {
              ...DEFAULT_ALARM_TYPE_SETTINGS,
              ...persisted.fajr,
              timing: fajrTiming,
              volume: liftVolume(persisted.fajr?.volume),
              ...readSavedWakeTaskFields(persisted.fajr),
            },
            friday: {
              ...DEFAULT_ALARM_TYPE_SETTINGS,
              ...persisted.friday,
              timing: fridayTiming,
              volume: liftVolume(persisted.friday?.volume),
              ...readSavedWakeTaskFields(persisted.friday),
            },
          };
        },
      }
    ),
    { name: "AlarmSettingsStore" }
  )
);
