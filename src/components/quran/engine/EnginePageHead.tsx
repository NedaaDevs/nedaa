import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/text";
import { quranBodyInk } from "@/constants/Quran";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import { ENGINE_PAGE_HEADER, ENGINE_PAGE_HEADER_GLYPH } from "@/utils/enginePageBox";
import {
  JUZ_NAME_LIGATURE_FONT,
  juzNameLigature,
  surahNameLigature,
  surahNameLigatureFont,
} from "@/utils/surahName";

type EnginePageHeadProps = {
  surahNumber: number;
  juz: number;
  version: MushafVersion;
  quranTheme: QuranThemeType;
  // The page's own side margin, so the names line up with its ink.
  inset: number;
};

export const ENGINE_PAGE_HEAD = "engine-page-head";

// The juz glyph sits low in its em box: PageHeader lifts it 2 pt at 20 pt.
const JUZ_LIFT = -1.5;

// The running header in the print's glyphs, one line and no rule: surah at
// the physical left, juz at the physical right.
const EnginePageHead = ({ surahNumber, juz, version, quranTheme, inset }: EnginePageHeadProps) => {
  const color = quranBodyInk(quranTheme);
  return (
    // The page view below speaks the page, its surah and its juz, so the
    // names here are for the eye only.
    <View
      testID={ENGINE_PAGE_HEAD}
      style={[styles.row, { paddingHorizontal: inset }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Text style={{ ...styles.glyph, color, fontFamily: surahNameLigatureFont(version) }}>
        {surahNameLigature(surahNumber, version)}
      </Text>
      <Text
        style={{
          ...styles.glyph,
          color,
          fontFamily: JUZ_NAME_LIGATURE_FONT,
          transform: [{ translateY: JUZ_LIFT }],
        }}>
        {juzNameLigature(juz)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  // Pinned LTR so the sides stay physical in RTL languages.
  row: {
    height: ENGINE_PAGE_HEADER,
    direction: "ltr",
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  glyph: {
    fontSize: ENGINE_PAGE_HEADER_GLYPH,
    lineHeight: ENGINE_PAGE_HEADER,
    includeFontPadding: false,
  },
});

export default EnginePageHead;
