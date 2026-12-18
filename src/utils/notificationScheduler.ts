import { Platform } from "react-native";
import {
  isSameDay,
  isAfter,
  addMinutes,
  subMinutes,
  parseISO,
  differenceInSeconds,
} from "date-fns";

import i18next from "@/localization/i18n";

// Utils
import {
  scheduleNotification,
  cancelAllScheduledNotifications,
  checkPermissions,
  scheduleRecurringNotification,
} from "@/utils/notifications";
import { AppLogger } from "@/utils/appLogger";
import { createRefusalTally, logReminderRun } from "@/utils/bookingLog";
import { scheduleQadaNotifications } from "@/utils/qadaNotificationScheduler";

// Types
import type { NotificationContentInput } from "expo-notifications";
import {
  AthkarNotificationSettings,
  NotificationSettings,
  NotificationType,
  getEffectiveConfig,
  type SchedulingResult,
  type OtherTimingNotifications,
  type OtherTimingId,
} from "@/types/notification";
import { PrayerName, DayPrayerTimes } from "@/types/prayerTimes";
import { otherTimingTime } from "@/utils/otherTimingCalculations";

// Constants
import {
  ATHKAR_REMINDER_DATA_TYPE,
  NOTIFICATION_CHANNEL_ID,
  NOTIFICATION_TYPE,
  OPEN_APP_REMINDER_ID,
  SYSTEM_SOUND,
} from "@/constants/Notification";
import { isAthanSound, isIqamaFullSound } from "@/constants/sounds";

// Enums
import { PermissionStatus } from "expo-notifications";
import { OTHER_TIMING_IDS, PRAYER_ID, PRAYER_IDS } from "@/constants/Prayer";
import { SchedulingSkipReason } from "@/enums/notifications";
import { PlatformType } from "@/enums/app";

// Stores
import { useCustomSoundsStore } from "@/stores/customSounds";

// Native modules
import { scheduleAthan, cancelAllAthans, ATHAN_REFUSAL, type AthanRefusal } from "expo-alarm";

// Logging
import {
  BOOKED_ALERT,
  BOOKING_KIND,
  BOOKING_LOG_EVENT,
  BOOKING_REASON,
  BOOKING_REFUSAL,
  type BookedAlert,
  type BookingReason,
  type BookingRefusal,
} from "@/constants/logEvents/booking";

// Utils
import { createNotificationChannels, getNotificationChannelId } from "@/utils/notificationChannels";
import { getNotificationSound } from "@/utils/sound";
import { isCustomSoundKey } from "@/utils/customSoundHelpers";
import { formatNumberToLocale } from "@/utils/number";
import { ATHKAR_TYPE } from "@/constants/Athkar";

// Quran reminders
import { useQuranRemindersStore } from "@/stores/quranReminders";
import { weekdayToExpo } from "@/enums/quranReminders";
import { enabledQuranReminderCount } from "@/utils/reminders/reminderBudget";
import type { QuranReminder } from "@/types/quranReminders";

// Fired-prayer guard
import { FIRED_LEDGER } from "@/constants/FiredPrayerGuard";
import { forgetUnfired, readLedger, recordBooked } from "@/services/firedPrayerLedger";
import { hasFired, notificationKey, type LedgerEntry } from "@/utils/firedPrayerGuard";

const log = AppLogger.create("notifications");

type SchedulingOptions = {
  daysToSchedule?: number;
  force?: boolean;
  timezone: string;
  reason: BookingReason;
};

type NotificationScheduleItem = {
  id: string;
  time: Date;
  title: string;
  body: string;
  type: NotificationType;
  prayerId: PrayerName;
  sound: string | false;
  soundKey?: string;
  vibration: boolean;
  categoryId: string;
  channelId?: string;
  // iOS: asks to come through a Focus; set only on the per-prayer athan.
  timeSensitive?: boolean;
};

const MAX_IOS_NOTIFICATIONS = 63;
const MIN_INTERVAL_SECONDS = 60; // Minimum 1 minute
const MS_PER_HOUR = 3_600_000;

