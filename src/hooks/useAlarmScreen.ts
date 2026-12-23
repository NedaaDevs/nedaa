import { useEffect, useState, useCallback, useRef } from "react";
import { Vibration, BackHandler, Platform } from "react-native";
import { router } from "expo-router";
import * as ExpoAlarm from "expo-alarm";

import { markCompleted, type QuietResult, type SnoozeResult, useAlarmStore } from "@/stores/alarm";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useEmergencyQuietStore } from "@/stores/emergencyQuiet";
import { completeAndRescheduleAlarm } from "@/utils/alarmScheduler";
import { alarmLog } from "@/utils/alarmReport";
import { getNativeSoundName } from "@/utils/nativeSoundName";
import {
  clearAlarmScreenActive,
  isAlarmHandled,
  markAlarmHandled,
  setAlarmScreenActive,
} from "@/hooks/useAlarmDeepLink";
import { VIBRATION_PATTERNS, DEFAULT_ALARM_TYPE_SETTINGS } from "@/types/alarm";
import {
  ALARM_END_WAIT_MS,
  ALARM_HYDRATION_TIMEOUT_MS,
  ALARM_SCREEN_PATH,
  ALARM_TYPE,
} from "@/constants/Alarm";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PlatformType } from "@/enums/app";
import { prayerMomentParam, snoozeLeft, snoozeOpen } from "@/utils/alarmRinging";
import { isScheduledAlarmType, toSettingsAlarmType } from "@/utils/alarmTypes";
import { useAlarmWorkFirst } from "@/utils/alarmWorkFirst";
import { AppLogger } from "@/utils/appLogger";
import { canSnoozeWith, quietEndsAt, runningQuietEnd } from "@/utils/emergencyQuiet";
import { waitForHydration } from "@/utils/storeHydration";
import { withTimeout } from "@/utils/withTimeout";

const log = AppLogger.create("alarm");

const startSound = async (sound: string, volume: number) => {
  await ExpoAlarm.startAlarmSound(getNativeSoundName(sound || DEFAULT_ALARM_TYPE_SETTINGS.sound));
  ExpoAlarm.setAlarmVolume(volume);
};

/** Starts the alarm sound unless it plays already. */
const ensureSound = async (sound: string, volume: number) => {
  if (!ExpoAlarm.isAlarmSoundPlaying()) await startSound(sound, volume);
};

/** A ringing alarm's emergency quiet: what decides the offer, and its confirm. */
export type EmergencyQuietControl = Readonly<{
  hasTask: boolean;
  preview: boolean;
  snoozed: boolean;
  /** This alarm, its snoozes included, has had its quiet. */
  used: boolean;
  /** When the running quiet rings the alarm again; null with none running. */
  quietUntil: number | null;
  confirming: boolean;
  /** The confirm is quieting; "Quiet now" takes no second press. */
  quieting: boolean;
  /** The last confirm failed; the alarm still rings and nothing was counted. */
  failed: boolean;
  open: () => void;
  back: () => void;
  confirm: () => Promise<void>;
}>;

