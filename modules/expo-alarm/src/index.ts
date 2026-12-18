import { Platform } from "react-native";
import {
  requireOptionalNativeModule,
  EventEmitter,
  type EventSubscription,
} from "expo-modules-core";

export type AuthorizationStatus = "notDetermined" | "authorized" | "denied";

export type AlarmType = "fajr" | "jummah" | "custom";

export interface ScheduleAlarmParams {
  id: string;
  triggerDate: Date;
  title: string;
  alarmType: AlarmType;
  sound?: string;
  dismissText?: string;
  openText?: string;
  // iOS only: present a live countdown (Dynamic Island / lock screen) before the
  // alarm fires. Used by the preview alarm; ignored on Android.
  countdown?: boolean;
  // Snoozes already taken; Android caps the overlay's snooze with it.
  snoozeCount?: number;
  // Android: this alarm has had its emergency quiet, so the overlay offers none.
  quietUsed?: boolean;
  // Android: a preview ring, which the overlay offers no quiet on.
  isPreview?: boolean;
  // Android: the prayer's moment the ringing screen shows; null shows the clock.
  prayerMoment?: PrayerMomentParams | null;
}

/** An instant in epoch ms and the IANA zone its clock is read in. */
export interface PrayerMomentParams {
  at: number;
  timezone: string;
}

const NativeModule = requireOptionalNativeModule("ExpoAlarm");
const isAvailable = NativeModule !== null;
/** iOS: background time is running out; App Group work must stop now. */
export const BACKGROUND_TIME_EXPIRING_EVENT = "onBackgroundTimeExpiring";

/** What `beginBackgroundWork` returns while the running task is expiring. */
export const BACKGROUND_WORK_REFUSED = 0;

// Events the native module declares with `Events(...)`.
type ExpoAlarmEvents = {
  onPlaybackFinished: () => void;
  [BACKGROUND_TIME_EXPIRING_EVENT]: () => void;
};

const emitter = NativeModule ? new EventEmitter<ExpoAlarmEvents>(NativeModule) : null;

export const addListener = <EventName extends keyof ExpoAlarmEvents>(
  eventName: EventName,
  listener: ExpoAlarmEvents[EventName]
): EventSubscription => {
  if (!emitter) {
    return { remove: () => {} };
  }
  return emitter.addListener(eventName, listener);
};

export const isNativeModuleAvailable = (): boolean => {
  return isAvailable;
};

export const isAlarmKitAvailable = async (): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.isAlarmKitAvailable();
};

export type BackgroundRefreshStatus = "available" | "denied" | "restricted" | "unknown";

export const getBackgroundRefreshStatus = (): BackgroundRefreshStatus => {
  if (!isAvailable) return "unknown";
  return NativeModule.getBackgroundRefreshStatus();
};

// No module answers "denied"; the app logger is outside this package.
export const requestAuthorization = async (): Promise<AuthorizationStatus> => {
  if (!isAvailable) return "denied";
  return NativeModule.requestAuthorization();
};

export const getAuthorizationStatus = async (): Promise<AuthorizationStatus> => {
  if (!isAvailable) return "denied";
  return NativeModule.getAuthorizationStatus();
};

// Only iOS needs Live Activities, so only iOS reads a failed check as "off".
const liveActivitiesWhenUnknown = () => Platform.select({ ios: false, default: true });

/** Whether Live Activities show; AlarmKit alarms are silent without them. */
export const areLiveActivitiesEnabled = async (): Promise<boolean> => {
  if (!isAvailable) return liveActivitiesWhenUnknown();
  try {
    return await NativeModule.areLiveActivitiesEnabled();
  } catch {
    return liveActivitiesWhenUnknown();
  }
};

