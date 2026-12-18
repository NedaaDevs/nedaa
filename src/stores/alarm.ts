import { withPersistReadLog } from "@/utils/persistRead";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { create } from "zustand";
import { createJSONStorage, devtools, persist } from "zustand/middleware";
import { seededStoreStorage } from "@/screenshot-mode/shotStorage";
import * as ExpoAlarm from "expo-alarm";
import type { PrayerMomentParams } from "expo-alarm";
import i18next from "@/localization/i18n";
import { CHALLENGE_OWNER, type ChallengeOwner, ScheduledAlarmType } from "@/enums/alarm";
import { ALARM_DEFAULTS, LIVE_ACTIVITY_STATE } from "@/constants/Alarm";
import { generateDeterministicUUID, getQuietKey, getSnoozeKey } from "@/utils/alarmId";
import { toSettingsAlarmType } from "@/utils/alarmTypes";
import { alarmLog } from "@/utils/alarmReport";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { nearestPrayerMoment, storedPrayerDays } from "@/utils/alarmRinging";
import { FIRED_LEDGER } from "@/constants/FiredPrayerGuard";
import { forgetBooking, forgetUnfired } from "@/services/firedPrayerLedger";
import { runningQuietEnd } from "@/utils/emergencyQuiet";

export interface ScheduledAlarm {
  alarmId: string;
  alarmType: ScheduledAlarmType;
  title: string;
  // Original (unsuffixed) title, carried across snoozes; the snoozed-count
  // suffix is rebuilt from i18n on top of it each time.
  baseTitle?: string;
  triggerTime: number;
  liveActivityId: string | null;
  snoozeCount: number;
  // A settings preview; solving it is not a wake-up.
  isPreview?: boolean;
  // Emergency quiet was used for this alarm; its snoozes count as the same alarm.
  quietUsed?: boolean;
  // The first ring's trigger, kept by the snoozes and quiet that replace it.
  firstTriggerTime?: number;
  // The prayer's moment sent with the first ring, kept by its replacements.
  prayerMoment?: PrayerMomentParams | null;
}

// Whatever the cancel reports, forgotten from its start time: a kept entry
// can drop the moved alarm, a forgotten one only lets a second alarm ring.
const forgetCancelled = (alarm: ScheduledAlarm, startedAt: number): void =>
  forgetBooking(FIRED_LEDGER.ALARMS, { key: alarm.alarmType, at: alarm.triggerTime }, startedAt);

export interface SnoozeResult {
  snoozeId: string;
  snoozeEndTime: Date;
  snoozeCount: number;
}

export interface QuietResult {
  quietId: string;
  ringsAt: Date;
}

/** An emergency quiet's steps the caller owns, run in the store's order. */
export interface QuietSteps {
  ringsAt: Date;
  /** Counts the use; a throw disarms the re-ring and counts nothing. */
  recordUse: () => void;
  /** Silences what the caller plays, such as a JS vibration. */
  silence: () => void;
}

interface AlarmState {
  scheduledAlarms: Record<string, ScheduledAlarm>;

  scheduleAlarm: (params: {
    id: string;
    triggerDate: Date;
    title: string;
    alarmType: ScheduledAlarmType;
    snoozeCount?: number;
    baseTitle?: string;
    isPreview?: boolean;
    quietUsed?: boolean;
    firstTriggerTime?: number;
    countdown?: boolean;
    /** A replacement's kept moment; left out, the nearest stored one is picked. */
    prayerMoment?: PrayerMomentParams | null;
  }) => Promise<boolean>;

  completeAlarm: (alarmId: string) => Promise<void>;
  snoozeAlarm: (alarmId: string, snoozeDurationMinutes?: number) => Promise<SnoozeResult | null>;
  /** Arms the re-ring, counts the use, then silences; null leaves it ringing. */
  quietAlarm: (alarmId: string, steps: QuietSteps) => Promise<QuietResult | null>;
  cancelAlarm: (alarmId: string) => Promise<void>;
  // Skips ids with no record. False when an alarm could not be cancelled;
  // its record is kept.
  cancelAlarms: (alarmIds: readonly string[]) => Promise<boolean>;
  // False when an alarm could not be cancelled; its records are kept. A
  // running quiet's re-ring is kept: only its task ends it.
  cancelAlarmsByType: (alarmType: ScheduledAlarmType) => Promise<boolean>;
  cancelAllAlarms: () => Promise<void>;
  getAlarm: (alarmId: string) => ScheduledAlarm | undefined;
  getAlarmByType: (alarmType: ScheduledAlarmType) => ScheduledAlarm | undefined;
}

