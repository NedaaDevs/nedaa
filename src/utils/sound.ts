import { AppLogger } from "@/utils/appLogger";
import * as ExpoAlarm from "expo-alarm";

// Constants
import {
  ALARM_SOUND_KEYS,
  BUNDLED_SOUNDS,
  CONTENT_URI_SCHEME,
  SOUND_ASSETS,
  isSoundKeyValid,
  IOS_ALARM_SOUND_PREFIX,
} from "@/constants/sounds";
import { SYSTEM_SOUND } from "@/constants/Notification";

// Types
import type { ConfigForType, NotificationType, PrayerNotificationType } from "@/types/notification";
import type { TFunction } from "i18next";
import type { PreviewSource, SoundAsset, SoundChoice, SoundOption } from "@/types/sound";
import type { CustomSound } from "@/types/customSound";

// Stores
import { useAthkarStore } from "@/stores/athkar";

// Services

// Utils
import { isCustomSoundKey } from "@/utils/customSoundHelpers";

const log = AppLogger.create("audio");

/** Whether a picked sound can be stored for this alert: bundled for it, or custom. */
export const isNotificationSound = <T extends PrayerNotificationType>(
  type: T,
  value: string
): value is ConfigForType<T>["sound"] =>
  isCustomSoundKey(value) || (BUNDLED_SOUNDS[value]?.availableFor.includes(type) ?? false);

// Type-safe helper to get available sounds
export const getAvailableSounds = <T extends NotificationType>(type: T): SoundOption[] => {
  return Object.entries(SOUND_ASSETS)
    .filter(([_, asset]) => (asset.availableFor as readonly NotificationType[]).includes(type))
    .map(([key, asset]) => ({
      value: key,
      label: asset.label,
      isPreviewable: asset.previewSource !== null,
    }));
};

export const getSoundAsset = <T extends NotificationType>(
  type: T,
  soundKey: string
): SoundAsset | null => {
  if (!isSoundKeyValid(type, soundKey)) {
    return null;
  }
  return BUNDLED_SOUNDS[soundKey] ?? null;
};

export const getNotificationSound = <T extends NotificationType>(
  type: T,
  soundKey: string
): string | null => {
  const asset = getSoundAsset(type, soundKey);
  return asset?.notificationSound ?? null;
};

export const getPreviewSource = <T extends NotificationType>(
  type: T,
  soundKey: string
): string | number | null => {
  const asset = getSoundAsset(type, soundKey);
  return asset?.previewSource ?? null;
};

// Type-safe previewability check
export const isSoundPreviewable = <T extends NotificationType>(
  type: T,
  soundKey: string
): boolean => {
  const asset = getSoundAsset(type, soundKey);
  return asset?.previewSource !== null;
};

// A preview never interrupts athkar playback.
const isAthkarAudioActive = (): boolean => {
  const athkarState = useAthkarStore.getState().playerState;
  return athkarState === "playing" || athkarState === "loading";
};

/** An iOS alarm tone: a bundled file only the native alarm player resolves. */
export type NativeAlarmSound = `${typeof IOS_ALARM_SOUND_PREFIX}${string}`;

export const isNativeAlarmSound = (source: PreviewSource): source is NativeAlarmSound =>
  typeof source === "string" && source.startsWith(IOS_ALARM_SOUND_PREFIX);

/** The native alarm player loops, so its preview stops after this long. */
export const NATIVE_PREVIEW_CAP_MS = 5_000;

// Event emitter for state synchronization
type SoundPreviewListener = () => void;

// Singleton class to manage sound preview with enhanced type safety
// react-native-nitro-player starts a media playback service when its module initialises,
// and a background process may not start one. Previews are a foreground-only concern, so
// the player loads on demand and stays out of the notification-scheduling import graph.
// A call-time require stays lazy and, unlike import(), resolves under Jest.
const loadAudioPreview = async (): Promise<typeof import("@/services/audio/previewPlayer")> =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@/services/audio/previewPlayer");

class SoundPreviewManager {
  private static instance: SoundPreviewManager;
  private isPlaying: boolean = false;
  private currentSoundId: string | null = null;
  /** Counts plays; an old play's stop, failure or end leaves a newer one. */
  private playGeneration = 0;
  private listeners: Set<SoundPreviewListener> = new Set();
  private watchingPlayer = false;
  /** The play that started the native alarm sound; null when none did. */
  private nativePlay: number | null = null;
  private nativeCap: ReturnType<typeof setTimeout> | null = null;
  private watchingNative = false;

  private constructor() {}

  static getInstance(): SoundPreviewManager {
    if (!SoundPreviewManager.instance) {
      SoundPreviewManager.instance = new SoundPreviewManager();
    }
    return SoundPreviewManager.instance;
  }

  // Add listener for state changes
  addListener(listener: SoundPreviewListener): () => void {
    this.listeners.add(listener);
    // Return cleanup function
    return () => {
      this.listeners.delete(listener);
    };
  }

  // Notify all listeners of state change
  private notifyListeners(): void {
    this.listeners.forEach((listener) => listener());
  }

