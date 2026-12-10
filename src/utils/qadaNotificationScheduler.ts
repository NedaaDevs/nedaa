import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { format } from "date-fns";
import { toZonedTime } from "date-fns-tz";

// Utils
import { scheduleNotification, scheduleRecurringNotification } from "@/utils/notifications";
import { channelSoundOption } from "@/utils/channelSound";
import { AppLogger } from "@/utils/appLogger";
import { createChannelWithCustomSound } from "@/utils/customSoundManager";
import { timeZonedNow } from "@/utils/date";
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

const log = AppLogger.create("qada");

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
    console.error("[Qada Notification] Failed to delete old channels:", error);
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

    console.log(
      `[Qada Notification] Created channel: ${channelId} with sound: ${soundKey}, vibration: ${vibrationEnabled}`
    );
    return channelId;
  } catch (error) {
    console.error(`[Qada Notification] Failed to create channel ${channelId}:`, error);
    return createDefaultSoundChannel(vibrationEnabled);
  }
};

/**
 * Calculate next Ramadan date using Hijri calendar with timezone awareness
 */
export const calculateNextRamadan = (): Date => {
  const timezone = locationStore.getState().locationDetails.timezone;
  const hijriDaysOffset = useAppStore.getState().hijriDaysOffset;
  // Shared occasions util; respects the user's Hijri offset like the converter.
  const { expectedGregorian, hijriYear } = nextHijriOccurrence({
    hijriMonth: 9,
    hijriDay: 1,
    timezone,
    hijriDaysOffset,
  });

  console.log(
    `[Qada Notification] Next Ramadan: ${format(expectedGregorian, "PPP")} (1 Ramadan ${hijriYear} AH)`
  );

  return expectedGregorian;
};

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
    body: t("notification.qada.bodyWithCount", { count: remainingCount }),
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

    console.log(`[Qada Notification] Cancelled ${qadaNotifications.length} notifications`);
  } catch (error) {
    console.error("[Qada Notification] Error cancelling notifications:", error);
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
  customSounds: CustomSound[] = []
): Promise<void> => {
  const run = lastRun.then(() => runStoredQadaSchedule(t, notificationSettings, customSounds));
  // Keeps the chain going should a run ever reject.
  lastRun = run.catch(() => undefined);
  return run;
};

const runStoredQadaSchedule = async (
  t: (key: string, options?: any) => string,
  notificationSettings: NotificationSettings,
  customSounds: CustomSound[]
): Promise<void> => {
  try {
    const settings = await QadaDB.getSettings();
    if (!settings) {
      console.warn("[Qada Notification] No Qada settings stored; nothing to schedule");
      return;
    }
    const remainingCount = await QadaDB.getRemainingCount();
    await runQadaSchedule(settings, remainingCount, t, notificationSettings, customSounds);
  } catch (error) {
    log.e("Notification", "reading Qada data failed", error instanceof Error ? error : undefined);
  }
};

