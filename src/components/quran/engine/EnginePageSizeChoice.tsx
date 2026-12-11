import { useEffect } from "react";
import { AccessibilityInfo } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  ENGINE_PAGE_SIZE_LABEL,
  ENGINE_PAGE_SIZES,
} from "@/components/quran/engine/pageSizeLabels";
import { Button } from "@/components/ui/button";
import { BUTTON_INTENT } from "@/components/ui/button/intents";
import { HStack } from "@/components/ui/hstack";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { Text } from "@/components/ui/text";
import { useBrightness } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { ELEVATION, ELEVATION_LEVEL } from "@/constants/Elevation";
import type { EnginePageSize } from "@/enums/quranReader";

export const ENGINE_PAGE_SIZE_CHOICE = {
  CARD: "engine-page-size-choice",
  DONE: "engine-page-size-done",
} as const;

// Both values and Done on one line, so the card hides little of the page.
const CHOICE_MAX_WIDTH = 480;
const CHOICE_MARGIN = 16;

type EnginePageSizeChoiceProps = {
  value: EnginePageSize;
  onChange: (size: EnginePageSize) => void;
  onConfirm: () => void;
};

// The first-open pick of a page size, over the foot of the live page: each
// value redraws the page behind it at once, and Done keeps the one in view.
const EnginePageSizeChoice = ({ value, onChange, onConfirm }: EnginePageSizeChoiceProps) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const shadow = ELEVATION[ELEVATION_LEVEL.E2].boxShadow[useBrightness()] ?? undefined;
  const done = t("quran.engine.pageSize.done");

  // The card sits after the page in a screen reader's order, so it is spoken
  // once as it opens.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(t("quran.engine.pageSize.spoken"));
  }, [t]);

  return (
    <VStack
      position="absolute"
      left={0}
      right={0}
      bottom={insets.bottom + CHOICE_MARGIN}
      paddingHorizontal={CHOICE_MARGIN}
      alignItems="center"
      pointerEvents="box-none"
      zIndex={20}>
      {/* Opaque: Mushaf lines behind a glass card would run through its text. */}
      <VStack
        testID={ENGINE_PAGE_SIZE_CHOICE.CARD}
        width="100%"
        maxWidth={CHOICE_MAX_WIDTH}
        gap="$2"
        padding="$3"
        borderRadius="$card"
        borderWidth={1}
        borderColor="$hairline"
        backgroundColor="$raised"
        style={{ boxShadow: shadow }}>
        <HStack gap="$3" alignItems="center">
          <VStack flex={1}>
            <SegmentedChoice
              options={ENGINE_PAGE_SIZES}
              value={value}
              onChange={onChange}
              accessibilityLabel={t("quran.engine.pageSize.label")}
              label={(size) => t(ENGINE_PAGE_SIZE_LABEL[size])}
            />
          </VStack>
          <Button
            testID={ENGINE_PAGE_SIZE_CHOICE.DONE}
            size="md"
            intent={BUTTON_INTENT.PRIMARY}
            onPress={onConfirm}
            accessibilityRole="button"
            accessibilityLabel={done}>
            <Button.Text>{done}</Button.Text>
          </Button>
        </HStack>
        <Text size="sm" color="$muted" textAlign="center">
          {t("quran.engine.pageSize.changeLater")}
        </Text>
      </VStack>
    </VStack>
  );
};

export default EnginePageSizeChoice;
