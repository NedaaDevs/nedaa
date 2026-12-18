import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { toZonedTime } from "date-fns-tz";

// Utils
import {
  scheduleNotification,
  scheduleRecurringNotification,
  type BookingAnswer,
} from "@/utils/notifications";
import { channelSoundOption } from "@/utils/channelSound";
import { AppLogger } from "@/utils/appLogger";
import { createRefusalTally, logReminderRun } from "@/utils/bookingLog";
import { createChannelWithCustomSound } from "@/utils/customSoundManager";
import { currentTime, timeZonedNow } from "@/utils/date";
import { nextHijriOccurrence } from "@/utils/importantDays";
import locationStore from "@/stores/location";
import { useAppStore } from "@/stores/app";

// Types
import { QadaDB, type QadaSettings } from "@/services/qada-db";
import type { CustomSound } from "@/types/customSound";
import type { NotificationSettings } from "@/types/notification";

// Enums
import { PlatformType } from "@/enums/app";

// Constants
import { QADA_REMINDER_TYPE, type QadaReminderType } from "@/constants/Qada";
import { QADA_CHANNEL_PREFIX, SYSTEM_SOUND } from "@/constants/Notification";
import {
  BOOKED_ALERT,
  BOOKING_KIND,
  BOOKING_LOG_EVENT,
  BOOKING_REASON,
  CHANNEL_STEP,
  type BookingReason,
} from "@/constants/logEvents/booking";

/** The reminder types that fire on a date. */
type DatedReminderType = Exclude<QadaReminderType, typeof QADA_REMINDER_TYPE.NONE>;

// Every dated reminder fires at this hour, on the place's clock.
const REMINDER_HOUR = 10;
// The picker's dates sit at midday, so a phone a few hours from the place
// keeps the same calendar day.
const CUSTOM_DATE_HOUR = 12;

/** The stored form of a date the picker returned: its day, at midday. */
export const customDateFromPicker = (picked: Date): string => {
  const stored = new Date(picked);
  stored.setHours(CUSTOM_DATE_HOUR, 0, 0, 0);
  return stored.toISOString();
};

/** When a custom date's reminder fires, as a place-clock date like `timeZonedNow`. */
const customReminderStart = (customDate: string, timezone: string): Date => {
  const start = toZonedTime(new Date(customDate), timezone);
  start.setHours(REMINDER_HOUR, 0, 0, 0);
  return start;
};

/** Whether a custom date's reminder time had come at `at`, so it can no longer fire once. */
export const customReminderPassed = (customDate: string, timezone: string, at: Date): boolean =>
  customReminderStart(customDate, timezone) <= toZonedTime(at, timezone);

/** The first date a custom reminder may take: tomorrow on the place's calendar. */
export const earliestCustomDate = (timezone: string): Date => {
  const today = timeZonedNow(timezone);
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, CUSTOM_DATE_HOUR);
};

const QADA_CHANNEL_NAME = "Qada Reminders";
const QADA_DEFAULT_CHANNEL_ID = `${QADA_CHANNEL_PREFIX}_default`;

// Each sound and vibration gets its own id, so only the one in use is kept.
const deleteOtherQadaChannels = async (keepId: string): Promise<void> => {
  try {
    const existing = await Notifications.getNotificationChannelsAsync();
    for (const { id } of existing) {
      if (id !== keepId && id.startsWith(`${QADA_CHANNEL_PREFIX}_`)) {
        await Notifications.deleteNotificationChannelAsync(id);
      }
    }
  } catch (error) {
    AppLogger.event(
      BOOKING_LOG_EVENT.ALERTS_CHANNEL_FAILED,
      { kind: BOOKING_KIND.QADA, step: CHANNEL_STEP.DELETE },
      error
    );
  }
};

const createDefaultSoundChannel = async (vibrationEnabled: boolean): Promise<string> => {
  await Notifications.setNotificationChannelAsync(QADA_DEFAULT_CHANNEL_ID, {
    name: QADA_CHANNEL_NAME,
    importance: Notifications.AndroidImportance.HIGH,
    ...channelSoundOption(SYSTEM_SOUND),
    vibrationPattern: vibrationEnabled ? [0, 500, 200, 500] : undefined,
    enableVibrate: vibrationEnabled,
  });
  return QADA_DEFAULT_CHANNEL_ID;
};

