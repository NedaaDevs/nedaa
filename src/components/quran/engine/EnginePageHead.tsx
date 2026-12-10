import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/text";
import { quranBodyInk } from "@/constants/Quran";
import type { MushafVersion, QuranThemeType } from "@/enums/quran";
import { ENGINE_PAGE_HEADER } from "@/utils/enginePageBox";
import { headerJuzLabel } from "@/utils/juz";
import {
  headerSurahLabel,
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

// Glyph size inside the one-line header.
const GLYPH = 15;

// The running header in the print's glyphs, one line and no rule: surah at
// the physical left, juz at the physical right.
const EnginePageHead = ({ surahNumber, juz, version, quranTheme, inset }: EnginePageHeadProps) => {
  const color = quranBodyInk(quranTheme);
  return (
    <View testID="engine-page-head" style={[styles.row, { paddingHorizontal: inset }]}>
      {/* Surah then juz; the page number band speaks the page. */}
      <Text
        accessibilityRole="header"
        accessibilityLabel={headerSurahLabel(surahNumber)}
        style={{ ...styles.glyph, color, fontFamily: surahNameLigatureFont(version) }}>
        {surahNameLigature(surahNumber, version)}
      </Text>
      <Text
        accessibilityLabel={headerJuzLabel(juz)}
        style={{ ...styles.glyph, color, fontFamily: JUZ_NAME_LIGATURE_FONT }}>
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
  glyph: { fontSize: GLYPH, lineHeight: ENGINE_PAGE_HEADER, includeFontPadding: false },
});

export default EnginePageHead;