  async playPreview<T extends NotificationType>(
    type: T,
    soundKey: string,
    customSounds?: import("@/types/customSound").CustomSound[]
  ): Promise<void> {
    // Check if it's a custom sound
    const isCustom = isCustomSoundKey(soundKey);

    if (isCustom) {
      const customSound = customSounds?.find((s) => s.id === soundKey);
      if (!customSound) return;
      if (!customSound.availableFor.includes(type)) return;

      await this.playSource(`${type}.${soundKey}`, customSound.contentUri);
      return;
    }

    // Handle bundled sounds
    if (!isSoundKeyValid(type, soundKey)) return;
    if (!isSoundPreviewable(type, soundKey)) return;

    const soundSource = getPreviewSource(type, soundKey);
    if (!soundSource) return;

    await this.playSource(`${type}.${soundKey}`, soundSource);
  }

  /** Plays `source` as the one preview, known to listeners as `soundId`. */
  async playSource(soundId: string, source: PreviewSource): Promise<void> {
    if (isAthkarAudioActive()) return;

    const generation = ++this.playGeneration;
    this.isPlaying = true;
    this.currentSoundId = soundId;
    this.notifyListeners();

    try {
      await this.releaseNative();
      if (isNativeAlarmSound(source)) {
        await this.stopPlayer();
        await this.startNative(source, generation);
        return;
      }
      const player = await loadAudioPreview();
      this.watchPlayer(player);
      await player.playPreview(source, generation);
    } catch (error) {
      log.e("SoundPreview", "Play failed", error);
      if (generation === this.playGeneration) this.forceReset();
      throw error;
    }
  }

  private async startNative(sound: NativeAlarmSound, generation: number): Promise<void> {
    // A newer play took over while this one waited for the old sound to stop.
    if (generation !== this.playGeneration) return;
    // A sound already ringing is an alarm's, which a preview never takes over.
    if (ExpoAlarm.isAlarmSoundPlaying()) {
      this.forceReset();
      return;
    }
    this.watchNative();
    this.nativePlay = generation;
    let started = false;
    try {
      started = await ExpoAlarm.startAlarmSound(sound);
    } finally {
      // A start that failed owns no sound to stop later.
      if (!started && this.nativePlay === generation) this.nativePlay = null;
    }
    if (!started) {
      if (generation === this.playGeneration) this.forceReset();
      return;
    }
    if (this.nativePlay !== generation) {
      // Released mid-start: silence it, unless a newer play owns it.
      if (this.nativePlay === null) await ExpoAlarm.stopAlarmSound();
      return;
    }
    this.nativeCap = setTimeout(() => {
      if (this.nativePlay === generation) void this.stopPreview();
    }, NATIVE_PREVIEW_CAP_MS);
  }

  /** Stops the native alarm sound only when a preview started it. */
  private async releaseNative(): Promise<void> {
    if (this.nativePlay === null) return;
    this.nativePlay = null;
    this.clearNativeCap();
    await ExpoAlarm.stopAlarmSound();
  }

  private clearNativeCap(): void {
    if (this.nativeCap !== null) clearTimeout(this.nativeCap);
    this.nativeCap = null;
  }

  private watchNative(): void {
    if (this.watchingNative) return;
    this.watchingNative = true;
    ExpoAlarm.addListener("onPlaybackFinished", () => {
      if (this.nativePlay === null || this.nativePlay !== this.playGeneration) return;
      this.nativePlay = null;
      this.clearNativeCap();
      this.forceReset();
    });
  }

  /** A player never loaded has nothing to stop. */
  private async stopPlayer(): Promise<void> {
    if (!this.watchingPlayer) return;
    const { stopPreview } = await loadAudioPreview();
    await stopPreview();
  }

  // A preview that plays to its end sends no stop; its own finish clears it.
  private watchPlayer(player: typeof import("@/services/audio/previewPlayer")): void {
    if (this.watchingPlayer) return;
    this.watchingPlayer = true;
    player.addPreviewListener(({ didJustFinish, playId }) => {
      if (didJustFinish && playId === this.playGeneration && this.isPlaying) this.forceReset();
    });
  }

  async stopPreview(): Promise<void> {
    const generation = this.playGeneration;
    try {
      await this.releaseNative();
      await this.stopPlayer();
    } catch (error) {
      log.e("SoundPreview", "Error stopping sound preview", error);
    }
    if (generation === this.playGeneration) this.forceReset();
  }

  isCurrentlyPlaying(soundId?: string): boolean {
    if (soundId) {
      return this.isPlaying && this.currentSoundId === soundId;
    }
    return this.isPlaying;
  }

  getCurrentSound(): string | null {
    return this.currentSoundId;
  }

  // Force reset state (useful for cleanup)
  forceReset(): void {
    this.isPlaying = false;
    this.currentSoundId = null;
    this.notifyListeners();
  }
}

export const soundPreviewManager = SoundPreviewManager.getInstance();

// ============================================================================
// Custom Sounds Integration
// ============================================================================