// iOS answers false when the database refused or failed a write; Android
// throws when its database throws. Either is logged, and the caller carries
// on.
const recordWrite = (write: () => boolean, failure: string): void => {
  try {
    if (!write()) alarmLog.w("Store", failure);
  } catch (error) {
    alarmLog.e("Store", failure, error as Error);
  }
};

/** Records the alarm ended, so native neither re-arms nor backs it up. Sync. */
export const markCompleted = (alarmId: string): void =>
  recordWrite(() => ExpoAlarm.markAlarmCompleted(alarmId), `${alarmId}: completion not recorded`);

const deleteAlarmRow = (alarmId: string): void =>
  recordWrite(() => ExpoAlarm.deleteAlarmFromDB(alarmId), `${alarmId}: alarm row not deleted`);

// A challenge row left behind blocks later alarms until its alarm reads
// completed. iOS answers false when this alarm's row stays; Android rejects
// when its write throws.
const clearChallengeOf = async (alarmId: string): Promise<void> => {
  if (!(await ExpoAlarm.clearPendingChallenge(alarmId))) {
    alarmLog.w("Store", `${alarmId}: pending challenge not cleared`);
  }
};

// One native call of a completion or a retirement, by name for the log.
type NativeStop = readonly [name: string, run: () => unknown];

// The stops, or none when `runs` is false.
const when = (runs: boolean, ...stops: NativeStop[]): NativeStop[] => (runs ? stops : []);

// The alarm's cancel. Both natives answer false when it failed: the alarm
// may still ring.
const cancelAlarmOf = async (alarmId: string): Promise<void> => {
  if (!(await ExpoAlarm.cancelAlarm(alarmId))) {
    alarmLog.w("Store", `${alarmId}: alarm not cancelled`);
  }
};

// Runs each stop in order. One that throws or rejects is logged, and the
// rest still run: a native failure must not leave an alarm armed.
const runEach = async (what: string, stops: readonly NativeStop[]): Promise<void> => {
  for (const [name, run] of stops) {
    try {
      await run();
    } catch (error) {
      alarmLog.e("Store", `${what}: ${name} failed`, error as Error);
    }
  }
};

// Which stops run for each owner: the global ones (sound, the challenge,
// backups), and the end of every Live Activity. UNKNOWN leaves the Live
// Activity to this alarm's own cancel; the rest has only global stops.
const stopsFor = (owner: ChallengeOwner) => {
  switch (owner) {
    case CHALLENGE_OWNER.THIS:
      return { global: true, liveActivities: true };
    case CHALLENGE_OWNER.OTHER:
      return { global: false, liveActivities: false };
    case CHALLENGE_OWNER.UNKNOWN:
      return { global: true, liveActivities: false };
    default: {
      const unhandled: never = owner;
      throw new Error(`no stops for challenge owner ${String(unhandled)}`);
    }
  }
};

// Whose challenge is open. A failed read is logged and answers UNKNOWN.
const challengeOwner = async (alarmId: string, what: string): Promise<ChallengeOwner> => {
  try {
    const pending = await ExpoAlarm.getPendingChallenge();
    return !pending || pending.alarmId === alarmId ? CHALLENGE_OWNER.THIS : CHALLENGE_OWNER.OTHER;
  } catch (error) {
    alarmLog.e("Store", `${what}: getPendingChallenge failed`, error as Error);
    return CHALLENGE_OWNER.UNKNOWN;
  }
};

// A replaced alarm, once its replacement is armed. Completed before the
// cancel, so its reported dismissal cannot re-arm it. The pending challenge
// and the backups are global: cleared only while the open challenge is this
// alarm's, or none is. When that is not known, both run: the clear acts
// only on this alarm's row, and the backups have no per-alarm cancel.
const retireReplaced = async (alarmId: string): Promise<void> => {
  const what = `retiring ${alarmId}`;
  const { global } = stopsFor(await challengeOwner(alarmId, what));
  await runEach(what, [
    ["markAlarmCompleted", () => markCompleted(alarmId)],
    ...when(global, ["clearPendingChallenge", () => clearChallengeOf(alarmId)]),
    ["cancelAlarm", () => cancelAlarmOf(alarmId)],
    ...when(global, ["cancelAllBackups", () => ExpoAlarm.cancelAllBackups()]),
  ]);
  useAlarmStore.setState((state) => {
    const newAlarms = { ...state.scheduledAlarms };
    delete newAlarms[alarmId];
    return { scheduledAlarms: newAlarms };
  });
};