export const scheduleAlarm = async (params: ScheduleAlarmParams): Promise<boolean> => {
  if (!isAvailable) return false;

  return NativeModule.scheduleAlarm({
    id: params.id,
    triggerTimestamp: params.triggerDate.getTime(),
    title: params.title,
    alarmType: params.alarmType,
    sound: params.sound ?? "",
    dismissText: params.dismissText ?? "",
    openText: params.openText ?? "",
    countdown: params.countdown ?? false,
    snoozeCount: params.snoozeCount ?? 0,
    quietUsed: params.quietUsed ?? false,
    isPreview: params.isPreview ?? false,
    prayerMomentAt: params.prayerMoment?.at ?? null,
    prayerTimezone: params.prayerMoment?.timezone ?? null,
  });
};

export const cancelAlarm = async (id: string): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.cancelAlarm(id);
};

export const cancelAllAlarms = async (): Promise<void> => {
  if (!isAvailable) return;
  return NativeModule.cancelAllAlarms();
};

export const getScheduledAlarmIds = async (): Promise<string[]> => {
  if (!isAvailable) return [];
  return NativeModule.getScheduledAlarmIds();
};

// Android: uncompleted alarms native will ring later, a deferred re-arm
// included. iOS and a failed read give an empty list.
export const getFutureAlarmIds = async (): Promise<string[]> => {
  if (Platform.OS !== "android" || !isAvailable) return [];
  try {
    return await NativeModule.getFutureAlarmIds();
  } catch {
    return [];
  }
};

export const markAlarmCompleted = (id: string): boolean => {
  if (!isAvailable) return false;
  return NativeModule.markAlarmCompleted(id);
};

export const deleteAlarmFromDB = (id: string): boolean => {
  if (!isAvailable) return false;
  return NativeModule.deleteAlarmFromDB(id);
};

export interface StartLiveActivityParams {
  alarmId: string;
  alarmType: AlarmType;
  title: string;
  triggerDate: Date;
  state?: "countdown" | "snoozed";
}

export const startLiveActivity = async (
  params: StartLiveActivityParams
): Promise<string | null> => {
  if (!isAvailable) return null;
  return NativeModule.startLiveActivity(
    params.alarmId,
    params.alarmType,
    params.title,
    params.triggerDate.getTime(),
    params.state ?? "countdown"
  );
};

export const updateLiveActivity = async (
  activityId: string,
  state: "countdown" | "firing" | "snoozed"
): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.updateLiveActivity(activityId, state);
};

export const endLiveActivity = async (activityId: string): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.endLiveActivity(activityId);
};

export const endAllLiveActivities = async (): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.endAllLiveActivities();
};

export interface PendingChallenge {
  alarmId: string;
  alarmType: string;
  title: string;
  // Milliseconds since the epoch; both native stores keep seconds.
  timestamp: number;
}

export const getPendingChallenge = async (): Promise<PendingChallenge | null> => {
  if (!isAvailable) return null;
  const result = await NativeModule.getPendingChallenge();
  if (!result) return null;
  return {
    alarmId: result.alarmId,
    alarmType: result.alarmType,
    title: result.title,
    timestamp: result.timestamp * 1000,
  };
};

// Completes the alarm and clears its challenge only when the row names
// ownerId. A missing owner is refused: the native clear without one acts on
// any alarm's row.
export const clearPendingChallenge = async (ownerId: string): Promise<boolean> => {
  if (!isAvailable || typeof ownerId !== "string" || ownerId === "") return false;
  return NativeModule.clearPendingChallenge(ownerId);
};

// Completes and clears whichever alarm's challenge is pending.
export const clearAnyPendingChallenge = async (): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.clearPendingChallenge();
};

export const clearCompletedChallenges = async (): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.clearCompletedChallenges();
};

// Ids of alarms flagged completed — the cross-platform record that an alarm finished,
// cleared when the id is scheduled again. The Android completed queue is narrower: the
// work list of overlay completions still awaiting recurrence rescheduling.
export const getCompletedAlarmIds = async (): Promise<string[]> => {
  if (!isAvailable) return [];
  return NativeModule.getCompletedAlarmIds();
};

