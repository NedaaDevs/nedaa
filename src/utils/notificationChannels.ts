import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// Types
import {
  AthkarNotificationSettings,
  getEffectiveConfig,
  type NotificationSettings,
  NotificationType,
  type PrayerNotificationType,
} from "@/types/notification";
import { PrayerName } from "@/types/prayerTimes";
import type { CustomSound } from "@/types/customSound";

// Constants
import { PRAYER_ID } from "@/constants/Prayer";
import {
  NOTIFICATION_CHANNEL_ID,
  NOTIFICATION_TYPE,
  PRAYER_NOTIFICATION_TYPES,
  RETIRED_CHANNEL_ID,
  SYSTEM_SOUND,
} from "@/constants/Notification";
import { isAthanSound, isIqamaFullSound } from "@/constants/sounds";

// Utils
import { getNotificationSound } from "@/utils/sound";
import { channelSoundOption } from "@/utils/channelSound";
import { isCustomSoundKey, createChannelWithCustomSound } from "@/utils/customSoundManager";

// Enums
import { PlatformType } from "@/enums/app";

import { AppLogger } from "@/utils/appLogger";
import {
  BOOKING_KIND,
  BOOKING_LOG_EVENT,
  CHANNEL_STEP,
  type ChannelStep,
} from "@/constants/logEvents/booking";

const log = AppLogger.create("notifications");

const channelFailed = (step: ChannelStep, error?: unknown): void =>
  AppLogger.event(
    BOOKING_LOG_EVENT.ALERTS_CHANNEL_FAILED,
    { kind: BOOKING_KIND.PRAYER_TIMES, step },
    error
  );

type ChannelConfig = {
  id: string;
  name: string;
  importance: Notifications.AndroidImportance;
  sound: string | null;
  vibrationPattern?: number[];
  showBadge?: boolean;
  prayerName?: PrayerName;
  notificationType?: NotificationType;
  soundKey?: string;
};

/**
 * Compare a channel's reported sound against the expected sound.
 *
 * expo-notifications' Android serializer returns "custom" for ALL non-default,
 * non-null sound URIs (see ExpoNotificationsChannelSerializer.java:60-70).
 * So we can't compare by exact filename — instead we compare by category:
 *   null    ↔ null     (silent)
 *   "default" ↔ "default"
 *   "custom"  ↔ any non-null, non-default string (bundled sound file)
 */
const channelSoundMatches = (
  existingSound: string | null | undefined,
  expectedSound: string | null
): boolean => {
  if (expectedSound === null) {
    return existingSound === null || existingSound === undefined;
  }
  if (expectedSound === SYSTEM_SOUND) {
    return existingSound === SYSTEM_SOUND;
  }
  // Expected is a specific sound file (e.g. "makkah_athan1.ogg").
  // The serializer will have reported it as "custom".
  return existingSound === "custom" || existingSound === expectedSound;
};

/**
 * Channel version — bump this to force fresh channel IDs for all users.
 * Android caches deleted channel settings and restores them when recreated
 * with the same ID, so the only way to fix a channel with wrong sound is
 * to use a brand-new ID.
 *
 * History:
 *   v2 — initial versioned IDs (silent/sound suffix)
 *   v3 — fix: channels may have been created with wrong sound due to
 *         fullAthanPlayback defaulting to true instead of false
 */
const CHANNEL_VERSION = 3;

/** What a channel fixes at creation: Android ignores later changes to either. */
type ChannelSettings = { sound: string; vibration: boolean };

/** The notification types whose channels this module creates and deletes. */
const MANAGED_TYPES = [...PRAYER_NOTIFICATION_TYPES, NOTIFICATION_TYPE.ATHKAR];
const MANAGED_IDS: readonly string[] = [
  ...Object.values(NOTIFICATION_CHANNEL_ID),
  ...Object.values(RETIRED_CHANNEL_ID),
];

const isManagedChannel = (id: string) =>
  MANAGED_TYPES.some((type) => id.startsWith(`${type}_`)) || MANAGED_IDS.includes(id);

/**
 * One channel per prayer, type, sound, playback mode and vibration. Android restores
 * a deleted channel's old settings when the same id is created again, so each of
 * these needs its own id to take effect.
 */
const generateChannelId = (
  prayer: PrayerName,
  type: NotificationType,
  { sound, vibration }: ChannelSettings,
  silenced: boolean = false
): string => {
  const sanitizedSoundKey = sound.replace(/[^a-zA-Z0-9]/g, "_");
  const modeSuffix = silenced ? "silent" : "sound";
  const vibrationSuffix = vibration ? "vib" : "novib";
  return `${type}_${prayer}_${sanitizedSoundKey}_v${CHANNEL_VERSION}_${modeSuffix}_${vibrationSuffix}`;
};