const ATHAN_REFUSAL_CODE: Record<AthanRefusal, BookingRefusal> = {
  [ATHAN_REFUSAL.NO_MODULE]: BOOKING_REFUSAL.NO_MODULE,
  [ATHAN_REFUSAL.NO_EXACT_ALARM]: BOOKING_REFUSAL.NO_EXACT_ALARM,
  [ATHAN_REFUSAL.NATIVE_ERROR]: BOOKING_REFUSAL.NATIVE_ERROR,
};

const ALERT_OF_TYPE: Partial<Record<NotificationType, BookedAlert>> = {
  [NOTIFICATION_TYPE.PRAYER]: BOOKED_ALERT.ATHAN,
  [NOTIFICATION_TYPE.IQAMA]: BOOKED_ALERT.IQAMA,
  [NOTIFICATION_TYPE.PRE_ATHAN]: BOOKED_ALERT.PRE_ATHAN,
  [NOTIFICATION_TYPE.OTHER_TIMING]: BOOKED_ALERT.OTHER_TIMING,
};

/** Whole hours from `now` to the last booking. */
const hoursAhead = (last: Date | null, now: Date): number =>
  last ? Math.floor((last.getTime() - now.getTime()) / MS_PER_HOUR) : 0;

const scheduleAthkarNotifications = async (
  athkarSettings: {
    morningNotification: AthkarNotificationSettings;
    eveningNotification: AthkarNotificationSettings;
  },
  timezone: string,
  t: typeof i18next.t,
  reason: BookingReason
): Promise<{ success: boolean; scheduledCount: number }> => {
  let scheduledCount = 0;
  let wanted = 0;
  const refusals = createRefusalTally(BOOKING_KIND.ATHKAR);

  try {
    // Schedule Morning Athkar if enabled
    if (athkarSettings.morningNotification.enabled) {
      wanted++;
      const morningResult = await scheduleRecurringNotification(
        athkarSettings.morningNotification.hour,
        athkarSettings.morningNotification.minute || 0,
        {
          title: t("notification.athkar.morning.title"),
          body: t("notification.athkar.morning.body"),
          sound: SYSTEM_SOUND,
          data: {
            type: ATHKAR_REMINDER_DATA_TYPE,
            athkarType: ATHKAR_TYPE.MORNING,
            screen: "/(tabs)/athkar",
          },
        },
        {
          vibrate: true,
          categoryId: "athkar_morning",
          channelId: NOTIFICATION_CHANNEL_ID.ATHKAR_MORNING,
          timezone,
        }
      );

      if (morningResult.success) {
        scheduledCount++;
      } else {
        refusals.add(BOOKED_ALERT.ATHKAR, morningResult.refusal, morningResult.error);
      }
    }

    // Schedule Evening Athkar if enabled
    if (athkarSettings.eveningNotification.enabled) {
      wanted++;
      const eveningResult = await scheduleRecurringNotification(
        athkarSettings.eveningNotification.hour,
        athkarSettings.eveningNotification.minute || 0,
        {
          title: t("notification.athkar.evening.title"),
          body: t("notification.athkar.evening.body"),
          sound: SYSTEM_SOUND,
          data: {
            type: ATHKAR_REMINDER_DATA_TYPE,
            athkarType: ATHKAR_TYPE.EVENING,
            screen: "/(tabs)/athkar",
          },
        },
        {
          vibrate: true,
          categoryId: "athkar_evening",
          channelId: NOTIFICATION_CHANNEL_ID.ATHKAR_EVENING,
          timezone,
        }
      );

      if (eveningResult.success) {
        scheduledCount++;
      } else {
        refusals.add(BOOKED_ALERT.ATHKAR, eveningResult.refusal, eveningResult.error);
      }
    }

    logReminderRun(BOOKING_KIND.ATHKAR, reason, { wanted, booked: scheduledCount, refusals });
    return { success: true, scheduledCount };
  } catch (error) {
    AppLogger.event(
      BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
      { kind: BOOKING_KIND.ATHKAR, reason },
      error
    );
    refusals.flush();
    return { success: false, scheduledCount: 0 };
  }
};

