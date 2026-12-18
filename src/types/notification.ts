import type { BookingReason } from "@/constants/logEvents/booking";
import type { OtherTimingId } from "@/constants/Prayer";
// Constants
import type {
  NOTIFICATION_TYPE,
  PRAYER_NOTIFICATION_TYPES,
  SYSTEM_SOUND,
} from "@/constants/Notification";
import { IqamaSoundKey, PrayerSoundKey, PreAthanSoundKey, QadaSoundKey } from "@/constants/sounds";

// Enums
import {
  type AudioStream,
  LocalPermissionStatus,
  type SchedulingSkipReasonValue,
} from "@/enums/notifications";

// Types
import type { NotificationSoundKey } from "@/types/sound";
import type { CustomSoundKey } from "@/types/customSound";
import type { AthkarSessionType } from "@/types/athkar";

export type PrayerNotificationConfig = NotificationConfig & {
  sound: PrayerSoundKey | CustomSoundKey;
};

export type IqamaNotificationConfig = NotificationWithTiming & {
  sound: IqamaSoundKey | CustomSoundKey;
};

export type PreAthanNotificationConfig = NotificationWithTiming & {
  sound: PreAthanSoundKey | CustomSoundKey;
};

export type QadaNotificationConfig = {
  enabled: boolean;
  sound: QadaSoundKey | typeof SYSTEM_SOUND;
  vibration: boolean;
};

export type NotificationPermissionsState = {
  status: LocalPermissionStatus;
  canRequestAgain: boolean;
};

// `skipReason` marks an expected no-op (nothing to schedule); `error` marks a
// genuine failure. Callers log the two at different levels.
export type SchedulingResult = {
  success: boolean;
  scheduledCount: number;
  failedCount?: number;
  error?: Error;
  skipReason?: SchedulingSkipReasonValue;
  // ISO time of the latest scheduled item — the end of the notification horizon.
  lastScheduledAt?: string;
};

export type AthkarNotificationSettings = {
  type: AthkarSessionType;
  enabled: boolean;
  hour: number;
  minute: number;
};

export type { OtherTimingId };

export type OtherTimingNotifications = Record<OtherTimingId, boolean>;

export type DuhaTimePreference = {
  hour: number;
  minute: number;
};

export type NotificationOptions = {
  vibrate?: boolean;
  categoryId?: string;
  channelId?: string;
  /** iOS: asks to come through a Focus; only the athan sets it. */
  timeSensitive?: boolean;
};

export type NotificationState = {
  isScheduling: boolean;
  // Open batches. Writes hold their reschedule while this is above zero.
  batchDepth: number;
  // A reschedule the app owes but has not run. Survives a crash so the next launch pays it.
  pendingReschedule: boolean;
  settings: NotificationSettings;
  lastScheduledDate: string | null;
  migrationVersion: number;
  morningNotification: AthkarNotificationSettings;
  eveningNotification: AthkarNotificationSettings;
  fullAthanPlayback: boolean;
  athanAudioStream: AudioStream;
  fullIqamaPlayback: boolean;
  iqamaAudioStream: AudioStream;
  otherTimingNotifications: OtherTimingNotifications;
  duhaTime: DuhaTimePreference;
};

export type NotificationType = (typeof NOTIFICATION_TYPE)[keyof typeof NOTIFICATION_TYPE];

/** The types whose config the store holds. */
export type ConfiguredNotificationType = keyof NotificationDefaults;

export type PrayerNotificationType = (typeof PRAYER_NOTIFICATION_TYPES)[number];

export type NotificationAction = {
  updateFullAthanPlayback: (enabled: boolean) => Promise<void>;
  updateAthanAudioStream: (stream: AudioStream) => Promise<void>;
  updateFullIqamaPlayback: (enabled: boolean) => Promise<void>;
  updateIqamaAudioStream: (stream: AudioStream) => Promise<void>;
  updateDefault: <T extends ConfiguredNotificationType>(
    type: T,
    field: keyof ConfigForType<T>,
    value: ConfigForType<T>[keyof ConfigForType<T>]
  ) => Promise<void>;
  // Sets one field and keeps the rest; a value equal to the default drops the field.
  updateOverride: <T extends PrayerNotificationType, K extends keyof ConfigForType<T>>(
    prayerId: string,
    type: T,
    field: K,
    value: ConfigForType<T>[K]
  ) => Promise<void>;
  // Replaces the stored config for the type; a field it omits falls back to the default.
  replaceOverride: <T extends PrayerNotificationType>(
    prayerId: string,
    type: T,
    config: Partial<ConfigForType<T>>
  ) => Promise<void>;
  resetOverride: (prayerId: string, type: PrayerNotificationType) => Promise<void>;
  // Makes this prayer's alerts the defaults and clears every prayer's own.
  // False when the alerts could not be booked, so the booking is still owed.
  // Inside an open batch, that batch books on its close, so this is true.
  applyToAllPrayers: (prayerId: string) => Promise<boolean>;
  // Runs `run` as one batch, so a run of related writes costs one reschedule rather
  // than one each. The batch closes even if `run` throws, and the throw propagates.
  withBatch: <T>(run: () => Promise<T>) => Promise<T>;
  // Reschedules now, or records that one is owed when a batch is open.
  requestReschedule: () => Promise<void>;
  /** `reason` is logged with the run. */
  scheduleAllNotifications: (reason?: BookingReason) => Promise<SchedulingResult>;
  rescheduleIfNeeded: (force: boolean) => Promise<void>;
  updateAthkarNotificationSetting: (option: AthkarNotificationSettings) => Promise<void>;
  updateOtherTimingNotification: (id: OtherTimingId, enabled: boolean) => Promise<void>;
  updateDuhaTime: (hour: number, minute: number) => Promise<void>;
  updateSettings: (newSettings: NotificationSettings) => Promise<void>;
  getUsedCustomSounds: () => Set<string>;
};

export type NotificationConfig = {
  enabled: boolean;
  sound: NotificationSoundKey<NotificationType>;
  vibration: boolean;
};

export type NotificationWithTiming = NotificationConfig & {
  timing: number; // minutes before/after
};

export type NotificationDefaults = {
  prayer: PrayerNotificationConfig;
  iqama: IqamaNotificationConfig;
  preAthan: PreAthanNotificationConfig;
  qada: QadaNotificationConfig;
};

export type NotificationOverride = {
  [T in PrayerNotificationType]?: Partial<ConfigForType<T>>;
};

export type NotificationSettings = {
  // False only until `finishAlertsSwitchRemoval` runs for a person who had the removed switch off.
  enabled: boolean;
  defaults: NotificationDefaults;
  overrides: Record<string, NotificationOverride>; // keyed by prayer ID
};

/** The defaults for a type with this prayer's override on top. */
export const getEffectiveConfig = <T extends PrayerNotificationType>(
  prayerId: string,
  type: T,
  defaults: NotificationDefaults,
  overrides: Record<string, NotificationOverride>
): ConfigForType<T> => ({
  ...defaults[type],
  ...overrides[prayerId]?.[type],
});

export type ConfigForType<T extends ConfiguredNotificationType> = NotificationDefaults[T];