/** Longest debug lock hold; the native side keeps the same bound. */
const DEBUG_HOLD_MAX_SECONDS = 600;

// iOS only: holds the alarm database's write lock for `seconds`, then rolls
// back; `cutShort` when it rolled back early as background time ran out.
// Rejects where the native function is missing.
export const holdAlarmDbWriteLock = async (seconds: number): Promise<{ cutShort: boolean }> => {
  if (Platform.OS !== "ios" || typeof NativeModule?.debugHoldAlarmDbWriteLock !== "function") {
    throw new Error("debugHoldAlarmDbWriteLock is not in this build");
  }
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > DEBUG_HOLD_MAX_SECONDS) {
    throw new Error(`seconds must be above 0 and at most ${DEBUG_HOLD_MAX_SECONDS}`);
  }
  const end: { cutShort?: boolean } | null = await NativeModule.debugHoldAlarmDbWriteLock(seconds);
  return { cutShort: end?.cutShort === true };
};

// iOS: asks for background time so the app is not suspended while it holds a
// lock on an App Group file. Returns null off iOS or where the native function
// is missing, and BACKGROUND_WORK_REFUSED while the running task is expiring:
// no work may start then.
export const beginBackgroundWork = (name: string): number | null => {
  if (Platform.OS !== "ios" || typeof NativeModule?.beginBackgroundWork !== "function") {
    return null;
  }
  return NativeModule.beginBackgroundWork(name);
};

/** Ends background time `beginBackgroundWork` returned. */
export const endBackgroundWork = (id: number): void => {
  if (Platform.OS !== "ios" || typeof NativeModule?.endBackgroundWork !== "function") return;
  NativeModule.endBackgroundWork(id);
};

// How an alarm ended; only a solved one is a wake-up. The overlay writes
// SOLVED or ABANDONED; STOPPED is the task screen's way out.
export const ALARM_OUTCOME = {
  SOLVED: "solved",
  ABANDONED: "abandoned",
  STOPPED: "stopped",
} as const;
export type AlarmOutcome = (typeof ALARM_OUTCOME)[keyof typeof ALARM_OUTCOME];

// Completed queue (alarms completed via Android overlay, need JS processing)
export interface CompletedAlarm {
  id: number;
  alarmId: string;
  alarmType: string;
  title: string;
  completedAt: number;
  outcome: AlarmOutcome;
}

export const getCompletedQueue = async (): Promise<CompletedAlarm[]> => {
  if (!isAvailable) return [];
  return NativeModule.getCompletedQueue();
};

// Clears the given queue row ids so concurrent overlay inserts survive to the
// next drain. Falls back to clearing the whole table if the native module
// predates the id-scoped variant, or when no ids are supplied.
export const clearCompletedQueue = async (ids?: number[]): Promise<boolean> => {
  if (!isAvailable) return false;
  if (ids && ids.length > 0) {
    try {
      return await NativeModule.clearCompletedQueueByIds(ids);
    } catch {
      return NativeModule.clearCompletedQueue();
    }
  }
  return NativeModule.clearCompletedQueue();
};

// Snooze queue (alarms snoozed via Android overlay, need JS processing)
export interface SnoozedAlarm {
  id: number;
  originalAlarmId: string;
  snoozeAlarmId: string;
  alarmType: string;
  title: string;
  snoozeCount: number;
  snoozeEndTime: number;
  // The new alarm is an emergency quiet's re-ring, or a snooze after one.
  quietUsed: boolean;
}

export const getSnoozeQueue = async (): Promise<SnoozedAlarm[]> => {
  if (!isAvailable) return [];
  return NativeModule.getSnoozeQueue();
};

