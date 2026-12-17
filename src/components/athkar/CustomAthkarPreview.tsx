import { ScrollView } from "react-native";
import { useTranslation } from "react-i18next";

import AthkarTextDisplay from "@/components/athkar/AthkarTextDisplay";
import { ScreenContent } from "@/components/ui/screen-content";
import { rawText } from "@/utils/athkarText";

/** Test ids for the preview's parts. */
export const CUSTOM_PREVIEW_PART = {
  ROOT: "custom-athkar-preview",
} as const;

type Props = {
  /** Each dhikr's Arabic as the form holds it, in the form's order. */
  athkar: readonly string[];
};

/**
 * The group's athkar as a session reads them, beside the form where two panes
 * fit. It draws nothing to press: a reader takes the words from the fields.
 */
export const CustomAthkarPreview = ({ athkar }: Props) => {
  const { t } = useTranslation();
  return (
    // The keyboard is up while a dhikr is written; the page scrolls clear of it.
    <ScrollView
      testID={CUSTOM_PREVIEW_PART.ROOT}
      accessible
      accessibilityLabel={t("a11y.customAthkar.preview")}
      automaticallyAdjustKeyboardInsets>
      <ScreenContent paddingTop="$2" paddingBottom="$section" gap="$section">
        {athkar.map((arabicText, place) => {
          // A save writes the dhikr trimmed, so the preview shows it that way.
          const arabic = arabicText.trim();
          return arabic ? (
            <AthkarTextDisplay key={place} text={rawText(arabic)} size="xl" color="$fg" />
          ) : null;
        })}
      </ScreenContent>
    </ScrollView>
  );
};