/** The alarm's prayer on the stored day nearest its trigger, as native takes it. */
const pickPrayerMoment = (
  alarmType: ScheduledAlarmType,
  triggerTime: number
): PrayerMomentParams | null => {
  const moment = nearestPrayerMoment(
    alarmType,
    triggerTime,
    storedPrayerDays(usePrayerTimesStore.getState())
  );
  return moment && { at: moment.time.getTime(), timezone: moment.timezone };
};

export const useAlarmStore = create<AlarmState>()(
  devtools(
    persist(
      (set, get) => ({
        scheduledAlarms: {},

        scheduleAlarm: async ({
          id,
          triggerDate,
          title,
          alarmType,
          snoozeCount,
          baseTitle,
          countdown,
          isPreview,
          quietUsed,
          firstTriggerTime,
          prayerMoment: kept,
        }) => {
          try {
            const prayerMoment =
              kept === undefined ? pickPrayerMoment(alarmType, triggerDate.getTime()) : kept;
            const success = await ExpoAlarm.scheduleAlarm({
              id,
              triggerDate,
              title,
              alarmType,
              countdown,
              snoozeCount,
              quietUsed,
              isPreview,
              prayerMoment,
            });

            if (!success) {
              alarmLog.e(
                "Store",
                `scheduleAlarm: native refused ${alarmType} for ${triggerDate.toISOString()}`
              );
              return false;
            }
            alarmLog.i("Store", `scheduled ${alarmType} at ${triggerDate.toISOString()}`);

            set((state) => ({
              scheduledAlarms: {
                ...state.scheduledAlarms,
                [id]: {
                  alarmId: id,
                  alarmType,
                  title,
                  baseTitle: baseTitle ?? title,
                  triggerTime: triggerDate.getTime(),
                  liveActivityId: null,
                  snoozeCount: snoozeCount ?? 0,
                  ...(isPreview && { isPreview }),
                  ...(quietUsed && { quietUsed }),
                  ...(firstTriggerTime !== undefined && { firstTriggerTime }),
                  prayerMoment,
                },
              },
            }));

            return true;
          } catch (error) {
            alarmLog.e(
              "Store",
              `scheduleAlarm: ${alarmType} for ${triggerDate.toISOString()} threw`,
              error as Error
            );
            return false;
          }
        },

        completeAlarm: async (alarmId) => {
          const alarm = get().scheduledAlarms[alarmId];

          // Sound, backups, the challenge and the Live Activity are global
          // native state; they belong to this alarm only when its challenge
          // is the open one. A queued completion of an older alarm must not
          // silence the current one. When the owner is not known, a stop
          // with a per-alarm stand-in is left to it: this alarm's cancel
          // ends its own Live Activity, and the clear acts only on its row.
          // Sound and backups have only global stops, so they still run,
          // and can silence another alarm ringing at that moment.
          const what = `completing ${alarmId}`;
          // Sync, so a held native queue cannot delay it: a cancel reads as a
          // dismissal, and an uncompleted one re-arms the bypass backup.
          markCompleted(alarmId);
          const { global, liveActivities } = stopsFor(await challengeOwner(alarmId, what));

          await runEach(what, [
            ...when(global, ["stopAllAlarmEffects", () => ExpoAlarm.stopAllAlarmEffects()]),
            ...when(
              global,
              ["clearPendingChallenge", () => clearChallengeOf(alarmId)],
              ["cancelAllBackups", () => ExpoAlarm.cancelAllBackups()]
            ),
            ["cancelAlarm", () => cancelAlarmOf(alarmId)],
            ...when(liveActivities, [
              "endAllLiveActivities",
              () => ExpoAlarm.endAllLiveActivities(),
            ]),
          ]);

          if (alarm) {
            alarmLog.i("Store", `completed ${alarm.alarmType} alarm ${alarmId}`);
          } else {
            alarmLog.w("Store", `completeAlarm: alarm ${alarmId} not found in store`);
          }

          set((state) => {
            const newAlarms = { ...state.scheduledAlarms };
            delete newAlarms[alarmId];
            return { scheduledAlarms: newAlarms };
          });
        },

        snoozeAlarm: async (alarmId, snoozeDurationMinutes) => {
          const alarm = get().scheduledAlarms[alarmId];
          if (!alarm) return null;

          const { MAX_SNOOZES, SNOOZE_MINUTES } = ALARM_DEFAULTS;
          // The snooze cap is the user's per-type setting; the UI offers Snooze from
          // the same value, so gate and display must both read it.
          const settingsType = toSettingsAlarmType(alarm.alarmType);
          const maxSnoozes = settingsType
            ? useAlarmSettingsStore.getState()[settingsType].snooze.maxCount
            : MAX_SNOOZES;
          if (alarm.snoozeCount >= maxSnoozes) return null;

          const duration = snoozeDurationMinutes ?? SNOOZE_MINUTES;
          const snoozeTime = new Date(Date.now() + duration * 60 * 1000);
          const baseTitle = alarm.baseTitle ?? alarm.title;
          const newSnoozeCount = alarm.snoozeCount + 1;
          const snoozeId = generateDeterministicUUID(
            getSnoozeKey(alarm.alarmType, snoozeTime, newSnoozeCount)
          );
          const snoozeTitle = i18next.t("alarm.snoozedTitle", {
            title: baseTitle,
            count: newSnoozeCount,
            max: maxSnoozes,
          });

          ExpoAlarm.stopAllAlarmEffects();

          // The replacement is secured before the original is touched, so a
          // failed snooze leaves the original armed and its challenge open.
          const rescheduled = await get().scheduleAlarm({
            id: snoozeId,
            triggerDate: snoozeTime,
            title: snoozeTitle,
            alarmType: alarm.alarmType,
            snoozeCount: newSnoozeCount,
            baseTitle,
            isPreview: alarm.isPreview,
            quietUsed: alarm.quietUsed,
            firstTriggerTime: alarm.firstTriggerTime ?? alarm.triggerTime,
            prayerMoment: alarm.prayerMoment,
          });
          if (!rescheduled) {
            alarmLog.e(
              "Store",
              `snooze: rescheduling ${alarm.alarmType} failed — keeping original alarm ${alarmId}`
            );
            return null;
          }

          await retireReplaced(alarmId);

          try {
            await ExpoAlarm.endAllLiveActivities();
            await ExpoAlarm.startLiveActivity({
              alarmId: snoozeId,
              alarmType: alarm.alarmType,
              title: snoozeTitle,
              triggerDate: snoozeTime,
              state: LIVE_ACTIVITY_STATE.SNOOZED,
            });
          } catch (error) {
            // Cosmetic (lock-screen countdown) — the snooze alarm itself is scheduled.
            alarmLog.w("Store", `snooze: live activity failed: ${(error as Error).message}`);
          }

          alarmLog.i(
            "Store",
            `snoozed ${alarm.alarmType} ${newSnoozeCount}/${maxSnoozes} until ${snoozeTime.toISOString()}`
          );

          return {
            snoozeId,
            snoozeEndTime: snoozeTime,
            snoozeCount: newSnoozeCount,
          };
        },

        quietAlarm: async (alarmId, { ringsAt, recordUse, silence }) => {
          const alarm = get().scheduledAlarms[alarmId];
          if (!alarm) return null;

          const quietId = generateDeterministicUUID(getQuietKey(alarm.alarmType, ringsAt));
          const armed = await get().scheduleAlarm({
            id: quietId,
            triggerDate: ringsAt,
            title: alarm.title,
            alarmType: alarm.alarmType,
            snoozeCount: alarm.snoozeCount,
            baseTitle: alarm.baseTitle,
            isPreview: alarm.isPreview,
            quietUsed: true,
            firstTriggerTime: alarm.firstTriggerTime ?? alarm.triggerTime,
            prayerMoment: alarm.prayerMoment,
          });
          if (!armed) {
            alarmLog.e(
              "Store",
              `quiet: arming ${alarm.alarmType} failed — still ringing ${alarmId}`
            );
            return null;
          }

          // A refused cancel keeps the re-ring's record, so it rings as a tracked alarm.
          const disarm = async () => {
            if (!(await get().cancelAlarms([quietId]))) {
              alarmLog.e("Store", `quiet: re-ring ${quietId} kept — its cancel was refused`);
            }
          };

          if (!get().scheduledAlarms[alarmId]) {
            alarmLog.i("Store", `quiet: ${alarmId} ended while its re-ring armed`);
            await disarm();
            return null;
          }

          try {
            recordUse();
          } catch (error) {
            alarmLog.e(
              "Store",
              `quiet: use not counted — still ringing ${alarmId}`,
              error as Error
            );
            await disarm();
            return null;
          }

          // The use is counted, so a failure past here is logged, not undone.
          try {
            silence();
            ExpoAlarm.stopAllAlarmEffects();
            await retireReplaced(alarmId);
          } catch (error) {
            alarmLog.e("Store", `quiet: retiring ${alarmId} failed`, error as Error);
          }

          try {
            await ExpoAlarm.endAllLiveActivities();
            await ExpoAlarm.startLiveActivity({
              alarmId: quietId,
              alarmType: alarm.alarmType,
              title: alarm.title,
              triggerDate: ringsAt,
              state: LIVE_ACTIVITY_STATE.COUNTDOWN,
            });
          } catch (error) {
            // Cosmetic (lock-screen countdown) — the re-ring itself is armed.
            alarmLog.w("Store", `quiet: live activity failed: ${(error as Error).message}`);
          }

          alarmLog.i("Store", `quieted ${alarm.alarmType} until ${ringsAt.toISOString()}`);
          return { quietId, ringsAt };
        },

        cancelAlarm: async (alarmId) => {
          const alarm = get().scheduledAlarms[alarmId];
          const startedAt = Date.now();
          try {
            await ExpoAlarm.cancelAlarm(alarmId);
            deleteAlarmRow(alarmId);
          } catch (error) {
            alarmLog.e("Store", `cancelAlarm: native cancel failed for ${alarmId}`, error as Error);
          }
          if (alarm) forgetCancelled(alarm, startedAt);

          set((state) => {
            const newAlarms = { ...state.scheduledAlarms };
            delete newAlarms[alarmId];
            return { scheduledAlarms: newAlarms };
          });
        },

        cancelAlarms: async (alarmIds) => {
          const { scheduledAlarms } = get();
          const toCancel = alarmIds.flatMap((alarmId) => {
            const alarm = scheduledAlarms[alarmId];
            return alarm ? [alarm] : [];
          });

          const cancelledIds: string[] = [];
          const startedAt = Date.now();
          for (const alarm of toCancel) {
            try {
              if (await ExpoAlarm.cancelAlarm(alarm.alarmId)) {
                deleteAlarmRow(alarm.alarmId);
                cancelledIds.push(alarm.alarmId);
              } else {
                alarmLog.e("Store", `cancelAlarms: native refused ${alarm.alarmId}`);
              }
            } catch (error) {
              alarmLog.e(
                "Store",
                `cancelAlarms: native cancel failed for ${alarm.alarmId} (${alarm.alarmType})`,
                error as Error
              );
            }
            forgetCancelled(alarm, startedAt);
          }

          set((state) => {
            const newAlarms = { ...state.scheduledAlarms };
            for (const alarmId of cancelledIds) {
              delete newAlarms[alarmId];
            }
            return { scheduledAlarms: newAlarms };
          });
          return cancelledIds.length === toCancel.length;
        },

        cancelAlarmsByType: (alarmType) => {
          const now = Date.now();
          return get().cancelAlarms(
            Object.values(get().scheduledAlarms)
              .filter(
                (alarm) => alarm.alarmType === alarmType && runningQuietEnd(alarm, now) === null
              )
              .map((alarm) => alarm.alarmId)
          );
        },

        cancelAllAlarms: async () => {
          const startedAt = Date.now();
          try {
            await ExpoAlarm.cancelAllAlarms();
            await ExpoAlarm.cancelAllBackups();
            await ExpoAlarm.endAllLiveActivities();
          } catch (error) {
            alarmLog.e("Store", "cancelAllAlarms: native cancel failed", error as Error);
          }
          // Whatever the native cancel reports, as for a single alarm.
          forgetUnfired(FIRED_LEDGER.ALARMS, startedAt);
          set({ scheduledAlarms: {} });
        },

        getAlarm: (alarmId) => get().scheduledAlarms[alarmId],

        getAlarmByType: (alarmType) => {
          const { scheduledAlarms } = get();
          return Object.values(scheduledAlarms).find((alarm) => alarm.alarmType === alarmType);
        },
      }),
      withPersistReadLog({
        name: PERSIST_STORE.ALARM,
        storage: createJSONStorage(seededStoreStorage),
        merge: (persisted, current) => ({
          ...current,
          ...(persisted as object),
        }),
      })
    ),
    { name: "alarm-store" }
  )
);