// Clears the given queue row ids so concurrent overlay inserts survive to the
// next drain. Falls back to clearing the whole table if the native module
// predates the id-scoped variant, or when no ids are supplied.
export const clearSnoozeQueue = async (ids?: number[]): Promise<boolean> => {
  if (!isAvailable) return false;
  if (ids && ids.length > 0) {
    try {
      return await NativeModule.clearSnoozeQueueByIds(ids);
    } catch {
      return NativeModule.clearSnoozeQueue();
    }
  }
  return NativeModule.clearSnoozeQueue();
};

// The emergency quiet count as the alarm database holds it; the app reads it
// with its own ledger reader.
export interface NativeQuietLedger {
  allowance: number;
  raise: { to: number; from: number } | null;
  month: number | null;
  used: number;
  lastWriteAt: number | null;
}

// Android keeps the count in the alarm database, so the overlay spends it with
// the app closed; iOS keeps it in the app alone.
export const hasNativeQuietLedger = (): boolean => Platform.OS === "android" && isAvailable;

export const getQuietLedger = (): NativeQuietLedger => NativeModule.getQuietLedger();

// Writes the app's saved ledger unless a seed already wrote one; returns the row.
export const seedQuietLedger = (ledger: NativeQuietLedger, now: number): NativeQuietLedger =>
  NativeModule.seedQuietLedger(
    {
      allowance: ledger.allowance,
      used: ledger.used,
      ...(ledger.raise && { raiseTo: ledger.raise.to, raiseFrom: ledger.raise.from }),
      ...(ledger.month !== null && { month: ledger.month }),
      ...(ledger.lastWriteAt !== null && { lastWriteAt: ledger.lastWriteAt }),
    },
    now
  );

// Null, with nothing counted, when none is left or no seed wrote a ledger yet.
export const recordQuietUse = (now: number): NativeQuietLedger | null =>
  NativeModule.recordQuietUse(now);

// Null, with nothing written, when no seed wrote a ledger yet.
export const setQuietAllowance = (allowance: number, now: number): NativeQuietLedger | null =>
  NativeModule.setQuietAllowance(allowance, now);

export const cancelAllBackups = async (): Promise<number> => {
  if (!isAvailable) return 0;
  return NativeModule.cancelAllBackups();
};

export const startAlarmSound = async (soundName: string = "beep"): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.startAlarmSound(soundName);
};

export const stopAlarmSound = async (): Promise<boolean> => {
  if (!isAvailable) return false;
  return NativeModule.stopAlarmSound();
};

export const isAlarmSoundPlaying = (): boolean => {
  if (!isAvailable) return false;
  return NativeModule.isAlarmSoundPlaying();
};

// Saves the text native code shows while an alarm rings, in the app's language.
export const setAlarmCopy = (copy: Record<string, string>): boolean => {
  if (!isAvailable) return false;
  return NativeModule.setAlarmCopy(copy);
};

// Saves the app's theme for the Android overlay: the mode, the stored days'
// span, and their lit spans as flat [start, end] pairs, all in ms.
export const setAlarmLook = (
  mode: string,
  from: number,
  until: number,
  light: readonly number[]
): boolean => {
  if (Platform.OS !== "android" || !isAvailable) return false;
  return NativeModule.setAlarmLook(mode, from, until, light);
};

/** Stops the alarm's vibration and leaves its sound and volume alone. */
export const stopAlarmVibration = (): boolean => {
  if (!isAvailable) return false;
  return NativeModule.stopAlarmVibration();
};

/** Starts the alarm's vibration and leaves its sound and volume alone. iOS has one vibration. */
export const startAlarmVibration = (pattern: NativeAlarmSettings["vibrationPattern"]): boolean => {
  if (!isAvailable) return false;
  return NativeModule.startAlarmVibration(pattern);
};

export const stopAllAlarmEffects = (): boolean => {
  if (!isAvailable) return false;
  return NativeModule.stopAllAlarmEffects();
};

export const setAlarmVolume = (volume: number): boolean => {
  if (!isAvailable) return false;
  return NativeModule.setAlarmVolume(Math.max(0, Math.min(1, volume)));
};