export function useAlarmScreen(alarmId: string, alarmType: string) {
  const [isSnoozed, setIsSnoozed] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [snoozeEndTime, setSnoozeEndTime] = useState<Date | null>(null);
  const [snoozeTimeRemaining, setSnoozeTimeRemaining] = useState(0);
  // A snooze schedules a new alarm id; completion and navigation follow it.
  const [activeAlarmId, setActiveAlarmId] = useState(alarmId);
  const [routeAlarmId, setRouteAlarmId] = useState(alarmId);
  if (routeAlarmId !== alarmId) {
    setRouteAlarmId(alarmId);
    setActiveAlarmId(alarmId);
  }

  const snoozeAlarm = useAlarmStore((state) => state.snoozeAlarm);
  const quietAlarm = useAlarmStore((state) => state.quietAlarm);
  // Selected so the snooze count on screen follows the store.
  const alarm = useAlarmStore((state) => state.scheduledAlarms[activeAlarmId]);
  const sentMoment = alarm?.prayerMoment;

  // A custom or unknown alarm rings with the Fajr settings.
  const settingsType =
    (isScheduledAlarmType(alarmType) && toSettingsAlarmType(alarmType)) || ALARM_TYPE.FAJR;
  const alarmSettings = useAlarmSettingsStore((state) => state[settingsType]);

  const [confirming, setConfirming] = useState(false);
  const [quieting, setQuieting] = useState(false);
  const [failed, setFailed] = useState(false);
  // The quiet lives in the record, so a relaunch finds it; this clock is read
  // again when it ends.
  const [quietClock, setQuietClock] = useState(() => Date.now());
  const quietUntil = runningQuietEnd(alarm, quietClock);
  const quiet = quietUntil !== null;

  const snoozeUse = {
    enabled: alarmSettings.snooze.enabled,
    count: alarm?.snoozeCount ?? 0,
    max: alarmSettings.snooze.maxCount,
  };
  const snoozeIsOpen = snoozeOpen(snoozeUse);
  const canSnooze = canSnoozeWith(snoozeIsOpen, quietUntil);
  const remainingSnoozes = snoozeLeft(snoozeUse);

  const vibrationPattern = alarmSettings.vibration.enabled
    ? VIBRATION_PATTERNS[alarmSettings.vibration.pattern]
    : null;

  const dismissedRef = useRef(false);
  // Set from the snooze request until the snooze ends.
  const snoozingRef = useRef(false);
  // The snooze request until it is set or fails; an ending waits for it.
  const snoozeInFlightRef = useRef<Promise<SnoozeResult | null> | null>(null);
  const [snoozeInFlight, setSnoozeInFlight] = useState(false);
  // Stop waits for a snooze request, but no longer than ALARM_END_WAIT_MS.
  const snoozeAskedRef = useRef(false);
  const [snoozeAsked, setSnoozeAsked] = useState(false);
  // From the quiet's confirm until it is set or fails; a snooze waits it out.
  const quietAskedRef = useRef(false);
  // The ending settled, or Stop's wait for it passed.
  const [endWaitOver, setEndWaitOver] = useState(false);
  // Bumped by each silencing, so a sound restart that lands after one yields.
  const quietGenRef = useRef(0);
  const ringCountRef = useRef(0);

  /** Undoes a sound start that landed after a silencing; true when it did. */
  const yieldLateStart = useCallback((gen: number, ringCount: number): boolean => {
    if (dismissedRef.current || snoozingRef.current) {
      // The stop or snooze ran before this start, so it is undone again.
      ExpoAlarm.stopAllAlarmEffects();
      if (dismissedRef.current) ExpoAlarm.restoreSystemVolume();
      return true;
    }
    if (quietGenRef.current !== gen) {
      // The native stop is shared, so only the newest ring may stop the sound.
      if (ringCountRef.current === ringCount) ExpoAlarm.stopAlarmSound();
      return true;
    }
    return false;
  }, []);

  // Alarm work goes before permission reads, but not through a snooze's or a
  // quiet's wait, nor after the ending's wait.
  useAlarmWorkFirst(!isSnoozed && !quiet && !endWaitOver);

  useEffect(() => {
    const handled = isAlarmHandled(activeAlarmId);
    if (handled && !isSnoozed && !snoozeEndTime) {
      router.replace(BACK_DESTINATION.HOME.href);
    }
  }, [activeAlarmId, isSnoozed, snoozeEndTime]);

  // Android's alarm service plays the sound natively; iOS plays it from here.
  useEffect(() => {
    if (Platform.OS !== PlatformType.IOS || isSnoozed || isDismissed || quiet) return;
    const gen = quietGenRef.current;
    const ringCount = ++ringCountRef.current;
    ensureSound(alarmSettings.sound, alarmSettings.volume)
      .then(() => yieldLateStart(gen, ringCount))
      .catch((error: unknown) => log.w("Sound", `alarm sound did not start: ${String(error)}`));
  }, [isSnoozed, isDismissed, quiet, alarmSettings.sound, alarmSettings.volume, yieldLateStart]);

  useEffect(() => {
    if (Platform.OS !== PlatformType.ANDROID) return;

    const backHandler = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => backHandler.remove();
  }, []);

  useEffect(() => {
    setAlarmScreenActive(activeAlarmId);
    return () => clearAlarmScreenActive(activeAlarmId);
  }, [activeAlarmId]);

  // An ended alarm keeps its snoozed view; its snooze never ends here.
  useEffect(() => {
    if (!snoozeEndTime || isDismissed) return;

    const interval = setInterval(() => {
      const remaining = Math.max(0, snoozeEndTime.getTime() - Date.now());
      setSnoozeTimeRemaining(Math.ceil(remaining / 1000));

      if (remaining <= 0) {
        clearInterval(interval);
        snoozingRef.current = false;
        setIsSnoozed(false);
        setSnoozeEndTime(null);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [snoozeEndTime, isDismissed]);

  // The re-ring alarm sounds natively at the same moment; this restores the screen.
  useEffect(() => {
    if (quietUntil === null) return;
    const id = setTimeout(() => setQuietClock(Date.now()), Math.max(0, quietUntil - Date.now()));
    return () => clearTimeout(id);
  }, [quietUntil]);

  useEffect(() => {
    if (isSnoozed || isDismissed || quiet || !vibrationPattern) {
      Vibration.cancel();
      return;
    }
    Vibration.vibrate([...vibrationPattern], true);
    return () => Vibration.cancel();
  }, [isSnoozed, isDismissed, quiet, vibrationPattern]);

  // From the quiet's silence until the quiet shows, or until it fails.
  const quietPendingRef = useRef(false);
  useEffect(() => {
    if (quiet) quietPendingRef.current = false;
  }, [quiet]);

  // The quiet being confirmed; an ending waits for it.
  const quietInFlightRef = useRef<Promise<QuietResult | null> | null>(null);

  // The one ending; a second press shares it and reaches native no second time.
  const endingRef = useRef<Promise<void> | null>(null);
  const leftRef = useRef(false);
  // A late ending must not navigate from a screen that has gone.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /** Silences the alarm for good and records how it ended, once. */
  const endAlarm = useCallback(
    (outcome: ExpoAlarm.AlarmOutcome): Promise<void> => {
      endingRef.current ??= (async () => {
        dismissedRef.current = true;
        quietGenRef.current += 1;
        setIsDismissed(true);
        // A quiet or snooze in flight delays the completion below; the press
        // records it.
        if (quietInFlightRef.current || snoozeInFlightRef.current) {
          markCompleted(activeAlarmId);
        }
        Vibration.cancel();
        try {
          ExpoAlarm.stopAllAlarmEffects();
        } catch (error) {
          alarmLog.e("AlarmScreen", `silencing threw: ${String(error)}`);
        }
        ExpoAlarm.restoreSystemVolume();
        // A quiet or snooze that committed first leaves its alarm armed.
        const quieted = await quietInFlightRef.current?.catch(() => null);
        const snoozed = await snoozeInFlightRef.current;
        const endingId = snoozed?.snoozeId ?? quieted?.quietId ?? activeAlarmId;
        markAlarmHandled(endingId);
        await completeAndRescheduleAlarm(endingId, { outcome });
      })();
      return endingRef.current;
    },
    [activeAlarmId]
  );

  // A held native queue can keep the ending waiting; the person leaves anyway.
  // A snooze being set owns the alarm until it is set, fails or its wait ends.
  const endAndLeave = useCallback(
    async (outcome: ExpoAlarm.AlarmOutcome) => {
      if (leftRef.current || snoozeAskedRef.current) return;
      leftRef.current = true;
      const ending = endAlarm(outcome).catch((error: unknown) =>
        alarmLog.e("AlarmScreen", `ending failed: ${String(error)}`)
      );
      await withTimeout(ending, ALARM_END_WAIT_MS, undefined);
      setEndWaitOver(true);
      router.replace(BACK_DESTINATION.HOME.href);
    },
    [endAlarm]
  );

  // The solved panel shows while the ending waits; its Close leaves first.
  const handleChallengeComplete = useCallback(async () => {
    const ending = endAlarm(ExpoAlarm.ALARM_OUTCOME.SOLVED).catch((error: unknown) =>
      alarmLog.e("AlarmScreen", `ending failed: ${String(error)}`)
    );
    await withTimeout(ending, ALARM_END_WAIT_MS, undefined);
    setEndWaitOver(true);
    if (mountedRef.current && !leftRef.current) {
      leftRef.current = true;
      router.replace({
        pathname: ALARM_SCREEN_PATH.COMPLETE,
        params: {
          alarmId: activeAlarmId,
          alarmType,
          // The ending deletes the record; the page shows the moment this screen showed.
          ...(sentMoment !== undefined && { prayerMoment: prayerMomentParam(sentMoment) }),
        },
      });
    }
    await ending;
    clearAlarmScreenActive(activeAlarmId);
  }, [endAlarm, activeAlarmId, alarmType, sentMoment]);

  /** An alarm with no task stops at its one press. */
  const handlePlainStop = useCallback(
    () => endAndLeave(ExpoAlarm.ALARM_OUTCOME.SOLVED),
    [endAndLeave]
  );

  const handleClose = useCallback(() => {
    leftRef.current = true;
    router.replace(BACK_DESTINATION.HOME.href);
  }, []);

  const handleStop = useCallback(() => endAndLeave(ExpoAlarm.ALARM_OUTCOME.STOPPED), [endAndLeave]);

  const ringAgain = useCallback(async () => {
    const gen = quietGenRef.current;
    const ringCount = ++ringCountRef.current;
    await startSound(alarmSettings.sound, alarmSettings.volume).catch((error: unknown) =>
      log.w("Sound", `alarm sound did not start: ${String(error)}`)
    );
    if (yieldLateStart(gen, ringCount)) return;
    if (vibrationPattern) {
      ExpoAlarm.startAlarmVibration(alarmSettings.vibration.pattern);
      Vibration.vibrate([...vibrationPattern], true);
    }
  }, [
    alarmSettings.sound,
    alarmSettings.volume,
    alarmSettings.vibration.pattern,
    vibrationPattern,
    yieldLateStart,
  ]);

  /** Pauses the sound and vibration while the person works on the task. */
  const handleQuietStart = useCallback(() => {
    if (dismissedRef.current) return;
    quietGenRef.current += 1;
    // The alarm vibrates natively; cancel() reaches only a JS vibration.
    Vibration.cancel();
    ExpoAlarm.stopAlarmVibration();
    ExpoAlarm.stopAlarmSound();
  }, []);

  const handleQuietEnd = useCallback(async () => {
    if (dismissedRef.current || quietPendingRef.current || snoozingRef.current || quiet) return;
    await ringAgain();
  }, [quiet, ringAgain]);

  const handleSnooze = useCallback(async () => {
    // One snooze at a time, none once Stop or a quiet began: first verb wins.
    if (!canSnooze || snoozingRef.current || endingRef.current || quietAskedRef.current) return;

    Vibration.cancel();
    quietGenRef.current += 1;
    snoozingRef.current = true;
    snoozeAskedRef.current = true;
    setSnoozeAsked(true);
    setSnoozeInFlight(true);
    const letStop = () => {
      snoozeAskedRef.current = false;
      setSnoozeAsked(false);
    };

    const snoozeDuration = alarmSettings.snooze.durationMinutes;
    // A snooze that throws is a failed snooze, so the guard never outlives it.
    const asking = snoozeAlarm(activeAlarmId, snoozeDuration).catch((error: unknown) => {
      alarmLog.e("AlarmScreen", `snooze threw: ${String(error)}`);
      return null;
    });
    snoozeInFlightRef.current = asking;
    void withTimeout(asking, ALARM_END_WAIT_MS, null).then(letStop);
    const result = await asking;
    snoozeInFlightRef.current = null;
    setSnoozeInFlight(false);
    letStop();
    // A Stop pressed meanwhile owns the alarm and ends what the snooze armed.
    if (dismissedRef.current) return;
    if (!result) {
      // The alarm is still armed, so it rings until the challenge is solved.
      snoozingRef.current = false;
      await ringAgain();
      return;
    }
    markAlarmHandled(activeAlarmId);
    setActiveAlarmId(result.snoozeId);
    setConfirming(false);
    setIsSnoozed(true);
    setSnoozeEndTime(result.snoozeEndTime);
    setSnoozeTimeRemaining(snoozeDuration * 60);
  }, [activeAlarmId, canSnooze, alarmSettings.snooze.durationMinutes, snoozeAlarm, ringAgain]);

  const confirmQuiet = useCallback(async () => {
    if (quieting || dismissedRef.current || snoozingRef.current) return;
    quietAskedRef.current = true;
    setQuieting(true);
    setFailed(false);
    try {
      const { persist } = useEmergencyQuietStore;
      await waitForHydration(persist, { timeoutMs: ALARM_HYDRATION_TIMEOUT_MS });
      if (dismissedRef.current) return;
      const inFlight = quietAlarm(activeAlarmId, {
        ringsAt: new Date(quietEndsAt(Date.now())),
        recordUse: () => {
          if (dismissedRef.current) throw new Error("alarm ended");
          // An unread count could hand out a use already spent.
          if (!persist.hasHydrated()) throw new Error("emergency quiet count not read");
          useEmergencyQuietStore.getState().recordUse(Date.now());
        },
        silence: () => {
          quietPendingRef.current = true;
          quietGenRef.current += 1;
          Vibration.cancel();
        },
      });
      quietInFlightRef.current = inFlight;
      const result = await inFlight;
      // The ending owns the alarm from here.
      if (dismissedRef.current) return;
      if (!result) {
        quietPendingRef.current = false;
        setFailed(true);
        return;
      }
      markAlarmHandled(activeAlarmId);
      setActiveAlarmId(result.quietId);
      setConfirming(false);
    } catch (error) {
      log.w("Quiet", `emergency quiet failed: ${String(error)}`);
      quietPendingRef.current = false;
      setFailed(true);
    } finally {
      quietInFlightRef.current = null;
      quietAskedRef.current = false;
      setQuieting(false);
    }
  }, [quieting, quietAlarm, activeAlarmId]);

  const emergency: EmergencyQuietControl = {
    hasTask: alarmSettings.tasks.length > 0,
    preview: alarm?.isPreview === true,
    // A snooze being set hides the offer, as a set one does.
    snoozed: isSnoozed || snoozeInFlight,
    used: alarm?.quietUsed === true,
    quietUntil,
    confirming,
    quieting,
    failed,
    open: () => {
      setFailed(false);
      setConfirming(true);
    },
    back: () => setConfirming(false),
    confirm: confirmQuiet,
  };

  return {
    isSnoozed,
    isDismissed,
    /** Stop began, or a snooze request still within its wait. */
    stopDisabled: isDismissed || snoozeAsked,
    /** Stop or a snooze request began. */
    snoozeDisabled: isDismissed || snoozeInFlight,
    snoozeEndTime,
    snoozeTimeRemaining,
    canSnooze,
    snoozeIsOpen,
    snoozeEnabled: alarmSettings.snooze.enabled,
    snoozeMinutes: alarmSettings.snooze.durationMinutes,
    remainingSnoozes,
    tasks: alarmSettings.tasks,
    handleChallengeComplete,
    handlePlainStop,
    handleClose,
    handleStop,
    handleSnooze,
    handleQuietStart,
    handleQuietEnd,
    emergency,
  };
}