/**
 * Get available sounds including custom sounds for a notification type
 */
export const getAvailableSoundsWithCustom = <T extends NotificationType>(
  type: T,
  customSounds: CustomSound[]
): SoundOption[] => {
  // Get bundled sounds
  const bundledSounds = getAvailableSounds(type);

  // Get custom sounds for this type
  const customSoundOptions: SoundOption[] = customSounds
    .filter((sound) => sound.availableFor.includes(type))
    .map((sound) => ({
      value: sound.id,
      label: sound.name,
      isPreviewable: true, // Custom sounds are always previewable
      isCustom: true,
    }));

  return [...bundledSounds, ...customSoundOptions];
};

/** The phone's own notification sound, which has no sample to play. */
export const systemSoundChoice = (t: TFunction): SoundChoice<typeof SYSTEM_SOUND> => ({
  value: SYSTEM_SOUND,
  label: t("notification.sound.default"),
  previewSource: null,
});

/** The bundled then custom sounds a notification type can use. */
export const getSoundChoices = (
  type: NotificationType,
  customSounds: readonly CustomSound[],
  t: TFunction
): SoundChoice<string>[] => [
  ...Object.entries(BUNDLED_SOUNDS).flatMap(([key, asset]) =>
    asset?.availableFor.includes(type)
      ? [{ value: key, label: t(asset.label), previewSource: asset.previewSource }]
      : []
  ),
  ...customSounds
    .filter((sound) => sound.availableFor.includes(type))
    .map((sound) => ({
      value: sound.id,
      label: sound.name,
      previewSource: sound.contentUri,
      customSoundId: sound.id,
    })),
];

/** The chosen sound's name, or unset when no option offers it. */
export const chosenSoundLabel = <K extends string>(
  options: readonly SoundChoice<K>[],
  value: K,
  t: TFunction
): string =>
  options.find((option) => option.value === value)?.label ?? t("prayerDetail.soundPicker.unset");

/** The device's alarm sounds as choices, each listed once. */
export const deviceSoundChoices = (
  sounds: readonly { id: string; name: string }[]
): SoundChoice<string>[] => {
  const seen = new Set<string>();
  return (
    sounds
      .filter(({ id }) => !seen.has(id) && Boolean(seen.add(id)))
      // Android's URIs play in the preview player, iOS's tones in the native one.
      .map(({ id, name }) => ({
        value: id,
        label: name,
        previewSource: id.startsWith(CONTENT_URI_SCHEME) || isNativeAlarmSound(id) ? id : null,
      }))
  );
};

// An alarm stores a custom sound's URI: no JS runs when it fires.
// A choice made outside the list stays listed, with nothing to preview.
export const getAlarmSoundChoices = (
  customSounds: readonly CustomSound[],
  t: TFunction,
  current: string,
  deviceSounds: readonly SoundChoice<string>[] = []
): SoundChoice<string>[] => {
  const bundled: SoundChoice<string>[] = ALARM_SOUND_KEYS.map((key) => ({
    value: key,
    label: t(SOUND_ASSETS[key].label),
    previewSource: SOUND_ASSETS[key].previewSource,
  }));
  const custom: SoundChoice<string>[] = customSounds.map((sound) => ({
    value: sound.contentUri,
    label: sound.name,
    previewSource: sound.contentUri,
    customSoundId: sound.id,
  }));
  if (![...bundled, ...custom, ...deviceSounds].some((option) => option.value === current)) {
    bundled.push({ value: current, label: t("alarm.settings.systemSound"), previewSource: null });
  }
  return [...bundled, ...custom, ...deviceSounds];
};

/**
 * Get notification sound including custom sounds
 * Returns the sound identifier for notification channels
 */
export const getNotificationSoundWithCustom = <T extends NotificationType>(
  type: T,
  soundKey: string,
  customSounds: CustomSound[]
): string | null => {
  // Check if it's a custom sound
  if (isCustomSoundKey(soundKey)) {
    const customSound = customSounds.find((s) => s.id === soundKey);
    return customSound?.contentUri ?? null;
  }

  // Otherwise, get bundled sound
  return getNotificationSound(type, soundKey);
};

/**
 * Get custom sound by key
 */
export const getCustomSound = (
  soundKey: string,
  customSounds: CustomSound[]
): CustomSound | null => {
  if (!isCustomSoundKey(soundKey)) {
    return null;
  }
  return customSounds.find((s) => s.id === soundKey) ?? null;
};

/**
 * Check if a sound key is valid (bundled or custom)
 */
export const isSoundKeyValidWithCustom = <T extends NotificationType>(
  type: T,
  soundKey: string,
  customSounds: CustomSound[]
): boolean => {
  // Check bundled sounds
  if (isSoundKeyValid(type, soundKey)) {
    return true;
  }

  // Check custom sounds
  if (isCustomSoundKey(soundKey)) {
    const customSound = customSounds.find((s) => s.id === soundKey);
    return customSound ? customSound.availableFor.includes(type) : false;
  }

  return false;
};
