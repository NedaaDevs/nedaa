import { useTranslation } from "react-i18next";
import { Text as NativeText, StyleSheet } from "react-native";

import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { Text } from "@/components/ui/text";
import { FONT_SIZE_STEPS } from "@/components/ui/text/sizing";
import { VStack } from "@/components/ui/vstack";
import { QURAN_TEXT_FONT, QURAN_THEME_COLORS } from "@/constants/Quran";
import { EngineScheme, PageTone, ReaderAppearance } from "@/enums/quranReader";
import { useReaderPage } from "@/hooks/useReaderPage";
import { engineThemeFor } from "@/utils/engineTheme";
import { legacyThemeForTone } from "@/utils/readerDerive";

export const PAGE_COLOUR_PART = { SWATCHES: "page-colour-swatches" } as const;

const APPEARANCES = Object.values(ReaderAppearance);
const APPEARANCE_KEYS = {
  [ReaderAppearance.AUTO]: "quran.settings.themeAuto",
  [ReaderAppearance.LIGHT]: "quran.settings.themeLight",
  [ReaderAppearance.DARK]: "quran.settings.themeDark",
} as const satisfies Record<ReaderAppearance, string>;

const TONES = Object.values(PageTone);
const TONE_KEYS = {
  [PageTone.NEDAA]: "quran.display.tone.nedaa",
  [PageTone.WHITE]: "quran.display.tone.white",
  [PageTone.SEPIA]: "quran.display.tone.sepia",
} as const satisfies Record<PageTone, string>;

const GLYPH = "ب";
// Dark keeps the page dark, so the colours rest at this ink until light.
const DARK_SWATCH_OPACITY = 0.45;

type SwatchProps = {
  tone: PageTone;
  selected: boolean;
  /** Said while the page stays dark and the colour waits for light. */
  dimmed?: string;
  onPress: () => void;
};

// One page colour: a letter in its ink on its paper, named underneath.
const Swatch = ({ tone, selected, dimmed, onPress }: SwatchProps) => {
  const { t } = useTranslation();
  const paper = QURAN_THEME_COLORS[legacyThemeForTone(tone)].background;
  const { defaultInk } = engineThemeFor({ tone, scheme: EngineScheme.LIGHT });
  const label = t(TONE_KEYS[tone]);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      accessibilityHint={dimmed}
      alignItems="center"
      gap="$1.5">
      <VStack
        width="$14"
        height="$14"
        borderRadius="$control"
        borderWidth="$0.5"
        borderColor={selected ? "$accent" : "$hairline"}
        backgroundColor={paper}
        opacity={dimmed ? DARK_SWATCH_OPACITY : 1}
        alignItems="center"
        justifyContent="center">
        <NativeText style={[styles.glyph, { color: defaultInk }]} allowFontScaling={false}>
          {GLYPH}
        </NativeText>
      </VStack>
      <Text size="label" color={selected ? "$fg" : "$muted"} fontWeight={selected ? "600" : "400"}>
        {label}
      </Text>
    </Pressable>
  );
};

/** Auto, Light or Dark for the page, then its light colour. */
const PageColourRow = () => {
  const { t } = useTranslation();
  const page = useReaderPage();
  const darkNote = t("quran.display.darkNote");
  return (
    <VStack gap="$3">
      <SegmentedChoice
        options={APPEARANCES}
        value={page.appearance}
        onChange={page.setAppearance}
        accessibilityLabel={t("settings.appearance")}
        label={(option) => t(APPEARANCE_KEYS[option])}
      />
      <HStack
        gap="$4"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("quran.display.pageColour")}
        testID={PAGE_COLOUR_PART.SWATCHES}>
        {TONES.map((tone) => (
          <Swatch
            key={tone}
            tone={tone}
            selected={page.tone === tone}
            dimmed={page.dark ? darkNote : undefined}
            onPress={() => page.setTone(tone)}
          />
        ))}
      </HStack>
      {page.dark ? (
        <Text size="label" color="$muted">
          {darkNote}
        </Text>
      ) : null}
    </VStack>
  );
};

const styles = StyleSheet.create({
  glyph: { fontFamily: QURAN_TEXT_FONT, fontSize: FONT_SIZE_STEPS["7.5"], letterSpacing: 0 },
});

export default PageColourRow;
