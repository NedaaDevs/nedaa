// Constants
import { NOTIFICATION_TYPE } from "@/constants/Notification";

// Types
import type { NotificationType } from "@/types/notification";
import type { SoundAsset, SoundAssetsConfig, ExtractSoundKeys } from "@/types/sound";

// Hooks
import { getPlatformSoundName } from "@/hooks/useSoundResolver";

// Utils
import { isCustomSoundKey } from "@/utils/customSoundHelpers";

// Define all sound assets with proper typing
export const SOUND_ASSETS = {
  makkahAthan1: {
    get notificationSound() {
      return getPlatformSoundName("makkah_athan1");
    },
    previewSource: require("@/assets/sounds/makkah_athan1.mp3"),
    label: "notification.sound.makkahAthan1",
    availableFor: [NOTIFICATION_TYPE.PRAYER] as const,
  },
  yasserAldosari: {
    get notificationSound() {
      return getPlatformSoundName("yasser_aldosari");
    },
    previewSource: require("@/assets/sounds/yasser_aldosari.mp3"),
    label: "notification.sound.yasserAldosari",
    availableFor: [NOTIFICATION_TYPE.PRAYER] as const,
  },
  tasbih: {
    get notificationSound() {
      return getPlatformSoundName("tasbih");
    },
    previewSource: require("@/assets/sounds/tasbih.mp3"),
    label: "notification.sound.tasbih",
    availableFor: Object.values(NOTIFICATION_TYPE) as NotificationType[],
  },
  athan2: {
    get notificationSound() {
      return getPlatformSoundName("athan2");
    },
    previewSource: require("@/assets/sounds/athan2.mp3"),
    label: "notification.sound.athan2",
    availableFor: [NOTIFICATION_TYPE.PRAYER] as const,
  },
  athan3: {
    get notificationSound() {
      return getPlatformSoundName("athan3");
    },
    previewSource: require("@/assets/sounds/athan3.mp3"),
    label: "notification.sound.athan3",
    availableFor: [NOTIFICATION_TYPE.PRAYER] as const,
  },
  medinaAthan: {
    get notificationSound() {
      return getPlatformSoundName("medina_athan");
    },
    previewSource: require("@/assets/sounds/medina_athan.mp3"),
    label: "notification.sound.medinaAthan",
    availableFor: [NOTIFICATION_TYPE.PRAYER] as const,
  },
  iqama1: {
    get notificationSound() {
      return getPlatformSoundName("iqama1");
    },
    previewSource: require("@/assets/sounds/iqama1.mp3"),
    label: "notification.sound.iqama1",
    availableFor: [NOTIFICATION_TYPE.IQAMA] as const,
  },
  takbir: {
    get notificationSound() {
      return getPlatformSoundName("takbir");
    },
    previewSource: require("@/assets/sounds/takbir.mp3"),
    label: "notification.sound.takbir",
    availableFor: Object.values(NOTIFICATION_TYPE) as NotificationType[],
  },
  beep: {
    get notificationSound() {
      return getPlatformSoundName("beep");
    },
    previewSource: require("@/assets/sounds/beep.mp3"),
    label: "notification.sound.beep",
    availableFor: Object.values(NOTIFICATION_TYPE) as NotificationType[],
  },
  knock: {
    get notificationSound() {
      return getPlatformSoundName("knock");
    },
    previewSource: require("@/assets/sounds/knock.mp3"),
    label: "notification.sound.knock",
    availableFor: Object.values(NOTIFICATION_TYPE) as NotificationType[],
  },
  silent: {
    notificationSound: null,
    previewSource: null,
    label: "notification.sound.silent",
    availableFor: Object.values(NOTIFICATION_TYPE) as NotificationType[],
  },
} as const satisfies SoundAssetsConfig;

/** Bundled sounds by any stored key; a custom or system key reads undefined. */
export const BUNDLED_SOUNDS: Readonly<Record<string, SoundAsset | undefined>> = SOUND_ASSETS;

