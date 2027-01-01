import { useState } from "react";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, type LayoutChangeEvent } from "react-native";
import { ChevronLeft, ChevronRight, MapPin } from "lucide-react-native";

import { KeptZoneNote } from "@/components/today/KeptZoneNote";
import { Box } from "@/components/ui/box";
import { Icon } from "@/components/ui/icon";
import { spaceValue, useShortWindow } from "@/components/ui/media";
import { Pressable } from "@/components/ui/pressable";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { usePlace } from "@/hooks/usePlace";
import { useRTL } from "@/contexts/RTLContext";
import { useTodayDates } from "@/hooks/useTodayDates";

export const TODAY_HEADER_PART = {
  HEADER: "today-header",
  DATES: "today-dates",
  DATE_LINE: "today-date-line",
  HIJRI: "today-hijri",
  GREGORIAN: "today-gregorian",
  GREGORIAN_LINE: "today-gregorian-line",
  SEPARATOR: "today-date-separator",
  PLACE: "today-place",
  CHEVRON_LEFT: "today-place-chevron-left",
  CHEVRON_RIGHT: "today-place-chevron-right",
} as const;

const openLocation = () => router.push(BACK_DESTINATION.SETTINGS_LOCATION.href);

/** The space between the two dates, and the slot the joining dot sits in.
 * Both are space tokens, read the same way for the layout and the fit sum. */
const DATE_GAP = "$1";
const SEPARATOR_SLOT = "$3";
const slotWidth = () => spaceValue(SEPARATOR_SLOT);

type Widths = { line?: number; hijri?: number; gregorian?: number };

/**
 * Whether both dates and the dot fit on one line. The dot sits in a slot of
 * fixed width, so the sum is the same drawn or not and the answer cannot flip
 * back and forth. Until all three are measured the dates count as not fitting,
 * so no frame can show the dot at the edge of a wrapped line.
 */
const fitsOneLine = ({ line, hijri, gregorian }: Widths) => {
  if (line === undefined || hijri === undefined || gregorian === undefined) return false;
  const joins = 2 * spaceValue(DATE_GAP) + slotWidth();
  return hijri + joins + gregorian <= line;
};

/** Today's top: the brand, the dates, and the place that opens Location.
 * A short window (Tamagui's `short` media query), or `brief`, drops the brand and
 * sets both dates on one line. */
export const TodayHeader = ({ brief = false }: { brief?: boolean }) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const { hijri, gregorian } = useTodayDates();
  const { name: place } = usePlace();
  // Saved coordinates may have no name yet; the row still opens Location.
  const label = place ?? t("settings.location.title");
  const shortWindow = useShortWindow();
  const short = brief || shortWindow;
  const [widths, setWidths] = useState<Widths>({});
  const measure = (key: keyof Widths) => (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    setWidths((now) => (now[key] === width ? now : { ...now, [key]: width }));
  };
  // A dot left at the end or start of a wrapped line joins nothing, so it goes.
  const oneLine = short && fitsOneLine(widths);

  return (
    <VStack testID={TODAY_HEADER_PART.HEADER} gap="$heroGap" onLayout={measure("line")}>
      {short ? null : (
        <SkyOccluder style={styles.hug}>
          <Text size="md" fontWeight="600" color="$mutedSky">
            {t("brand.name")}
          </Text>
        </SkyOccluder>
      )}
      <SkyOccluder style={styles.hug}>
        <VStack testID={TODAY_HEADER_PART.DATES} flexShrink={0} alignItems="flex-start" gap="$0.5">
          <Box
            testID={TODAY_HEADER_PART.DATE_LINE}
            flexDirection={short ? "row" : "column"}
            flexWrap="wrap"
            alignItems={short ? "baseline" : "flex-start"}
            columnGap={DATE_GAP}
            rowGap="$0.5">
            <Box testID={TODAY_HEADER_PART.HIJRI} onLayout={measure("hijri")}>
              <Text
                accessibilityRole="header"
                size="label"
                fontWeight="600"
                typography="title"
                color="$fg">
                {hijri}
              </Text>
            </Box>
            {oneLine ? (
              <Box
                testID={TODAY_HEADER_PART.SEPARATOR}
                width={slotWidth()}
                alignItems="center"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants">
                <Text size="md" typography="helper" color="$mutedSky">
                  ·
                </Text>
              </Box>
            ) : null}
            {/* Off one line, the Gregorian date takes a line of its own. */}
            <Box
              testID={TODAY_HEADER_PART.GREGORIAN_LINE}
              flexBasis={short && !oneLine ? "100%" : "auto"}>
              <Box
                testID={TODAY_HEADER_PART.GREGORIAN}
                onLayout={measure("gregorian")}
                alignSelf="flex-start">
                <Text size="md" typography="helper" fontWeight="500" color="$mutedSky">
                  {gregorian}
                </Text>
              </Box>
            </Box>
          </Box>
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