const CHANNEL_TYPE_NAME: Record<PrayerNotificationType, string> = {
  [NOTIFICATION_TYPE.PRAYER]: "Prayer",
  [NOTIFICATION_TYPE.IQAMA]: "Iqama",
  [NOTIFICATION_TYPE.PRE_ATHAN]: "Pre-Athan",
};

/** Get the display name for a channel */
const getChannelDisplayName = (
  prayer: PrayerName,
  type: PrayerNotificationType,
  soundKey: string
): string => {
  const prayerName = prayer.charAt(0).toUpperCase() + prayer.slice(1);
  const typeName = CHANNEL_TYPE_NAME[type];

  return `${prayerName} ${typeName} (${soundKey})`;
};

/**
 * Delete all managed notification channels so they can be recreated with correct settings.
 * Android channels have immutable sound — delete + recreate is the only way to update.
 * All user preferences live in the app store, so nothing is lost.
 */
const deleteAllManagedChannels = async (): Promise<void> => {
  try {
    const existingChannels = await Notifications.getNotificationChannelsAsync();

    for (const channel of existingChannels) {
      if (isManagedChannel(channel.id)) {
        await Notifications.deleteNotificationChannelAsync(channel.id);
      }
    }
  } catch (error) {
    channelFailed(CHANNEL_STEP.DELETE, error);
  }
};

/**
 * IMPORTANT: Create notification channels with custom sounds for Android 8.0+
 */
