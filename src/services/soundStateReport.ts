import {
  canScheduleExactAlarms,
  isBatteryOptimizationExempt,
  isNativeModuleAvailable,
} from "expo-alarm";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { ExpoDiagnosticsModule } from "../../modules/expo-diagnostics/src";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { PRAYER_IDS } from "@/constants/Prayer";
import { PlatformType } from "@/enums/app";
import { useNotificationStore } from "@/stores/notification";
import { getEffectiveConfig } from "@/types/notification";
import { AppLogger } from "@/utils/appLogger";

export const SOUND_STATE_REPORT_SECTION = "sound-state";

const onOff = (on: boolean): string => (on ? "on" : "off");

const describeSettings = (): string => {
  const { settings, fullAthanPlayback, athanAudioStream, fullIqamaPlayback, iqamaAudioStream } =
    useNotificationStore.getState();
  const describeSounds = (
    type: typeof NOTIFICATION_TYPE.PRAYER | typeof NOTIFICATION_TYPE.IQAMA
  ): string => {
    const sounds = PRAYER_IDS.map((prayer) => {
      const { enabled, sound } = getEffectiveConfig(
        prayer,
        type,
        settings.defaults,
        settings.overrides
      );
      return `${prayer}=${enabled ? sound : "off"}`;
    });
    return `${type}: ${sounds.join(" ")}`;
  };
  return [
    `notifications=${onOff(settings.enabled)}` +
      ` fullAthan=${onOff(fullAthanPlayback)}(${athanAudioStream})` +
      ` fullIqama=${onOff(fullIqamaPlayback)}(${iqamaAudioStream})`,
    describeSounds(NOTIFICATION_TYPE.PRAYER),
    describeSounds(NOTIFICATION_TYPE.IQAMA),
  ].join("\n");
};

const describePermission = async (): Promise<string> => {
  const { status, ios } = await Notifications.getPermissionsAsync();
  const grants = ios ? ` sound=${ios.allowsSound} alert=${ios.allowsAlert}` : "";
  return `permission=${status}${grants}`;
};

const describePhone = (): string => {
  const state = ExpoDiagnosticsModule.readSoundState();
  if (!state) return "phone: not readable in this build";
  const { notificationVolume, ringVolume, mediaVolume } = state;
  return [
    `ringer=${state.ringer} doNotDisturb=${state.doNotDisturb}`,
    `volume: notification=${notificationVolume.level}/${notificationVolume.max}` +
      ` ring=${ringVolume.level}/${ringVolume.max} media=${mediaVolume.level}/${mediaVolume.max}`,
    `backgroundRestricted=${state.backgroundRestricted ?? "unknown"}`,
  ].join("\n");
};

const describeAlarmGrants = (): string => {
  // Without the native module both grants read false, the same as a refusal.
  if (!isNativeModuleAvailable()) return "alarm grants: not readable in this build";
  return `exactAlarms=${canScheduleExactAlarms()} batteryExempt=${isBatteryOptimizationExempt()}`;
};

// Android applies a channel's own importance and sound, which the person can change there.
const describeChannels = async (): Promise<string> => {
  const channels = await Notifications.getNotificationChannelsAsync();
  return [
    `channels: ${channels.length}`,
    ...channels.map(
      ({ id, importance, sound }) =>
        `${id}: ${Notifications.AndroidImportance[importance]} sound=${sound ?? "none"}`
    ),
  ].join("\n");
};

/** One failed read leaves its own line, so the others still reach the report. */
const readLine = async (name: string, read: () => string | Promise<string>): Promise<string> => {
  try {
    return await read();
  } catch (error) {
    return `${name}: read failed: ${error instanceof Error ? error.message : String(error)}`;
  }
};

/** What decides whether an athan is heard, as it stands when the report is built. */
export const describeSoundState = async (): Promise<string> => {
  const lines = [
    readLine("settings", describeSettings),
    readLine("permission", describePermission),
  ];
  if (Platform.OS === PlatformType.ANDROID) {
    lines.push(
      readLine("phone", describePhone),
      readLine("alarm grants", describeAlarmGrants),
      readLine("channels", describeChannels)
    );
  }
  return (await Promise.all(lines)).join("\n");
};

AppLogger.registerReportSection(SOUND_STATE_REPORT_SECTION, describeSoundState);