export const getAlarmVolume = (): number => {
  if (!isAvailable) return 1.0;
  return NativeModule.getAlarmVolume();
};

export const saveSystemVolume = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.saveSystemVolume();
  } catch {
    return false;
  }
};

export const restoreSystemVolume = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.restoreSystemVolume();
  } catch {
    return false;
  }
};

export interface AlarmKitAlarm {
  id: string;
  state: string;
  triggerDate?: number;
  scheduleType?: string;
  hour?: number;
  minute?: number;
}

export const getAlarmKitAlarms = async (): Promise<AlarmKitAlarm[]> => {
  if (!isAvailable) return [];
  return NativeModule.getAlarmKitAlarms();
};

export interface NativeLogEntry {
  timestamp: string;
  category: string;
  level: string;
  message: string;
  error?: string;
}

export const getNativeLogs = async (): Promise<NativeLogEntry[]> => {
  if (!isAvailable) return [];
  return NativeModule.getNativeLogs();
};

export const getPersistentLog = (): string => {
  if (!isAvailable) return "";
  return NativeModule.getPersistentLog();
};

export const clearPersistentLog = (): boolean => {
  if (!isAvailable) return false;
  return NativeModule.clearPersistentLog();
};

export const getNextAlarmTime = (): number | null => {
  if (!isAvailable) return null;
  return NativeModule.getNextAlarmTime();
};

// Android grant reads: one that cannot answer counts as not granted.

// Android-specific: battery optimization exemption
export const isBatteryOptimizationExempt = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.isBatteryOptimizationExempt();
  } catch {
    return false;
  }
};

export const requestBatteryOptimizationExemption = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.requestBatteryOptimizationExemption();
  } catch {
    return false;
  }
};

// Android-specific: exact alarm permission (API 31+)
export const canScheduleExactAlarms = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.canScheduleExactAlarms();
  } catch {
    return false;
  }
};

export const requestExactAlarmPermission = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.requestExactAlarmPermission();
  } catch {
    return false;
  }
};

// Android-specific: full-screen intent permission (API 34+)
export const canUseFullScreenIntent = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.canUseFullScreenIntent();
  } catch {
    return false;
  }
};

export const requestFullScreenIntentPermission = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.requestFullScreenIntentPermission();
  } catch {
    return false;
  }
};

// Android-specific: draw over apps (SYSTEM_ALERT_WINDOW)
export const canDrawOverlays = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.canDrawOverlays();
  } catch {
    return false;
  }
};

// A read only Android answers; iOS, a missing module and a throw give fallback.
const readAndroid = <T>(read: () => T, fallback: T): T => {
  if (Platform.OS !== "android" || !isAvailable) return fallback;
  try {
    return read();
  } catch {
    return fallback;
  }
};

// Android: whether draw-over-apps lets the native overlay draw each ringing
// alarm. Native owns the rule; iOS always uses the app's screen.
export const usesNativeOverlay = (): boolean =>
  readAndroid(() => NativeModule.usesNativeOverlay(), false);

// Android: whether the overlay's service runs, from its start until its
// destroy; a failed draw stops it.
export const isOverlayShowing = (): boolean =>
  readAndroid(() => NativeModule.isOverlayShowing(), false);

// Android: the id the alarm service is ringing, null when it is silent.
export const getRingingAlarmId = (): string | null =>
  readAndroid(() => NativeModule.getRingingAlarmId() ?? null, null);

export const requestDrawOverlaysPermission = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.requestDrawOverlaysPermission();
  } catch {
    return false;
  }
};

// Android-specific: auto-start (OEM-specific)
export const getDeviceManufacturer = (): string => {
  if (!isAvailable) return "unknown";
  try {
    return NativeModule.getDeviceManufacturer();
  } catch {
    return "unknown";
  }
};

export const hasAutoStartSettings = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.hasAutoStartSettings();
  } catch {
    return false;
  }
};