const createQadaChannel = async (
  soundKey: string,
  customSounds: CustomSound[],
  vibrationEnabled: boolean
): Promise<string> => {
  if (soundKey === SYSTEM_SOUND) {
    return createDefaultSoundChannel(vibrationEnabled);
  }

  const channelId = `${QADA_CHANNEL_PREFIX}_${soundKey}_${vibrationEnabled ? "vib" : "silent"}`;

  try {
    // Handles both custom and bundled sounds.
    await createChannelWithCustomSound(
      channelId,
      QADA_CHANNEL_NAME,
      soundKey,
      customSounds,
      Notifications.AndroidImportance.HIGH,
      vibrationEnabled
    );

    return channelId;
  } catch (error) {
    AppLogger.event(
      BOOKING_LOG_EVENT.ALERTS_CHANNEL_FAILED,
      { kind: BOOKING_KIND.QADA, step: CHANNEL_STEP.CREATE },
      error
    );
    return createDefaultSoundChannel(vibrationEnabled);
  }
};

/** Where and when a reminder is worked out. */
type ReminderMoment = { timezone: string; hijriDaysOffset: number; at: Date };

/** 1 Ramadan, this year's until the day itself has passed. */
const nextRamadanStart = ({ timezone, hijriDaysOffset, at }: ReminderMoment): Date =>
  nextHijriOccurrence({ hijriMonth: 9, hijriDay: 1, timezone, hijriDaysOffset, now: at })
    .expectedGregorian;

/**
 * Calculate days until Ramadan from a given date
 */
export const calculateDaysUntilRamadan = (fromDate: Date, ramadanDate: Date): number => {
  const diffTime = ramadanDate.getTime() - fromDate.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
};

/**
 * Build notification content respecting privacy mode
 */
export const buildNotificationContent = (
  remainingCount: number,
  privacyMode: boolean,
  t: (key: string, options?: any) => string,
  type: DatedReminderType,
  daysUntilRamadan?: number
): { title: string; body: string } => {
  if (privacyMode) {
    // Use generic app name for privacy
    if (type === QADA_REMINDER_TYPE.RAMADAN) {
      return {
        title: t("brand.name"),
        body: t("notification.qada.bodyPrivacyRamadan"),
      };
    }
    return {
      title: t("brand.name"),
      body: t("notification.qada.bodyPrivacy"),
    };
  }

  if (type === QADA_REMINDER_TYPE.RAMADAN && daysUntilRamadan) {
    return {
      title: t("notification.qada.titleRamadan"),
      body: `${t("notification.qada.ramadanIn", { count: daysUntilRamadan })} ${t(
        "notification.qada.fastsOwed",
        { count: remainingCount }
      )}`,
    };
  }

  return {
    title: t("notification.qada.title"),
    body: t("notification.qada.fastsOwed", { count: remainingCount }),
  };
};

/** The reminder settings, as stored or as the settings screen shows them. */
type QadaReminderChoice = {
  /** Qada notifications are on; off books nothing, whatever the type. */
  enabled: boolean;
  type: QadaReminderType;
  leadDays: number | null;
  customDate: string | null;
  hideCount: boolean;
};

type ReminderTiming = {
  type: DatedReminderType;
  /** On the place's clock, like `timeZonedNow`. */
  startsAt: Date;
  /** The start has come, so the reminder repeats each day. */
  daily: boolean;
  daysUntilRamadan?: number;
};

const ramadanTiming = (leadDays: number, moment: ReminderMoment): ReminderTiming | null => {
  const type = QADA_REMINDER_TYPE.RAMADAN;
  const now = toZonedTime(moment.at, moment.timezone);
  const ramadan = toZonedTime(nextRamadanStart(moment), moment.timezone);
  const startsAt = new Date(ramadan);
  startsAt.setDate(startsAt.getDate() - leadDays);
  startsAt.setHours(REMINDER_HOUR, 0, 0, 0);

  if (startsAt > now) return { type, startsAt, daily: false, daysUntilRamadan: leadDays };
  // On 1 Ramadan there is nothing left to count down to.
  if (ramadan <= now) return null;
  const daysUntilRamadan = calculateDaysUntilRamadan(now, ramadan);
  return { type, startsAt, daily: true, daysUntilRamadan };
};

