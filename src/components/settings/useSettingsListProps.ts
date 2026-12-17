import { Platform } from "react-native";
import { isPinningSupported } from "expo-widgets";
import { PlatformType } from "@/enums/app";
import { useAlarmSupported } from "@/hooks/useAlarmSupported";
import { useSettingsSummaries } from "@/hooks/useSettingsSummaries";
import { useNotificationAccess } from "@/hooks/useNotificationAccess";
import { useAppStore } from "@/stores/app";
import { isAthkarSupported } from "@/utils/athkar";
import type { SettingsListProps } from "@/components/settings/SettingsList";
import { SETTINGS_ROW, type SettingsRowId } from "@/constants/SettingsRoot";

/** Live device state for the Settings list, read only where the list is mounted. */
export const useSettingsListProps = (): SettingsListProps => {
  const alarmSupported = useAlarmSupported();
  const locale = useAppStore((state) => state.locale);
  const notification = useNotificationAccess();
  const summaries = useSettingsSummaries(notification);

  const hidden: Partial<Record<SettingsRowId, boolean>> = {
    [SETTINGS_ROW.ALARMS]: !alarmSupported,
    [SETTINGS_ROW.ATHKAR]: !isAthkarSupported(locale),
    // iOS explains how to add a widget; Android's screen is built on pinning.
    [SETTINGS_ROW.WIDGETS]: Platform.OS !== PlatformType.IOS && !isPinningSupported(),
  };

  return { hidden, summaries, notificationAction: notification.action };
};
