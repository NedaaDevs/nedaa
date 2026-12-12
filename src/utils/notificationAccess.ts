import { Linking, Platform } from "react-native";
import * as Application from "expo-application";
import type { PermissionStatus } from "expo-notifications";

import {
  ANDROID_APP_NOTIFICATION_SETTINGS_ACTION,
  ANDROID_EXTRA_APP_PACKAGE,
  ANDROID_PACKAGE_ID,
  IOS_APP_SETTINGS_URL,
} from "@/constants/App";
import { PlatformType } from "@/enums/app";
import { AppLogger } from "@/utils/appLogger";
import { requestNotificationPermission } from "@/utils/notifications";

const log = AppLogger.create("notifications");

/** Opens the phone's notification page for the app: Android's per-app page, iOS's app settings. */
export const openPhoneNotificationSettings = async (): Promise<void> => {
  try {
    if (Platform.OS === PlatformType.ANDROID) {
      await Linking.sendIntent(ANDROID_APP_NOTIFICATION_SETTINGS_ACTION, [
        { key: ANDROID_EXTRA_APP_PACKAGE, value: Application.applicationId ?? ANDROID_PACKAGE_ID },
      ]).catch(() => Linking.openSettings());
    } else {
      await Linking.openURL(IOS_APP_SETTINGS_URL);
    }
  } catch (error) {
    log.e("Access", "phone settings did not open", error instanceof Error ? error : undefined);
  }
};

// Bumped after each in-app prompt, so every reader of the permission reads it again.
let promptsAnswered = 0;
const listeners = new Set<() => void>();

export const subscribeToPermissionPrompts = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const readPromptsAnswered = (): number => promptsAnswered;

// Shows the phone's prompt, then every permission reader reads the answer,
// even after a failed ask. Null when the ask failed.
export const askNotificationPermission = async (): Promise<PermissionStatus | null> => {
  try {
    const { status } = await requestNotificationPermission();
    return status;
  } catch (error) {
    log.e("Access", "permission ask failed", error instanceof Error ? error : undefined);
    return null;
  } finally {
    promptsAnswered += 1;
    listeners.forEach((listener) => listener());
  }
};
