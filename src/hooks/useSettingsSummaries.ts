import { useTranslation } from "react-i18next";
import type { ParseKeys } from "i18next";

import { methodName, resolvedMethod } from "@/components/calculation/calculationOptions";
import { useTimesSource } from "@/hooks/useDraftTimes";
import { NOTIFICATION_ACCESS, type NotificationAccess } from "@/constants/Notification";
import { PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { SETTINGS_ROW, type SettingsRowId } from "@/constants/SettingsRoot";
import { useAlarmStatus } from "@/hooks/useAlarmStatus";
import type { NotificationAccessState } from "@/hooks/useNotificationAccess";
import { usePlace } from "@/hooks/usePlace";
import { useAppStore } from "@/stores/app";
import { useNotificationStore } from "@/stores/notification";
import { usePreferencesStore } from "@/stores/preferences";
import { useProviderSettingsStore } from "@/stores/providerSettings";

const ALADHAN = PRAYER_TIME_PROVIDERS.ALADHAN;

/** Which Athkar reminders are on, keyed morning then evening. */
const ATHKAR_SUMMARY: Record<`${boolean}-${boolean}`, ParseKeys> = {
  "false-false": "settings.summary.athkar.off",
  "true-false": "settings.summary.athkar.morning",
  "false-true": "settings.summary.athkar.evening",
  "true-true": "settings.summary.athkar.both",
};

/** The phone's permission as the Notifications row says it; unread says nothing. */
const ACCESS_SUMMARY: Record<NotificationAccess, ParseKeys | null> = {
  [NOTIFICATION_ACCESS.ALLOWED]: "settings.notification.allowed",
  [NOTIFICATION_ACCESS.NOT_ASKED]: "settings.notification.notAsked",
  [NOTIFICATION_ACCESS.DENIED]: "settings.summary.notificationsNotAllowed",
  [NOTIFICATION_ACCESS.UNKNOWN]: null,
};

// Each root row's state now; Widgets has none. The screen's one permission
// read is passed in, so the row's summary and its action agree.
export const useSettingsSummaries = ({
  access,
  blocked,
}: Pick<NotificationAccessState, "access" | "blocked">): Partial<Record<SettingsRowId, string>> => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const mode = useAppStore((state) => state.mode);
  const use24Hour = usePreferencesStore((state) => state.use24HourTime);
  const textSize = usePreferencesStore((state) => state.textSize);
  const place = usePlace().name;
  const methodId = useProviderSettingsStore((state) =>
    state.currentProviderId === ALADHAN.id ? state.allSettings[ALADHAN.id]?.method : undefined
  );
  const reported = useTimesSource()?.method;
  const morning = useNotificationStore((state) => state.morningNotification.enabled);
  const evening = useNotificationStore((state) => state.eveningNotification.enabled);
  const alarmStatus = useAlarmStatus();
  const accessSummary = ACCESS_SUMMARY[access];

  return {
    [SETTINGS_ROW.PREFERENCES]: t("settings.summary.preferences", {
      clock: t(use24Hour ? "settings.summary.clock24" : "settings.summary.clock12"),
      size: t(`settings.textSize.options.${textSize}`),
    }),
    [SETTINGS_ROW.APPEARANCE]: t(`settings.themes.${mode}.title`),
    [SETTINGS_ROW.LANGUAGE]: t(`settings.languages.${locale}.nativeTitle`),
    // The store always holds coordinates, so a place with no name has no summary.
    [SETTINGS_ROW.LOCATION]: place,
    [SETTINGS_ROW.CALCULATION]: methodName(resolvedMethod(methodId, methodId, reported), t),
    [SETTINGS_ROW.NOTIFICATIONS]: accessSummary ? t(accessSummary) : undefined,
    [SETTINGS_ROW.ALARMS]: alarmStatus,
    [SETTINGS_ROW.ATHKAR]:
      blocked && (morning || evening)
        ? t("settings.summary.athkar.notAllowed")
        : t(ATHKAR_SUMMARY[`${morning}-${evening}`]),
    [SETTINGS_ROW.FEEDBACK]: t("settings.about.feedbackSummary"),
    [SETTINGS_ROW.ABOUT]: t("settings.summary.about"),
  };
};