export const openAutoStartSettings = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.openAutoStartSettings();
  } catch {
    return false;
  }
};

// Challenge values the native overlay reads from stored alarm settings.
export const CHALLENGE_TYPE = {
  NONE: "none",
  TAP: "tap",
  MATH: "math",
  DHIKR: "dhikr",
} as const;

export type ChallengeType = (typeof CHALLENGE_TYPE)[keyof typeof CHALLENGE_TYPE];

export const CHALLENGE_DIFFICULTY = {
  EASY: "easy",
  MEDIUM: "medium",
  HARD: "hard",
} as const;

export type ChallengeDifficulty = (typeof CHALLENGE_DIFFICULTY)[keyof typeof CHALLENGE_DIFFICULTY];

/** One wake-up task; a board's absent options are left out. */
export interface NativeWakeTask {
  id: string;
  difficulty?: ChallengeDifficulty;
  steps?: number;
}

// Native alarm settings (Android only)
export interface NativeAlarmSettings {
  enabled: boolean;
  sound: string;
  volume: number;
  challengeType: ChallengeType;
  challengeDifficulty: ChallengeDifficulty;
  challengeCount: number;
  gentleWakeUpEnabled: boolean;
  gentleWakeUpDuration: number;
  vibrationEnabled: boolean;
  vibrationPattern: "default" | "gentle" | "aggressive";
  snoozeEnabled: boolean;
  snoozeMaxCount: number;
  snoozeDuration: number;
  /** Android only; rebuilt from the challenge fields when the two disagree. */
  tasks?: readonly NativeWakeTask[];
}

export const openNativeSettings = (alarmType: "fajr" | "jummah"): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.openNativeSettings(alarmType);
  } catch {
    return false;
  }
};

export const getAlarmSettings = async (
  alarmType: "fajr" | "jummah"
): Promise<NativeAlarmSettings | null> => {
  if (!isAvailable) return null;
  try {
    return await NativeModule.getAlarmSettings(alarmType);
  } catch {
    return null;
  }
};

export const setAlarmSettings = async (
  alarmType: "fajr" | "jummah",
  settings: Partial<NativeAlarmSettings>
): Promise<boolean> => {
  if (!isAvailable) return false;
  try {
    return await NativeModule.setAlarmSettings(alarmType, settings);
  } catch {
    return false;
  }
};

export const isAlarmTypeEnabled = (alarmType: "fajr" | "jummah"): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.isAlarmTypeEnabled(alarmType);
  } catch {
    return false;
  }
};

// System alarm sounds
export interface SystemSound {
  id: string; // URI string for system sounds, resource name for bundled
  name: string; // Display name
  isSystem: boolean;
}

export const getSystemAlarmSounds = async (): Promise<SystemSound[]> => {
  if (!isAvailable) return [];
  try {
    const sounds = await NativeModule.getSystemAlarmSounds();
    return sounds.map((s: { id: string; name: string; isSystem: string }) => ({
      id: s.id,
      name: s.name,
      isSystem: s.isSystem === "true",
    }));
  } catch {
    return [];
  }
};

// -- Athan Playback Service (Android) --

export interface ScheduleAthanParams {
  id: string;
  triggerDate: Date;
  prayerId: string;
  soundName: string;
  title: string;
  stopLabel: string;
}

/** Why the native athan player did not take a booking. */
export const ATHAN_REFUSAL = {
  NO_MODULE: "no_module",
  /** Android 12+ without exact-alarm permission: the native `false`. */
  NO_EXACT_ALARM: "no_exact_alarm",
  NATIVE_ERROR: "native_error",
} as const;
export type AthanRefusal = (typeof ATHAN_REFUSAL)[keyof typeof ATHAN_REFUSAL];

export type AthanBooking =
  { booked: true } | { booked: false; refusal: AthanRefusal; error?: unknown };