const reminderTiming = (
  { type, leadDays, customDate }: QadaReminderChoice,
  moment: ReminderMoment
): ReminderTiming | null => {
  if (type === QADA_REMINDER_TYPE.RAMADAN && leadDays) return ramadanTiming(leadDays, moment);
  if (type === QADA_REMINDER_TYPE.CUSTOM && customDate) {
    const startsAt = customReminderStart(customDate, moment.timezone);
    const daily = customReminderPassed(customDate, moment.timezone, moment.at);
    return { type, startsAt, daily };
  }
  return null;
};

/**
 * The reminder these settings book at this moment, or null when they book none.
 * The scheduler and the settings preview both read it. A daily Ramadan reminder
 * keeps the day count of the run that booked it, so a later preview can show fewer.
 */
export const nextQadaReminder = (
  choice: QadaReminderChoice,
  remainingCount: number,
  moment: ReminderMoment,
  t: (key: string, options?: any) => string
): (ReminderTiming & { content: { title: string; body: string } }) | null => {
  if (!choice.enabled || remainingCount <= 0) return null;
  const timing = reminderTiming(choice, moment);
  if (!timing) return null;
  const { type, daysUntilRamadan } = timing;
  return {
    ...timing,
    content: buildNotificationContent(remainingCount, choice.hideCount, t, type, daysUntilRamadan),
  };
};

/**
 * Sets up the Android qada channel for a sound and deletes the ones it replaces.
 */
export const setupQadaNotificationChannel = async (
  soundKey: string,
  customSounds: CustomSound[],
  vibrationEnabled: boolean
): Promise<string | undefined> => {
  if (Platform.OS !== PlatformType.ANDROID) return undefined;

  const channelId = await createQadaChannel(soundKey, customSounds, vibrationEnabled);
  await deleteOtherQadaChannels(channelId);
  return channelId;
};

/**
 * Cancel all qada notifications
 */
export const cancelAllQadaNotifications = async (): Promise<void> => {
  try {
    // Cancel all scheduled notifications with qada category
    const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();

    const qadaNotifications = scheduledNotifications.filter(
      (notification) => notification.content.data?.type === "QADA_REMINDER"
    );

    for (const notification of qadaNotifications) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  } catch (error) {
    AppLogger.event(
      BOOKING_LOG_EVENT.ALERTS_CANCEL_FAILED,
      { kind: BOOKING_KIND.QADA, alert: BOOKED_ALERT.QADA },
      error
    );
  }
};

/**
 * Get qada notification sound settings
 */
export const getQadaSoundSettings = (
  notificationSettings: NotificationSettings
): {
  enabled: boolean;
  sound: string;
  vibration: boolean;
} => {
  const qadaConfig = notificationSettings.defaults.qada;
  return {
    enabled: qadaConfig.enabled,
    sound: qadaConfig.sound,
    vibration: qadaConfig.vibration,
  };
};

// Each run cancels the reminder and books a new id; two at once would book it twice.
let lastRun: Promise<void> = Promise.resolve();

/**
 * Main scheduler for qada notifications
 * Handles all 3 reminder types (none, ramadan, custom)
 * Smart Ramadan tracking: if scheduled date passed but Ramadan is coming, still sends notification
 * Runs one at a time, in call order, whoever calls it. Each run reads the stored
 * Qada settings and count when its turn comes; the sound settings and custom
 * sounds are the caller's, so the last caller's win.
 * A run logs its own failure and resolves: no caller can act on it, and a full
 * reschedule must not fail because the Qada reminder did.
 */