const generateOtherTimingNotification = (
  timingId: OtherTimingId,
  time: Date,
  now: Date,
  t: (key: string, options?: Record<string, string>) => string
): NotificationScheduleItem | null => {
  if (!isAfter(time, now)) return null;

  const timestamp = time.getTime();

  return {
    id: `otherTiming_${timingId}_${timestamp}`,
    time,
    title: t(`notification.otherTiming.${timingId}.title`),
    body: t(`notification.otherTiming.${timingId}.body`),
    type: NOTIFICATION_TYPE.OTHER_TIMING,
    prayerId: timingId as unknown as PrayerName,
    sound: false,
    soundKey: undefined,
    vibration: true,
    categoryId: "otherTiming",
  };
};

// Schedules each enabled Quran reminder as a native repeating notification:
// weekly (e.g. Friday Al-Kahf) or daily. The tap data deep-links the reader to
// the target surah via the response listener.
const scheduleQuranReminderNotifications = async (
  reminders: QuranReminder[],
  t: typeof i18next.t,
  reason: BookingReason
): Promise<{ success: boolean; scheduledCount: number }> => {
  let scheduledCount = 0;
  let wanted = 0;
  const refusals = createRefusalTally(BOOKING_KIND.QURAN);
  try {
    for (const reminder of reminders) {
      if (!reminder.enabled) continue;
      wanted++;
      const surah = reminder.target.kind === "surah" ? reminder.target.surah : undefined;
      const weekday =
        reminder.schedule.freq === "weekly" ? weekdayToExpo(reminder.schedule.weekday) : undefined;

      const result = await scheduleRecurringNotification(
        reminder.schedule.hour,
        reminder.schedule.minute,
        {
          title: t("notification.alKahf.title"),
          body: t("notification.alKahf.body"),
          sound: SYSTEM_SOUND,
          data: {
            type: NOTIFICATION_TYPE.QURAN_REMINDER,
            reminderId: reminder.id,
            surah,
            screen: "/(tabs)/quran",
          },
        },
        {
          vibrate: true,
          categoryId: "quran_reminder",
          channelId: NOTIFICATION_CHANNEL_ID.QURAN_REMINDER,
          weekday,
        }
      );
      if (result.success) scheduledCount++;
      else refusals.add(BOOKED_ALERT.QURAN, result.refusal, result.error);
    }
    logReminderRun(BOOKING_KIND.QURAN, reason, { wanted, booked: scheduledCount, refusals });
    return { success: true, scheduledCount };
  } catch (error) {
    AppLogger.event(
      BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
      { kind: BOOKING_KIND.QURAN, reason },
      error
    );
    refusals.flush();
    return { success: false, scheduledCount: 0 };
  }
};

// Moves as each cancel starts and ends. A run records its bookings only when
// it has not moved since the run's own cancel ended.
let cancelGeneration = 0;

/** Cancels every booked notification and, on Android, every native athan. */
export const cancelAllAlerts = async (): Promise<void> => {
  cancelGeneration++;
  // Read before the cancel: an alert due while it runs may be one it removed.
  const startedAt = Date.now();
  try {
    const athansCancelled = Platform.OS !== PlatformType.ANDROID || (await cancelAllAthans([]));
    await cancelAllScheduledNotifications();
    // A failed native cancel leaves athans armed without their notifications.
    if (!athansCancelled) {
      AppLogger.event(BOOKING_LOG_EVENT.ALERTS_CANCEL_FAILED, {
        kind: BOOKING_KIND.PRAYER_TIMES,
        alert: BOOKED_ALERT.ATHAN_PLAYER,
      });
    }
  } finally {
    // Forgotten whatever the cancel did: a stale athan plays at its old time,
    // and the moved one must still play at its own.
    forgetUnfired(FIRED_LEDGER.NOTIFICATIONS, startedAt);
    cancelGeneration++;
  }
};

/**
 * Schedule all notifications based on settings and prayer times
 */