export const scheduleAthan = async (params: ScheduleAthanParams): Promise<AthanBooking> => {
  if (!isAvailable) return { booked: false, refusal: ATHAN_REFUSAL.NO_MODULE };
  try {
    const booked: boolean = await NativeModule.scheduleAthan(
      params.id,
      params.triggerDate.getTime(),
      params.prayerId,
      params.soundName,
      params.title,
      params.stopLabel
    );
    return booked ? { booked } : { booked, refusal: ATHAN_REFUSAL.NO_EXACT_ALARM };
  } catch (error) {
    return { booked: false, refusal: ATHAN_REFUSAL.NATIVE_ERROR, error };
  }
};

export const cancelAthan = async (id: string): Promise<boolean> => {
  if (!isAvailable) return false;
  try {
    return await NativeModule.cancelAthan(id);
  } catch {
    return false;
  }
};

export const cancelAllAthans = async (ids: string[]): Promise<boolean> => {
  if (!isAvailable) return false;
  try {
    return await NativeModule.cancelAllAthans(ids);
  } catch {
    return false;
  }
};

export const stopAthan = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.stopAthan();
  } catch {
    return false;
  }
};

export const isAthanPlaying = (): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.isAthanPlaying();
  } catch {
    return false;
  }
};

export const setAthanAudioStream = (stream: "media" | "ringer"): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.setAthanAudioStream(stream);
  } catch {
    return false;
  }
};

export const setIqamaAudioStream = (stream: "media" | "ringer"): boolean => {
  if (!isAvailable) return false;
  try {
    return NativeModule.setIqamaAudioStream(stream);
  } catch {
    return false;
  }
};

export default {
  isNativeModuleAvailable,
  isAlarmKitAvailable,
  getBackgroundRefreshStatus,
  requestAuthorization,
  getAuthorizationStatus,
  areLiveActivitiesEnabled,
  scheduleAlarm,
  cancelAlarm,
  cancelAllAlarms,
  getScheduledAlarmIds,
  getFutureAlarmIds,
  markAlarmCompleted,
  deleteAlarmFromDB,
  startLiveActivity,
  updateLiveActivity,
  endLiveActivity,
  endAllLiveActivities,
  getPendingChallenge,
  clearPendingChallenge,
  clearAnyPendingChallenge,
  clearCompletedChallenges,
  getCompletedAlarmIds,
  getCompletedQueue,
  clearCompletedQueue,
  getSnoozeQueue,
  clearSnoozeQueue,
  hasNativeQuietLedger,
  getQuietLedger,
  seedQuietLedger,
  recordQuietUse,
  setQuietAllowance,
  cancelAllBackups,
  startAlarmSound,
  stopAlarmSound,
  isAlarmSoundPlaying,
  setAlarmCopy,
  stopAlarmVibration,
  startAlarmVibration,
  stopAllAlarmEffects,
  setAlarmVolume,
  getAlarmVolume,
  saveSystemVolume,
  restoreSystemVolume,
  getAlarmKitAlarms,
  getNativeLogs,
  getPersistentLog,
  clearPersistentLog,
  getNextAlarmTime,
  isBatteryOptimizationExempt,
  requestBatteryOptimizationExemption,
  canScheduleExactAlarms,
  requestExactAlarmPermission,
  canUseFullScreenIntent,
  requestFullScreenIntentPermission,
  canDrawOverlays,
  usesNativeOverlay,
  isOverlayShowing,
  getRingingAlarmId,
  requestDrawOverlaysPermission,
  getDeviceManufacturer,
  hasAutoStartSettings,
  openAutoStartSettings,
  openNativeSettings,
  getAlarmSettings,
  setAlarmSettings,
  isAlarmTypeEnabled,
  getSystemAlarmSounds,
  scheduleAthan,
  cancelAthan,
  cancelAllAthans,
  stopAthan,
  isAthanPlaying,
  setAthanAudioStream,
  setIqamaAudioStream,
};
