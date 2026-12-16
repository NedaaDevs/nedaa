import { Platform } from "react-native";
import { isAlarmKitAvailable, isNativeModuleAvailable } from "expo-alarm";

import { ALARMKIT_MIN_IOS } from "@/constants/Alarm";
import { PlatformType } from "@/enums/app";

// Android runs its own alarms; iOS needs AlarmKit, absent below its OS floor.
const isAndroid = Platform.OS === PlatformType.ANDROID;

// The OS version holds for the process: every reader shares the first answer.
let cached: boolean | null = isAndroid ? true : null;
let pending: Promise<boolean> | null = null;

/** Whether this device can schedule alarms; a native failure counts as no. */
export const alarmSupport = (): Promise<boolean> => {
  if (cached !== null) return Promise.resolve(cached);
  pending ??= isAlarmKitAvailable()
    .catch(() => false)
    .then((available) => {
      cached = available;
      return available;
    });
  return pending;
};

/**
 * Whether this phone's OS and build have alarms at all, with no native call to
 * wait for. Whether an alarm may ring is a permission, read apart from this.
 */
export const phoneSupportsAlarms = (): boolean => {
  if (Platform.OS === PlatformType.ANDROID) return true;
  if (!isNativeModuleAvailable()) return false;
  const [major = 0, minor = 0] = String(Platform.Version).split(".").map(Number);
  return (
    major > ALARMKIT_MIN_IOS.major ||
    (major === ALARMKIT_MIN_IOS.major && minor >= ALARMKIT_MIN_IOS.minor)
  );
};

/** The answer already known, or null before the native module answers. */
export const knownAlarmSupport = (): boolean | null => cached;
