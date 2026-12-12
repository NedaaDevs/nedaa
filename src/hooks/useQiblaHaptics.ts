import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { PlatformType } from "@/enums/app";
import { QiblaHapticEventKind, QiblaTickLevel, type QiblaTickLevelValue } from "@/enums/compass";
import { usePreferencesStore } from "@/stores/preferences";
import {
  INITIAL_QIBLA_HAPTIC_STATE,
  pauseQiblaHaptics,
  stepQiblaHaptics,
  type QiblaHapticEvent,
} from "@/utils/qiblaHaptics";

/** Android API levels that add the segment ticks and the confirm pulse. */
export const ANDROID_SEGMENT_TICK_MIN_SDK = 34;
export const ANDROID_CONFIRM_MIN_SDK = 30;

/** iOS: a selection click far out, then light and rigid impacts. */
const IOS_TICK: Record<QiblaTickLevelValue, () => Promise<void>> = {
  [QiblaTickLevel.FAR]: () => Haptics.selectionAsync(),
  [QiblaTickLevel.NEAR]: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  [QiblaTickLevel.CLOSE]: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid),
};

/** Android 14+: the soft segment ticks, then the firmer clock tick. */
const ANDROID_TICK: Record<QiblaTickLevelValue, Haptics.AndroidHaptics> = {
  [QiblaTickLevel.FAR]: Haptics.AndroidHaptics.Segment_Frequent_Tick,
  [QiblaTickLevel.NEAR]: Haptics.AndroidHaptics.Segment_Tick,
  [QiblaTickLevel.CLOSE]: Haptics.AndroidHaptics.Clock_Tick,
};

const androidSdk = (): number => (typeof Platform.Version === "number" ? Platform.Version : 0);

/** Older Android has one tick primitive: the step rhythm carries closeness. */
const androidPrimitive = (event: QiblaHapticEvent): Haptics.AndroidHaptics => {
  const sdk = androidSdk();
  if (event.kind === QiblaHapticEventKind.LOCK) {
    return sdk >= ANDROID_CONFIRM_MIN_SDK
      ? Haptics.AndroidHaptics.Confirm
      : Haptics.AndroidHaptics.Long_Press;
  }
  return sdk >= ANDROID_SEGMENT_TICK_MIN_SDK
    ? ANDROID_TICK[event.level]
    : Haptics.AndroidHaptics.Clock_Tick;
};

/** Plays one event; a primitive the phone rejects falls back to an impact. */
export const playQiblaHaptic = (event: QiblaHapticEvent): Promise<void> => {
  if (Platform.OS === PlatformType.ANDROID) {
    const fallback =
      event.kind === QiblaHapticEventKind.LOCK
        ? Haptics.ImpactFeedbackStyle.Heavy
        : Haptics.ImpactFeedbackStyle.Light;
    return Haptics.performAndroidHapticsAsync(androidPrimitive(event)).catch(() =>
      Haptics.impactAsync(fallback)
    );
  }
  if (event.kind === QiblaHapticEventKind.LOCK) {
    return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }
  return IOS_TICK[event.level]();
};

type Options = {
  heading: number;
  /** Qibla bearing; null on a plain compass. */
  target: number | null;
  /** True only when the reading is trusted enough to imply alignment. */
  graded: boolean;
  /** False while an overlay shows, the sensor is not ready or the tab is hidden. */
  active: boolean;
};

/** Movement ticks and the one lock-in pulse, played per heading sample. */
export const useQiblaHaptics = ({ heading, target, graded, active }: Options) => {
  const hapticsEnabled = usePreferencesStore((s) => s.hapticsEnabled);
  const state = useRef(INITIAL_QIBLA_HAPTIC_STATE);

  useEffect(() => {
    if (!active || !hapticsEnabled) {
      state.current = pauseQiblaHaptics({ heading, target, previous: state.current });
      return;
    }
    const { state: next, event } = stepQiblaHaptics({
      heading,
      target,
      graded,
      now: Date.now(),
      previous: state.current,
    });
    state.current = next;
    if (event) void playQiblaHaptic(event).catch(() => undefined);
  }, [active, graded, hapticsEnabled, heading, target]);
};