/** The key that plays no sound. */
export const SILENT_SOUND = "silent" satisfies keyof typeof SOUND_ASSETS;

/** An Android media URI, which the preview player can play. */
export const CONTENT_URI_SCHEME = "content://";

/** Prefixes the iOS alarm tones `getSystemAlarmSounds` lists. */
export const IOS_ALARM_SOUND_PREFIX = "iOS-";

/** The bundled sounds an alarm offers, in the order a picker lists them. */
export const ALARM_SOUND_KEYS = [
  "beep",
  "tasbih",
  "takbir",
  "knock",
  "makkahAthan1",
  "medinaAthan",
  "athan2",
  "athan3",
  "yasserAldosari",
] as const satisfies readonly (keyof typeof SOUND_ASSETS)[];

// Helper function to create sound mappings with proper typing
const createSoundMapping = <T extends NotificationType>(type: T): Record<string, string> => {
  const mapping: Record<string, string> = {};

  Object.entries(SOUND_ASSETS).forEach(([key, asset]) => {
    if ((asset.availableFor as readonly NotificationType[]).includes(type)) {
      mapping[key] = key;
    }
  });

  return mapping;
};

export const PRAYER_SOUNDS = createSoundMapping(NOTIFICATION_TYPE.PRAYER);
export const IQAMA_SOUNDS = createSoundMapping(NOTIFICATION_TYPE.IQAMA);
export const PRE_ATHAN_SOUNDS = createSoundMapping(NOTIFICATION_TYPE.PRE_ATHAN);
export const QADA_SOUNDS = createSoundMapping(NOTIFICATION_TYPE.QADA);

// Export properly typed sound keys
export type PrayerSoundKey = ExtractSoundKeys<typeof SOUND_ASSETS, typeof NOTIFICATION_TYPE.PRAYER>;
export type IqamaSoundKey = ExtractSoundKeys<typeof SOUND_ASSETS, typeof NOTIFICATION_TYPE.IQAMA>;
export type PreAthanSoundKey = ExtractSoundKeys<
  typeof SOUND_ASSETS,
  typeof NOTIFICATION_TYPE.PRE_ATHAN
>;
export type QadaSoundKey = ExtractSoundKeys<typeof SOUND_ASSETS, typeof NOTIFICATION_TYPE.QADA>;

/** The athan a new install plays for each prayer. */
export const DEFAULT_ATHAN_SOUND = "makkahAthan1" satisfies PrayerSoundKey;

/**
 * Sound keys that are full athan recitations (long audio).
 * These need the Android foreground service to avoid interruption.
 */
export const ATHAN_SOUND_KEYS = new Set([
  "makkahAthan1",
  "yasserAldosari",
  "athan2",
  "athan3",
  "medinaAthan",
]);

/**
 * Check if a sound key is a long athan that needs the foreground service.
 * Includes both built-in athan sounds and custom (user-imported) sounds.
 */
export const isAthanSound = (soundKey: string): boolean => {
  return ATHAN_SOUND_KEYS.has(soundKey) || isCustomSoundKey(soundKey);
};

/**
 * Sound keys that are full iqama recitations (long audio).
 * These need the Android foreground service to avoid interruption.
 */
export const IQAMA_FULL_SOUND_KEYS = new Set(["iqama1"]);

/**
 * Check if a sound key is an iqama sound that needs the foreground service.
 */
export const isIqamaFullSound = (soundKey: string): boolean => {
  return IQAMA_FULL_SOUND_KEYS.has(soundKey);
};

// Type guard to check if a key is valid for a notification type
export function isSoundKeyValid<T extends NotificationType>(
  type: T,
  key: string
): key is ExtractSoundKeys<typeof SOUND_ASSETS, T> {
  return BUNDLED_SOUNDS[key]?.availableFor.includes(type) ?? false;
}