const runQadaSchedule = async (
  settings: QadaSettings,
  remainingCount: number,
  t: (key: string, options?: any) => string,
  notificationSettings: NotificationSettings,
  customSounds: CustomSound[] = []
): Promise<void> => {
  try {
    // Check if qada notifications are enabled in notification settings
    const qadaSoundSettings = getQadaSoundSettings(notificationSettings);

    if (
      !qadaSoundSettings.enabled ||
      settings.reminder_type === QADA_REMINDER_TYPE.NONE ||
      remainingCount <= 0
    ) {
      await cancelAllQadaNotifications();
      return;
    }

    // Cancel existing notifications first (replacement pattern)
    await cancelAllQadaNotifications();

    // Get current timezone-aware date
    const timezone = locationStore.getState().locationDetails.timezone;
    const now = timeZonedNow(timezone);

    let notificationDate: Date | null = null;
    let notificationType: DatedReminderType = QADA_REMINDER_TYPE.CUSTOM;
    let daysUntilRamadan: number | undefined;

    // Determine the start date for daily reminders
    let startDate: Date | null = null;
    let useRecurring = false;

    if (settings.reminder_type === QADA_REMINDER_TYPE.RAMADAN && settings.reminder_days) {
      const nextRamadan = calculateNextRamadan();

      // Convert to timezone-aware date and calculate start date
      // Start reminding X days before Ramadan
      startDate = toZonedTime(nextRamadan, timezone);
      startDate.setDate(startDate.getDate() - settings.reminder_days);
      startDate.setHours(REMINDER_HOUR, 0, 0, 0);

      // Convert nextRamadan to timezone-aware for comparison
      const nextRamadanZoned = toZonedTime(nextRamadan, timezone);

      // Check if we should use recurring notifications
      if (startDate <= now && nextRamadanZoned > now) {
        // Start date has passed, use daily recurring reminders
        useRecurring = true;
        notificationType = QADA_REMINDER_TYPE.RAMADAN;

        // Calculate actual days until Ramadan for notification content
        daysUntilRamadan = calculateDaysUntilRamadan(now, nextRamadanZoned);
        console.log(
          `[Qada Notification] Start date passed, scheduling daily reminders (Ramadan in ${daysUntilRamadan} days)`
        );
      } else if (startDate > now) {
        // Start date is in the future, schedule one-time for that date
        notificationDate = startDate;
        daysUntilRamadan = settings.reminder_days;
        notificationType = QADA_REMINDER_TYPE.RAMADAN;
        console.log(
          `[Qada Notification] Scheduling one-time reminder for start date: ${format(startDate, "PPP")}`
        );
      } else {
        // Ramadan has passed, will schedule for next year
        console.log("[Qada Notification] Ramadan has passed for this year");
        return;
      }
    } else if (settings.reminder_type === QADA_REMINDER_TYPE.CUSTOM && settings.custom_date) {
      startDate = customReminderStart(settings.custom_date, timezone);
      notificationType = QADA_REMINDER_TYPE.CUSTOM;

      // Check if we should use recurring notifications
      if (startDate <= now) {
        // Start date has passed, use daily recurring reminders
        useRecurring = true;
        console.log(`[Qada Notification] Custom start date passed, scheduling daily reminders`);
      } else {
        // Start date is in the future, schedule one-time for that date
        notificationDate = startDate;
        console.log(
          `[Qada Notification] Scheduling one-time reminder for custom start date: ${format(startDate, "PPP")}`
        );
      }
    }

    // Validate: must have either a notification date (one-time) or useRecurring flag
    if (!notificationDate && !useRecurring) {
      console.log("[Qada Notification] Invalid notification configuration");
      return;
    }

    const soundKey = qadaSoundSettings.sound;
    const channelId = await setupQadaNotificationChannel(
      soundKey,
      customSounds,
      qadaSoundSettings.vibration
    );

    // Build notification content
    const content = buildNotificationContent(
      remainingCount,
      settings.privacy_mode === 1,
      t,
      notificationType,
      daysUntilRamadan
    );

    // For iOS, custom sounds aren't supported, always use system default
    const finalSoundKey = Platform.OS === PlatformType.IOS ? SYSTEM_SOUND : soundKey;

    // Schedule notification (either one-time or recurring daily)
    let result: { success: boolean; id?: string; message?: string };

    if (useRecurring) {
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

      if (result.success) {
        console.log(
          `[Qada Notification] Scheduled daily recurring ${notificationType} reminders at 10:00 AM`
        );
      } else {
        console.error(`[Qada Notification] Failed to schedule recurring: ${result.message}`);
      }
    } else if (notificationDate) {
      // Schedule one-time notification for the start date
      result = await scheduleNotification(
        notificationDate,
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

      if (result.success) {
        console.log(
          `[Qada Notification] Scheduled one-time ${notificationType} reminder for ${format(notificationDate, "PPP")}`
        );
      } else {
        console.error(`[Qada Notification] Failed to schedule: ${result.message}`);
      }
    }
  } catch (error) {
    console.error("[Qada Notification] Error scheduling notifications:", error);
  }
};
