import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { ChevronLeft, ChevronRight, MapPin } from "lucide-react-native";

import { KeptZoneNote } from "@/components/today/KeptZoneNote";
import { Box } from "@/components/ui/box";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { usePlace } from "@/hooks/usePlace";
import { useRTL } from "@/contexts/RTLContext";
import { useTodayDates } from "@/hooks/useTodayDates";

export const TODAY_HEADER_PART = {
  DATES: "today-dates",
  PLACE: "today-place",
  CHEVRON_LEFT: "today-place-chevron-left",
  CHEVRON_RIGHT: "today-place-chevron-right",
} as const;

const openLocation = () => router.push(BACK_DESTINATION.SETTINGS_LOCATION.href);

/** Today's top: the brand, the dates, and the place that opens Location. */
export const TodayHeader = () => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const { hijri, gregorian } = useTodayDates();
  const { name: place } = usePlace();
  // Saved coordinates may have no name yet; the row still opens Location.
  const label = place ?? t("settings.location.title");

  return (
    <VStack gap="$heroGap">
      <SkyOccluder style={styles.hug}>
        <Text size="md" fontWeight="600" color="$mutedSky">
          {t("brand.name")}
        </Text>
      </SkyOccluder>
      <SkyOccluder style={styles.hug}>
        <VStack testID={TODAY_HEADER_PART.DATES} flexShrink={0} alignItems="flex-start" gap="$0.5">
          <Text
            accessibilityRole="header"
            size="label"
            fontWeight="600"
            typography="title"
            color="$fg">
            {hijri}
          </Text>
          <Text size="md" typography="helper" fontWeight="500" color="$mutedSky">
            {gregorian}
          </Text>
          <Pressable
            testID={TODAY_HEADER_PART.PLACE}
            accessibilityRole="button"
            accessibilityLabel={place ? t("a11y.location.currentCity", { city: place }) : label}
            accessibilityHint={t("a11y.today.locationHint")}
            onPress={openLocation}
            flexDirection="row"
            alignItems="center"
            gap="$1"
            minHeight="$target">
            <Icon as={MapPin} size="xs" color="$mutedSky" />
            <Text size="md" typography="helper" fontWeight="500" color="$mutedSky" flexShrink={1}>
              {label}
            </Text>
            <Box testID={isRTL ? TODAY_HEADER_PART.CHEVRON_LEFT : TODAY_HEADER_PART.CHEVRON_RIGHT}>
              <Icon as={isRTL ? ChevronLeft : ChevronRight} size="xs" color="$mutedSky" />
            </Box>
          </Pressable>
          <KeptZoneNote />
        </VStack>
      </SkyOccluder>
    </VStack>
  );
};

const styles = StyleSheet.create({
  hug: { alignSelf: "flex-start" },
});