export const scheduleQadaNotifications = (
  t: (key: string, options?: any) => string,
  notificationSettings: NotificationSettings,
  customSounds: CustomSound[] = [],
  reason: BookingReason = BOOKING_REASON.OTHER
): Promise<void> => {
  const run = lastRun.then(() =>
    runStoredQadaSchedule(t, notificationSettings, customSounds, reason)
  );
  // Keeps the chain going should a run ever reject.
  lastRun = run.catch(() => undefined);
  return run;
};

const runStoredQadaSchedule = async (
  t: (key: string, options?: any) => string,
  notificationSettings: NotificationSettings,
  customSounds: CustomSound[],
  reason: BookingReason
): Promise<void> => {
  try {
    const settings = await QadaDB.getSettings();
    if (!settings) {
      // No settings stored: nothing is wanted.
      logReminderRun(BOOKING_KIND.QADA, reason, {
        wanted: 0,
        booked: 0,
        refusals: createRefusalTally(BOOKING_KIND.QADA),
      });
      return;
    }
    const remainingCount = await QadaDB.getRemainingCount();
    await runQadaSchedule(settings, remainingCount, t, notificationSettings, customSounds, reason);
  } catch (error) {
    AppLogger.event(
      BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
      { kind: BOOKING_KIND.QADA, reason },
      error
    );
  }
};

const runQadaSchedule = async (
  settings: QadaSettings,
  remainingCount: number,
  t: (key: string, options?: any) => string,
  notificationSettings: NotificationSettings,
  customSounds: CustomSound[],
  reason: BookingReason
): Promise<void> => {
  const refusals = createRefusalTally(BOOKING_KIND.QADA);
  try {
    // Each run replaces the reminder, or leaves none.
    await cancelAllQadaNotifications();

    const qadaSoundSettings = getQadaSoundSettings(notificationSettings);

    const timezone = locationStore.getState().locationDetails.timezone;
    const { hijriDaysOffset } = useAppStore.getState();
    const reminder = nextQadaReminder(
      {
        enabled: qadaSoundSettings.enabled,
        type: settings.reminder_type,
        leadDays: settings.reminder_days,
        customDate: settings.custom_date,
        hideCount: settings.privacy_mode === 1,
      },
      remainingCount,
      { timezone, hijriDaysOffset, at: currentTime() },
      t
    );
    if (!reminder) {
      logReminderRun(BOOKING_KIND.QADA, reason, { wanted: 0, booked: 0, refusals });
      return;
    }
    const { type: notificationType, startsAt, daily, content } = reminder;

    const soundKey = qadaSoundSettings.sound;
    const channelId = await setupQadaNotificationChannel(
      soundKey,
      customSounds,
      qadaSoundSettings.vibration
    );

    // For iOS, custom sounds aren't supported, always use system default
    const finalSoundKey = Platform.OS === PlatformType.IOS ? SYSTEM_SOUND : soundKey;

    // Schedule notification (either one-time or recurring daily)
    let result: BookingAnswer;

    if (daily) {
      // Schedule daily recurring notification at 10 AM
      result = await scheduleRecurringNotification(
        10, // hour
        0, // minute
        {
          title: content.title,
          body: content.body,
          sound: finalSoundKey,
          data: {
            type: "QADA_REMINDER",
            screen: "/(tabs)/qada",
            notificationType: notificationType,
          },
        },
        {
          vibrate: qadaSoundSettings.vibration,
          channelId,
          timezone,
        }
      );
    } else {
      // Schedule one-time notification for the start date
      result = await scheduleNotification(
        startsAt,
        {
          title: content.title,
          body: content.body,
          sound: finalSoundKey,
          data: {
            type: "QADA_REMINDER",
            screen: "/(tabs)/qada",
            notificationType: notificationType,
          },
        },
        {
          vibrate: qadaSoundSettings.vibration,
          channelId,
        }
      );
    }
    if (!result.success) refusals.add(BOOKED_ALERT.QADA, result.refusal, result.error);
    logReminderRun(BOOKING_KIND.QADA, reason, {
      wanted: 1,
      booked: result.success ? 1 : 0,
      refusals,
    });
  } catch (error) {
    AppLogger.event(
      BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
      { kind: BOOKING_KIND.QADA, reason },
      error
    );
    refusals.flush();
  }
};