export const createNotificationChannels = async (
  settings: NotificationSettings,
  customSounds: CustomSound[] = [],
  athkarSettings?: {
    morningNotification: AthkarNotificationSettings;
    eveningNotification: AthkarNotificationSettings;
  },
  fullAthanPlayback: boolean = false,
  fullIqamaPlayback: boolean = false,
  quranReminderEnabled: boolean = false
): Promise<void> => {
  if (Platform.OS !== PlatformType.ANDROID) return;

  log.i("Channels", `Creating channels, fullAthanPlayback: ${fullAthanPlayback}`);

  // Delete all managed channels and recreate from store settings.
  // Android channels have immutable sound — the only way to update is delete + recreate.
  // All user preferences live in the app store, so nothing is lost.
  await deleteAllManagedChannels();

  const prayers: PrayerName[] = [
    PRAYER_ID.FAJR,
    PRAYER_ID.DHUHR,
    PRAYER_ID.ASR,
    PRAYER_ID.MAGHRIB,
    PRAYER_ID.ISHA,
  ];
  const channels: ChannelConfig[] = [];

  // Create channels for each prayer and notification type combination
  for (const prayer of prayers) {
    // Get effective configs for this prayer
    const prayerConfig = getEffectiveConfig(
      prayer,
      NOTIFICATION_TYPE.PRAYER,
      settings.defaults,
      settings.overrides
    );
    const iqamaConfig = getEffectiveConfig(
      prayer,
      NOTIFICATION_TYPE.IQAMA,
      settings.defaults,
      settings.overrides
    );
    const preAthanConfig = getEffectiveConfig(
      prayer,
      NOTIFICATION_TYPE.PRE_ATHAN,
      settings.defaults,
      settings.overrides
    );

    // Prayer notification channel
    if (prayerConfig.enabled) {
      // When fullAthanPlayback is ON: athan sounds play via AthanService — set channel sound to null
      // When OFF: channel plays the athan sound directly as a notification sound
      const silenceChannel = fullAthanPlayback && isAthanSound(prayerConfig.sound);
      const resolvedSound = silenceChannel
        ? null
        : getNotificationSound(NOTIFICATION_TYPE.PRAYER, prayerConfig.sound);
      const channelId = generateChannelId(
        prayer,
        NOTIFICATION_TYPE.PRAYER,
        prayerConfig,
        silenceChannel
      );

      channels.push({
        id: channelId,
        name: getChannelDisplayName(prayer, NOTIFICATION_TYPE.PRAYER, prayerConfig.sound),
        importance: Notifications.AndroidImportance.HIGH,
        sound: resolvedSound,
        vibrationPattern: prayerConfig.vibration ? [0, 250, 250, 250] : undefined,
        showBadge: true,
        prayerName: prayer,
        notificationType: NOTIFICATION_TYPE.PRAYER,
        soundKey: prayerConfig.sound,
      });
    }

    // Iqama notification channel
    if (iqamaConfig.enabled) {
      // When fullIqamaPlayback is ON: iqama full sounds play via AthanService — set channel sound to null
      const silenceIqamaChannel = fullIqamaPlayback && isIqamaFullSound(iqamaConfig.sound);
      const resolvedIqamaSound = silenceIqamaChannel
        ? null
        : getNotificationSound(NOTIFICATION_TYPE.IQAMA, iqamaConfig.sound);

      channels.push({
        id: generateChannelId(prayer, NOTIFICATION_TYPE.IQAMA, iqamaConfig, silenceIqamaChannel),
        name: getChannelDisplayName(prayer, NOTIFICATION_TYPE.IQAMA, iqamaConfig.sound),
        importance: Notifications.AndroidImportance.HIGH,
        sound: resolvedIqamaSound,
        vibrationPattern: iqamaConfig.vibration ? [0, 250, 250, 250] : undefined,
        showBadge: true,
        prayerName: prayer,
        notificationType: NOTIFICATION_TYPE.IQAMA,
        soundKey: iqamaConfig.sound,
      });
    }

    // Pre-Athan notification channel
    if (preAthanConfig.enabled) {
      channels.push({
        id: generateChannelId(prayer, NOTIFICATION_TYPE.PRE_ATHAN, preAthanConfig),
        name: getChannelDisplayName(prayer, NOTIFICATION_TYPE.PRE_ATHAN, preAthanConfig.sound),
        importance: Notifications.AndroidImportance.HIGH,
        sound: getNotificationSound(NOTIFICATION_TYPE.PRE_ATHAN, preAthanConfig.sound),
        vibrationPattern: preAthanConfig.vibration ? [0, 100, 100, 100] : undefined,
        showBadge: true,
        prayerName: prayer,
        notificationType: NOTIFICATION_TYPE.PRE_ATHAN,
        soundKey: preAthanConfig.sound,
      });
    }
  }

  // The open-the-app reminder has its own channel, so a mute reaches only it.
  channels.push({
    id: NOTIFICATION_CHANNEL_ID.OPEN_APP_REMINDER,
    name: "Open App Reminder",
    sound: SYSTEM_SOUND,
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    showBadge: true,
  });

  // Add Athkar channels if settings provided
  if (athkarSettings) {
    if (athkarSettings.morningNotification.enabled) {
      channels.push({
        id: NOTIFICATION_CHANNEL_ID.ATHKAR_MORNING,
        name: "Morning Athkar",
        sound: null,
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        showBadge: true,
      });
    }

    if (athkarSettings.eveningNotification.enabled) {
      channels.push({
        id: NOTIFICATION_CHANNEL_ID.ATHKAR_EVENING,
        name: "Evening Athkar",
        sound: null,
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        showBadge: true,
      });
    }
  }

  if (quranReminderEnabled) {
    channels.push({
      id: NOTIFICATION_CHANNEL_ID.QURAN_REMINDER,
      name: "Quran Reminders",
      sound: null,
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      showBadge: true,
    });
  }

  // Create all channels
  for (const channel of channels) {
    try {
      // Check if channel already exists with same configuration
      const existingChannels = await Notifications.getNotificationChannelsAsync();
      const existingChannel = existingChannels.find((ch) => ch.id === channel.id);

      // Check if this channel uses a custom sound
      const isCustom = channel.soundKey && isCustomSoundKey(channel.soundKey);

      if (isCustom) {
        const customSound = customSounds.find((s) => s.id === channel.soundKey);

        if (customSound) {
          await createChannelWithCustomSound(
            channel.id,
            channel.name,
            channel.soundKey!,
            customSounds,
            channel.importance,
            !!channel.vibrationPattern
          );
        } else {
          channelFailed(CHANNEL_STEP.SOUND_GONE);
        }
      } else {
        // Handle bundled sound channels
        if (existingChannel && channelSoundMatches(existingChannel.sound, channel.sound)) {
          continue;
        }

        const soundToSet = channel.sound === null ? null : channel.sound || undefined;

        await Notifications.setNotificationChannelAsync(channel.id, {
          name: channel.name,
          importance: channel.importance,
          ...channelSoundOption(soundToSet),
          vibrationPattern: channel.vibrationPattern,
          showBadge: channel.showBadge,
        });
      }
    } catch (error) {
      channelFailed(CHANNEL_STEP.CREATE, error);
    }
  }
};

/**
 * Get the correct channel ID for a notification
 */
export const getNotificationChannelId = (
  prayer: PrayerName,
  type: NotificationType,
  settings: ChannelSettings,
  silenced: boolean = false
): string => generateChannelId(prayer, type, settings, silenced);