export const scheduleAllNotifications = async (
  settings: NotificationSettings,
  athkarSettings: {
    morningNotification: AthkarNotificationSettings;
    eveningNotification: AthkarNotificationSettings;
  },
  data: DayPrayerTimes[] | null,
  timezone: string,
  // Books the Qada reminder from the settings and count stored when it runs.
  withQada = false,
  androidOptions: { fullAthanPlayback?: boolean; fullIqamaPlayback?: boolean } = {},
  options: Partial<SchedulingOptions> = {},
  otherTimingNotifications: OtherTimingNotifications | null = null,
  duhaTime: { hour: number; minute: number } | null = null
): Promise<SchedulingResult> => {
  const reason = options.reason ?? BOOKING_REASON.OTHER;
  if ((await checkPermissions()).status !== PermissionStatus.GRANTED) {
    AppLogger.event(BOOKING_LOG_EVENT.ALERTS_SKIPPED, {
      reason,
      skip: SchedulingSkipReason.PERMISSION_NOT_GRANTED,
    });
    return {
      success: false,
      scheduledCount: 0,
      skipReason: SchedulingSkipReason.PERMISSION_NOT_GRANTED,
    };
  }

  if (!data || data.length === 0) {
    AppLogger.event(BOOKING_LOG_EVENT.ALERTS_SKIPPED, {
      reason,
      skip: SchedulingSkipReason.NO_PRAYER_TIMES,
    });
    return {
      success: false,
      scheduledCount: 0,
      skipReason: SchedulingSkipReason.NO_PRAYER_TIMES,
    };
  }

  const { t } = i18next;

  const booked: LedgerEntry[] = [];
  let generation: number | null = null;
  const refusals = createRefusalTally(BOOKING_KIND.PRAYER_TIMES);
  try {
    // Get custom sounds (Android only, empty array for iOS)
    const storeState = useCustomSoundsStore.getState();
    const customSounds = Platform.OS === PlatformType.ANDROID ? storeState.customSounds : [];

    if (Platform.OS === PlatformType.ANDROID) {
      // Always recreate channels — Android caches deleted channel settings (zombie channels),
      // and expo-notifications serializes all custom sounds as "custom" making diff unreliable.
      const fullAthanPlayback = androidOptions.fullAthanPlayback ?? false;
      const fullIqamaPlayback = androidOptions.fullIqamaPlayback ?? false;
      const quranReminderEnabled =
        enabledQuranReminderCount(useQuranRemindersStore.getState().reminders) > 0;
      await createNotificationChannels(
        settings,
        customSounds,
        athkarSettings,
        fullAthanPlayback,
        fullIqamaPlayback,
        quranReminderEnabled
      );
    }

    const fullAthanEnabled =
      Platform.OS === PlatformType.ANDROID && (androidOptions.fullAthanPlayback ?? false);
    const fullIqamaEnabled =
      Platform.OS === PlatformType.ANDROID && (androidOptions.fullIqamaPlayback ?? false);

    await cancelAllAlerts();
    generation = cancelGeneration;

    // Every alert is an instant, so "passed" reads the real now.
    const now = new Date();
    const fired = readLedger(FIRED_LEDGER.NOTIFICATIONS, now.getTime());
    // The alerts of this run that the ledger records, each with its entry.
    const occurrences = new Map<NotificationScheduleItem, LedgerEntry>();
    let firedCount = 0;

    const daysPrayerTimes = data;

    // Collect all notifications to schedule
    const notificationsToSchedule: NotificationScheduleItem[] = [];

    // Queues an alert unless one of the same key fired for this occurrence.
    const queueUnfired = (item: NotificationScheduleItem, key: string): void => {
      if (hasFired(fired, key, item.time.getTime(), now.getTime())) {
        firedCount++;
        return;
      }
      occurrences.set(item, { key, at: item.time.getTime() });
      notificationsToSchedule.push(item);
    };

    //  for each day
    for (const dayPrayerTimes of daysPrayerTimes) {
      //  for each prayer
      for (const prayerId of PRAYER_IDS) {
        const prayerTimeString = dayPrayerTimes.timings[prayerId];
        if (!prayerTimeString) continue;

        const prayerDate = parseISO(prayerTimeString);

        // Each alert checks its own time: an iqama outlives its athan.
        const prayerNotifications = generatePrayerNotifications(
          prayerId,
          prayerDate,
          settings,
          now,
          t,
          false,
          fullAthanEnabled,
          fullIqamaEnabled
        );

        for (const item of prayerNotifications) {
          queueUnfired(item, notificationKey(item.type, item.prayerId));
        }
      }
    }

    // Generate other timing notifications
    if (otherTimingNotifications) {
      for (const dayPrayerTimes of daysPrayerTimes) {
        for (const timingId of OTHER_TIMING_IDS) {
          if (!otherTimingNotifications[timingId]) continue;

          const time = otherTimingTime(timingId, dayPrayerTimes, duhaTime);
          if (!time) continue;

          const notification = generateOtherTimingNotification(timingId, time, now, t);
          if (notification) {
            queueUnfired(notification, notificationKey(notification.type, timingId));
          }
        }
      }
    }
    await scheduleAthkarNotifications(athkarSettings, timezone, t, reason);

    const quranReminders = useQuranRemindersStore.getState().reminders;
    await scheduleQuranReminderNotifications(quranReminders, t, reason);

    if (withQada) await scheduleQadaNotifications(t, settings, customSounds, reason);

    // Sort notifications by time
    notificationsToSchedule.sort((a, b) => a.time.getTime() - b.time.getTime());

    // Calculate how many Athkar notifications are taking up slots
    const athkarNotificationCount =
      (athkarSettings.morningNotification.enabled ? 1 : 0) +
      (athkarSettings.eveningNotification.enabled ? 1 : 0);

    // Calculate qada notification count (1 if enabled, 0 if disabled)
    const qadaNotificationCount = settings.defaults.qada.enabled ? 1 : 0;

    // Each enabled Quran reminder holds one recurring slot
    const quranReminderNotificationCount = enabledQuranReminderCount(quranReminders);

    // Apply iOS limit(64 scheduled notifications max)
    let notificationsToProcess = notificationsToSchedule;
    if (Platform.OS === PlatformType.IOS) {
      const maxAllowed =
        MAX_IOS_NOTIFICATIONS -
        athkarNotificationCount -
        qadaNotificationCount -
        quranReminderNotificationCount;

      if (notificationsToSchedule.length > maxAllowed) {
        notificationsToProcess = notificationsToSchedule.slice(0, maxAllowed);
      }
    }
    // Read before the reopen reminder joins the list.
    const wanted = notificationsToSchedule.length;
    const cut = wanted - notificationsToProcess.length;
    // Add reminder notification only if we have notifications to schedule
    if (notificationsToProcess.length > 0) {
      const lastNotification = notificationsToProcess[notificationsToProcess.length - 1];
      const reminderTime = addMinutes(lastNotification.time, 10); // 10 minutes after last notification

      notificationsToProcess.push({
        id: OPEN_APP_REMINDER_ID,
        time: reminderTime,
        title: t("notification.reminder.title"),
        body: t("notification.reminder.body"),
        type: NOTIFICATION_TYPE.PRAYER,
        prayerId: PRAYER_ID.FAJR,
        categoryId: OPEN_APP_REMINDER_ID,
        channelId: NOTIFICATION_CHANNEL_ID.OPEN_APP_REMINDER,
        vibration: true,
        sound: SYSTEM_SOUND,
      });
    }

    let scheduledCount = 0;
    let failedCount = 0;
    let firstFailure: string | null = null;
    let reopen = false;
    let alertsRefused = 0;
    // Items are sorted ascendent by time, so the last success is the horizon end.
    let lastScheduledTime: Date | null = null;
    for (const notification of notificationsToProcess) {
      const notificationInput: NotificationContentInput = {
        title: notification.title,
        body: notification.body,
        data: {
          type: notification.type,
          prayerId: notification.prayerId,
          categoryId: notification.categoryId,
        },
        sound: notification.sound,
      };

      const result = await scheduleNotification(notification.time, notificationInput, {
        vibrate: notification.vibration,
        categoryId: notification.categoryId,
        channelId: notification.channelId,
        timeSensitive: notification.timeSensitive,
      });

      const isReopen = notification.id === OPEN_APP_REMINDER_ID;
      if (result.success) {
        scheduledCount++;
        lastScheduledTime = notification.time;
        if (isReopen) reopen = true;
        const occurrence = occurrences.get(notification);
        if (occurrence) booked.push(occurrence);

        // Per-item trace for shared diagnostic bundles. DEBUG level: written only
        // in dev builds or when debug mode is on; the flag persists, so it also
        // covers headless background runs.
        log.d(
          "Scheduler",
          `${notification.type}/${notification.prayerId} at ${notification.time.toISOString()}` +
            (notification.soundKey ? ` sound=${notification.soundKey}` : "")
        );

        // Schedule native athan service for prayer notifications with athan sounds (Android)
        // Only when fullAthanPlayback is enabled — otherwise the channel plays the sound
        if (
          fullAthanEnabled &&
          notification.type === NOTIFICATION_TYPE.PRAYER &&
          notification.soundKey &&
          isAthanSound(notification.soundKey)
        ) {
          const athanId = `athan_${notification.prayerId}_${notification.time.getTime()}`;
          // Resolve the actual sound file name for the native service.
          // notification.sound is "default" for athan sounds (intended for the notification content),
          // but the native AthanService needs the real resource name (e.g. "makkah_athan1.ogg")
          // or a content:// URI for custom sounds.
          const allCustomSounds = useCustomSoundsStore.getState().customSounds;
          const isCustom = isCustomSoundKey(notification.soundKey);
          const athanSoundName = isCustom
            ? (allCustomSounds.find((s) => s.id === notification.soundKey)?.contentUri ??
              notification.soundKey)
            : (getNotificationSound(NOTIFICATION_TYPE.PRAYER, notification.soundKey) ??
              notification.soundKey);

          const athan = await scheduleAthan({
            id: athanId,
            triggerDate: notification.time,
            prayerId: notification.prayerId,
            soundName: athanSoundName,
            title: notification.title,
            stopLabel: t("common.stop"),
          });
          if (!athan.booked) {
            refusals.add(BOOKED_ALERT.ATHAN_PLAYER, ATHAN_REFUSAL_CODE[athan.refusal], athan.error);
          }
        }

        // Schedule native athan service for iqama notifications with full iqama sounds (Android)
        if (
          fullIqamaEnabled &&
          notification.type === NOTIFICATION_TYPE.IQAMA &&
          notification.soundKey &&
          isIqamaFullSound(notification.soundKey)
        ) {
          const iqamaServiceId = `iqama_svc_${notification.prayerId}_${notification.time.getTime()}`;
          const iqamaSoundName =
            getNotificationSound(NOTIFICATION_TYPE.IQAMA, notification.soundKey) ??
            notification.soundKey;

          const iqama = await scheduleAthan({
            id: iqamaServiceId,
            triggerDate: notification.time,
            prayerId: notification.prayerId,
            soundName: iqamaSoundName,
            title: notification.title,
            stopLabel: t("common.stop"),
          });
          if (!iqama.booked) {
            refusals.add(BOOKED_ALERT.ATHAN_PLAYER, ATHAN_REFUSAL_CODE[iqama.refusal], iqama.error);
          }
        }
      } else {
        failedCount++;
        // The refusal code, not the library's text: the run's error is logged uncleaned.
        firstFailure ??= `${notification.type}/${notification.prayerId} at ${notification.time.toISOString()}: ${result.refusal}`;
        if (!isReopen) alertsRefused++;
        const alert = isReopen
          ? BOOKED_ALERT.REOPEN
          : (ALERT_OF_TYPE[notification.type] ?? BOOKED_ALERT.OTHER_TIMING);
        refusals.add(alert, result.refusal, result.error);
      }
    }
    AppLogger.event(BOOKING_LOG_EVENT.ALERTS_BOOKED, {
      kind: BOOKING_KIND.PRAYER_TIMES,
      reason,
      wanted,
      booked: scheduledCount - (reopen ? 1 : 0),
      cut,
      refused: alertsRefused,
      fired: firedCount,
      reopen,
      hours: hoursAhead(lastScheduledTime, now),
    });
    refusals.flush();
    scheduledCount = scheduledCount + athkarNotificationCount + qadaNotificationCount;
    // Nothing landed and at least one item failed: the run failed, a partial
    // run reports success with the failure count attached.
    if (scheduledCount === 0 && failedCount > 0) {
      return {
        success: false,
        scheduledCount,
        failedCount,
        error: new Error(`all ${failedCount} schedule calls failed — first: ${firstFailure}`),
      };
    }
    const lastScheduledAt = lastScheduledTime?.toISOString();
    return { success: true, scheduledCount, failedCount, lastScheduledAt };
  } catch (error) {
    AppLogger.event(
      BOOKING_LOG_EVENT.ALERTS_RUN_FAILED,
      { kind: BOOKING_KIND.PRAYER_TIMES, reason },
      error
    );
    refusals.flush();
    return {
      success: false,
      scheduledCount: 0,
      error: error instanceof Error ? error : new Error("Unknown error"),
    };
  } finally {
    // Bookings made before a throw still landed.
    if (generation === cancelGeneration) {
      recordBooked(FIRED_LEDGER.NOTIFICATIONS, booked, Date.now());
    }
  }
};

