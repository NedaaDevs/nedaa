import { AccessibilityInfo } from "react-native";
import { useTranslation } from "react-i18next";

import { Box } from "@/components/ui/box";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import type { PrayerId } from "@/constants/Prayer";
import { usePrayerAlertSettings } from "@/hooks/usePrayerAlertSettings";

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

export const CUSTOM_ALERTS_PART = { RESET_ROOM: "custom-alerts-reset-room" } as const;

/** Drops this prayer's own alerts, back to the defaults all prayers share. */
export const ResetAlerts = ({ prayerId }: { prayerId: PrayerId }) => {
  const { t } = useTranslation();
  const { isCustom, reset } = usePrayerAlertSettings(prayerId);

  // A prayer on the defaults has nothing to reset.
  if (!isCustom) return null;

  const resetToDefaults = async () => {
    await reset();
    // The control leaves the screen with the override, so say what happened.
    AccessibilityInfo.announceForAccessibility(t("a11y.prayerDetail.alertsHeader.resetDone"));
  };

  // Gives back the room TextAction's target hangs into, inside this frame.
  return (
    <Box testID={CUSTOM_ALERTS_PART.RESET_ROOM} paddingHorizontal="$2" paddingBottom="$2.5">
      <TextAction
        label={t("prayerDetail.alertsHeader.reset")}
        hint={t("a11y.prayerDetail.alertsHeader.resetHint")}
        onPress={() => void resetToDefaults()}
      />
    </Box>
  );
};
