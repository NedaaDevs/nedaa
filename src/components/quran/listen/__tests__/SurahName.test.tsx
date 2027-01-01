import { StyleSheet } from "react-native";
import { act, screen } from "@testing-library/react-native";

import { SurahName } from "@/components/quran/listen/SurahName";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";
import { localizedSurahName } from "@/utils/surahName";

/** UthmanicHafs: the tallest surah name's ink, and the descent below the baseline. */
const INK_ABOVE = 0.879;
const FONT_DESCENT = 0.586;
/** The line box the font asks for when none is set. */
const FONT_BOX = 1.758;

describe("SurahName in the Quran font", () => {
  beforeEach(() => act(() => i18n.changeLanguage(AppLocale.AR)));
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  it.each(["md", "lg", "2xl"] as const)(
    "holds a name's ink at %s in less than the font's own line box",
    async (size) => {
      const name = localizedSurahName(6);
      await renderWithTheme(<SurahName name={name} size={size} />, { isRTL: true });

      const { fontSize, lineHeight } = StyleSheet.flatten(screen.getByText(name).props.style);
      // A short box is cut from its top, so the descent keeps its full depth.
      expect(lineHeight - fontSize * FONT_DESCENT).toBeGreaterThanOrEqual(fontSize * INK_ABOVE);
      expect(lineHeight).toBeLessThan(fontSize * FONT_BOX);
    }
  );
});