/**
 * Generate all notification items for a single prayer
 */
const generatePrayerNotifications = (
  prayerId: PrayerName,
  prayerTime: Date,
  settings: NotificationSettings,
  now: Date,
  t: typeof i18next.t,
  testMode: boolean = false,
  fullAthanEnabled: boolean = false,
  fullIqamaEnabled: boolean = false
): NotificationScheduleItem[] => {
  const notifications: NotificationScheduleItem[] = [];
  const prayerName = t(`prayerTimes.${formatPrayerName(prayerId, prayerTime)}`);

  // Get effective configs for all notification types
  const prayerConfig = getEffectiveConfig(
    prayerId,
    NOTIFICATION_TYPE.PRAYER,
    settings.defaults,
    settings.overrides
  );
  const iqamaConfig = getEffectiveConfig(
    prayerId,
    NOTIFICATION_TYPE.IQAMA,
    settings.defaults,
    settings.overrides
  );
  const preAthanConfig = getEffectiveConfig(
    prayerId,
    NOTIFICATION_TYPE.PRE_ATHAN,
    settings.defaults,
    settings.overrides
  );

  // Pre-Athan notification
  if (preAthanConfig.enabled) {
    const preAthanTime = subMinutes(prayerTime, preAthanConfig.timing);
    if (isAfter(preAthanTime, now)) {
      const secondsFromNow = differenceInSeconds(preAthanTime, now);

      // Only schedule if interval is at least MIN_INTERVAL_SECONDS (skip in test mode)
      if (testMode || secondsFromNow >= MIN_INTERVAL_SECONDS) {
        const preAthanChannelId = getNotificationChannelId(
          prayerId,
          NOTIFICATION_TYPE.PRE_ATHAN,
          preAthanConfig
        );

        notifications.push({
          id: `preathan_${prayerId}_${prayerTime.getTime()}`,
          time: preAthanTime,
          title: t("notification.preAthan.title"),
          body: formatNumberToLocale(
            t("notification.preAthan.body", {
              count: preAthanConfig.timing,
              prayerName,
            })
          ),
          type: NOTIFICATION_TYPE.PRE_ATHAN,
          prayerId,
          categoryId: `preathan_${prayerId}`,
          channelId: preAthanChannelId,
          vibration: preAthanConfig.vibration,
          sound:
            getNotificationSound(NOTIFICATION_TYPE.PRE_ATHAN, preAthanConfig.sound) || SYSTEM_SOUND,
        });
      }
    }
  }

  // Prayer notification
  if (prayerConfig.enabled) {
    const secondsFromNow = differenceInSeconds(prayerTime, now);

    // Only schedule if interval is at least MIN_INTERVAL_SECONDS (skip in test mode)
    if (testMode || secondsFromNow >= MIN_INTERVAL_SECONDS) {
      // Pass silenced flag to match the channel ID created in notificationChannels.ts
      const silenceChannel = isAthanSound(prayerConfig.sound) && fullAthanEnabled;
      const prayerChannelId = getNotificationChannelId(
        prayerId,
        NOTIFICATION_TYPE.PRAYER,
        prayerConfig,
        silenceChannel
      );

      // When fullAthanPlayback is ON: athan sounds play via AthanService — notification must be silent
      // When fullAthanPlayback is OFF (or iOS): pass the actual sound file to play with the notification
      const prayerSound =
        isAthanSound(prayerConfig.sound) && fullAthanEnabled
          ? false
          : getNotificationSound(NOTIFICATION_TYPE.PRAYER, prayerConfig.sound) || SYSTEM_SOUND;

      notifications.push({
        id: `prayer_${prayerId}_${prayerTime.getTime()}`,
        time: prayerTime,
        title: t("notification.prayer.title", { prayerName }),
        body: t("notification.prayer.body", { prayerName }),
        type: NOTIFICATION_TYPE.PRAYER,
        prayerId,
        categoryId: `prayer_${prayerId}`,
        channelId: prayerChannelId,
        vibration: prayerConfig.vibration,
        sound: prayerSound,
        soundKey: prayerConfig.sound,
        timeSensitive: true,
      });
    }
  }

  // Iqama notification
  if (iqamaConfig.enabled) {
    const iqamaTime = addMinutes(prayerTime, iqamaConfig.timing);
    const secondsFromNow = differenceInSeconds(iqamaTime, now);

    // Only schedule if interval is at least MIN_INTERVAL_SECONDS and in the future (skip in test mode)
    if (testMode || secondsFromNow >= MIN_INTERVAL_SECONDS) {
      // When fullIqamaPlayback is ON: iqama full sounds play via AthanService — notification must be silent
      const silenceChannel = isIqamaFullSound(iqamaConfig.sound) && fullIqamaEnabled;
      const iqamaChannelId = getNotificationChannelId(
        prayerId,
        NOTIFICATION_TYPE.IQAMA,
        iqamaConfig,
        silenceChannel
      );

      const iqamaSound =
        isIqamaFullSound(iqamaConfig.sound) && fullIqamaEnabled
          ? false
          : getNotificationSound(NOTIFICATION_TYPE.IQAMA, iqamaConfig.sound) || SYSTEM_SOUND;

      notifications.push({
        id: `iqama_${prayerId}_${prayerTime.getTime()}`,
        time: iqamaTime,
        title: t("notification.iqama.title", {
          prayerName,
        }),
        body: formatNumberToLocale(
          t("notification.iqama.body", {
            count: iqamaConfig.timing,
            prayerName,
          })
        ),
        type: NOTIFICATION_TYPE.IQAMA,
        prayerId,
        categoryId: `iqama_${prayerId}`,
        channelId: iqamaChannelId,
        vibration: iqamaConfig.vibration,
        sound: iqamaSound,
        soundKey: iqamaConfig.sound,
      });
    }
  }

  return notifications;
};

