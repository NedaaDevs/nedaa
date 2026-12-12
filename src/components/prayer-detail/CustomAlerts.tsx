import { AccessibilityInfo, Alert } from "react-native";
import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { bookOrWarn } from "@/components/prayer-detail/alertsBooking";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import type { PrayerId } from "@/constants/Prayer";
import { usePrayerAlertSettings } from "@/hooks/usePrayerAlertSettings";
import { prayerNameKey } from "@/utils/prayerName";

/** Says in words, at the Alerts title, that this prayer has its own alerts. */
export const CustomAlertsTag = ({ prayerId }: { prayerId: PrayerId }) => {
  const { t } = useTranslation();
  const { isCustom } = usePrayerAlertSettings(prayerId);

  if (!isCustom) return null;

  return (
    <Text
      size="xs"
      bold
      color="$accentText"
      backgroundColor="$accentSoft"
      borderRadius="$pill"
      paddingHorizontal="$2"
      paddingVertical="$0.5"
      numberOfLines={1}
      flexShrink={1}>
      {t("prayerDetail.alertsHeader.custom")}
    </Text>
  );
};

export const CUSTOM_ALERTS_PART = { ACTIONS_ROOM: "custom-alerts-actions-room" } as const;

/**
 * Makes this prayer's alerts every prayer's, after a confirm that counts the prayers losing their own,
 * and drops this prayer's own. Each shows only when it would change something.
 */
export const AlertActions = ({ prayerId }: { prayerId: PrayerId }) => {
  const { t } = useTranslation();
  const { isCustom, othersCustom, reset, applyToAll } = usePrayerAlertSettings(prayerId);

  const canApply = isCustom || othersCustom > 0;
  if (!canApply) return null;

  const resetToDefaults = async () => {
    if (!(await bookOrWarn(reset))) return;
    // The control leaves the screen with the override, so say what happened.
    AccessibilityInfo.announceForAccessibility(t("a11y.prayerDetail.alertsHeader.resetDone"));
  };

  const confirmApplyToAll = () => {
    // The plain name: the alerts belong to every day's prayer, Friday's Dhuhr included.
    const prayer = t(prayerNameKey(prayerId, false));
    const body =
      othersCustom === 0
        ? t("prayerDetail.applyAll.bodyNone", { prayer })
        : t("prayerDetail.applyAll.body", { prayer, count: othersCustom });
    Alert.alert(t("prayerDetail.applyAll.title", { prayer }), body, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("prayerDetail.applyAll.confirm"),
        // It replaces every other prayer's own alerts.
        style: "destructive",
        onPress: async () => {
          if (await bookOrWarn(applyToAll)) {
            MessageToast.showSuccess(t("prayerDetail.applyAll.done"));
          }
        },
      },
    ]);
  };

  // Gives back the room TextAction's target hangs into, inside this frame;
  // the row gap does the same for a wrapped line.
  return (
    <HStack
      testID={CUSTOM_ALERTS_PART.ACTIONS_ROOM}
      flexWrap="wrap"
      columnGap="$5"
      rowGap="$2.5"
      paddingHorizontal="$2"
      paddingBottom="$2.5">
      <TextAction
        label={t("prayerDetail.alertsHeader.applyAll")}
        hint={t("a11y.prayerDetail.alertsHeader.applyAllHint")}
        onPress={confirmApplyToAll}
      />
      {isCustom ? (
        <TextAction
          label={t("prayerDetail.alertsHeader.reset")}
          hint={t("a11y.prayerDetail.alertsHeader.resetHint")}
          onPress={() => void resetToDefaults()}
        />
      ) : null}
    </HStack>
  );
};
