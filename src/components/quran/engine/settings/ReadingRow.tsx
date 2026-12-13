import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { Stepper } from "@/components/ui/stepper";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { FONT_SIZE_MAX, FONT_SIZE_MIN, FONT_SIZE_STEP } from "@/constants/Quran";
import { ReadingMode } from "@/enums/quranReader";
import { useReaderPage } from "@/hooks/useReaderPage";
import { useAppStore } from "@/stores/app";
import { useQuranStore } from "@/stores/quran";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";

export const READING_PART = { CHOICE: "reading-choice" } as const;

// The engine reader turns pages or reads text; a scrolling reader shows Pages.
const OFFERED = [ReadingMode.PAGES, ReadingMode.TEXT] as const;
type Offered = (typeof OFFERED)[number];
const OFFERED_KEYS = {
  [ReadingMode.PAGES]: "quran.display.pages",
  [ReadingMode.TEXT]: "quran.settings.modeText",
} as const satisfies Record<Offered, string>;

const shownAs = (mode: ReadingMode): Offered =>
  mode === ReadingMode.TEXT ? ReadingMode.TEXT : ReadingMode.PAGES;

// The stepper moves one step at a time; the text sizes go up in pairs.
const FontSizeRow = () => {
  const { t } = useTranslation();
  const fontSize = useQuranStore((s) => s.fontSize);
  const setFontSize = useQuranStore((s) => s.setFontSize);
  const locale = useAppStore((s) => s.locale);
  const western = usePreferencesStore((s) => s.useWesternNumerals);
  const steps = (FONT_SIZE_MAX - FONT_SIZE_MIN) / FONT_SIZE_STEP;
  const step = Math.round((fontSize - FONT_SIZE_MIN) / FONT_SIZE_STEP);
  const shown = localizeDigits(String(fontSize), locale, western);
  return (
    <HStack alignItems="center" justifyContent="space-between" gap="$3">
      <Text size="md" color="$fg" flexShrink={1}>
        {t("quran.settings.fontSize")}
      </Text>
      <Stepper
        value={step}
        onChange={(next) => setFontSize(FONT_SIZE_MIN + next * FONT_SIZE_STEP)}
        min={0}
        max={steps}
        accessibilityLabel={t("quran.settings.fontSize")}
        valueText={shown}>
        <Text size="md" color="$fg" numeric>
          {shown}
        </Text>
      </Stepper>
    </HStack>
  );
};

/** Pages or Text, and the text size while reading text. */
const ReadingRow = () => {
  const { t } = useTranslation();
  const { readingMode, setReadingMode } = useReaderPage();
  const value = shownAs(readingMode);
  return (
    <VStack gap="$3">
      <VStack testID={READING_PART.CHOICE}>
        <SegmentedChoice
          options={OFFERED}
          value={value}
          onChange={setReadingMode}
          accessibilityLabel={t("quran.display.reading")}
          label={(option) => t(OFFERED_KEYS[option])}
          standIn={value !== readingMode}
        />
      </VStack>
      {readingMode === ReadingMode.TEXT ? <FontSizeRow /> : null}
    </VStack>
  );
};

export default ReadingRow;