/**
 * Translation key for prayer name for display
 */
const formatPrayerName = (prayerId: PrayerName, date?: Date): string => {
  // Special case for Jumu'ah (Friday Dhuhr)
  const checkDate = date || new Date();
  if (checkDate.getDay() === 5 && prayerId === PRAYER_ID.DHUHR) {
    return "jumuah";
  }

  return prayerId;
};

/**
 * Check if rescheduling is needed based on the last scheduled date
 */
export const shouldReschedule = (
  lastScheduledDate: string | null,
  force: boolean = false
): boolean => {
  if (force) return true;

  if (!lastScheduledDate) return true;

  const now = new Date();
  const lastScheduled = new Date(lastScheduledDate);

  return !isSameDay(lastScheduled, now);
};

/**
 * For Debugging
 * Calculate how many notifications would be scheduled for given settings
 */
export const calculateNotificationCount = (
  settings: NotificationSettings,
  athkarSettings: {
    morningNotification: AthkarNotificationSettings;
    eveningNotification: AthkarNotificationSettings;
  },
  days: number,
  prayersPerDay: number = 5
): number => {
  let count = 0;

  for (let day = 0; day < days; day++) {
    for (let prayer = 0; prayer < prayersPerDay; prayer++) {
      if (settings.defaults.prayer.enabled) count++;
      if (settings.defaults.iqama.enabled) count++;
      if (settings.defaults.preAthan.enabled) count++;
    }
  }
  let athkarCount = 0;
  for (let day = 0; day < days; day++) {
    if (athkarSettings.morningNotification.enabled) athkarCount++;
    if (athkarSettings.eveningNotification.enabled) athkarCount++;
  }

  return count + athkarCount;
};

/**
 * For Debugging
 * Get estimated days that can be scheduled within iOS limit
 *
 */
export const getMaxSchedulableDays = (
  settings: NotificationSettings,
  athkarSettings: {
    morningNotification: AthkarNotificationSettings;
    eveningNotification: AthkarNotificationSettings;
  },
  prayersPerDay: number = 5
): number => {
  const notificationsPerDay = calculateNotificationCount(
    settings,
    athkarSettings,
    1,
    prayersPerDay
  );

  if (notificationsPerDay === 0) return Infinity;

  return Math.floor(MAX_IOS_NOTIFICATIONS / notificationsPerDay);
};
