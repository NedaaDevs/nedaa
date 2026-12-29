import { useTranslation } from "react-i18next";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { Stepper, stepperButtonsWidth } from "@/components/ui/stepper";
import { Text } from "@/components/ui/text";
import { tokenLine } from "@/components/ui/text/sizing";
import { VStack } from "@/components/ui/vstack";
import { FONT_SIZE_MAX, FONT_SIZE_MIN, FONT_SIZE_STEP } from "@/constants/Quran";
import { ScrollDirection } from "@/enums/quran";
import { ReadingMode } from "@/enums/quranReader";
import { useReaderPage } from "@/hooks/useReaderPage";
import { useTextScale } from "@/hooks/useTextScale";
import { useAppStore } from "@/stores/app";
import { useQuranStore } from "@/stores/quran";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";

export const READING_PART = { CHOICE: "reading-choice" } as const;

// The engine reader turns pages, scrolls them as one strip, or reads text.
const OFFERED = Object.values(ReadingMode);
const OFFERED_KEYS = {
  [ReadingMode.PAGES]: "quran.display.pages",
  [ReadingMode.CONTINUOUS]: "quran.settings.modeContinuous",
  [ReadingMode.TEXT]: "quran.settings.modeText",
} as const satisfies Record<ReadingMode, string>;

const SIZE_VALUE_TEXT = "md";
const SIZE_VALUE_EMS = 2;

// Each press moves the stepper by one; the text sizes go up in pairs.
const FontSizeRow = () => {
  const { t } = useTranslation();
  const fontSize = useQuranStore((s) => s.fontSize);
  const setFontSize = useQuranStore((s) => s.setFontSize);
  const locale = useAppStore((s) => s.locale);
  const western = usePreferencesStore((s) => s.useWesternNumerals);
  const steps = (FONT_SIZE_MAX - FONT_SIZE_MIN) / FONT_SIZE_STEP;
  const step = Math.round((fontSize - FONT_SIZE_MIN) / FONT_SIZE_STEP);
  const shown = localizeDigits(String(fontSize), locale, western);
  const stepperWidth =
    stepperButtonsWidth() + SIZE_VALUE_EMS * tokenLine(useTextScale(), SIZE_VALUE_TEXT).fontSize;
  return (
    <HStack alignItems="center" justifyContent="space-between" gap="$3">
      <Text size="md" color="$fg" flexShrink={1}>
        {t("quran.settings.fontSize")}
      </Text>
      <Box width={stepperWidth}>
        <Stepper
          value={step}
          onChange={(next) => setFontSize(FONT_SIZE_MIN + next * FONT_SIZE_STEP)}
          min={0}
          max={steps}
          accessibilityLabel={t("quran.settings.fontSize")}
          valueText={shown}>
          <Text size={SIZE_VALUE_TEXT} color="$fg" numeric numberOfLines={1}>
            {shown}
          </Text>
        </Stepper>
      </Box>
    </HStack>
  );
};

const TEXT_MOVES = Object.values(ScrollDirection);
const TEXT_MOVE_KEYS = {
  [ScrollDirection.HORIZONTAL]: "quran.settings.scrollHorizontal",
  [ScrollDirection.VERTICAL]: "quran.settings.scrollVertical",
} as const satisfies Record<ScrollDirection, string>;

// Whether the text turns page by page or scrolls.
const TextMoveRow = () => {
  const { t } = useTranslation();
  const direction = useQuranStore((s) => s.scrollDirection);
  const setDirection = useQuranStore((s) => s.setScrollDirection);
  return (
    <SegmentedChoice
      options={TEXT_MOVES}
      value={direction}
      onChange={setDirection}
      accessibilityLabel={t("quran.settings.scrollDirection")}
      label={(option) => t(TEXT_MOVE_KEYS[option])}
    />
  );
};

/** Pages, Continuous or Text, and the text size while reading text. */
const ReadingRow = () => {
  const { t } = useTranslation();
  const { readingMode, setReadingMode } = useReaderPage();
  return (
    <VStack gap="$3">
      <VStack testID={READING_PART.CHOICE}>
        <SegmentedChoice
          options={OFFERED}
          value={readingMode}
          onChange={setReadingMode}
          accessibilityLabel={t("quran.display.reading")}
          label={(option) => t(OFFERED_KEYS[option])}
        />
      </VStack>
      {readingMode === ReadingMode.TEXT ? (
        <>
          <TextMoveRow />
          <FontSizeRow />
        </>
      ) : null}
    </VStack>
  );
};

export default ReadingRow;
