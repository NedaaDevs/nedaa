import { StyleSheet, processColor } from "react-native";
import { render, screen } from "@testing-library/react-native";

import AyahShareCard, { AYAH_SHARE_PART } from "@/components/quran/AyahShareCard";
import { QURAN_TEXT_FONT, QURAN_THEME_COLORS } from "@/constants/Quran";
import { MushafVersion, QuranTheme, type QuranThemeType } from "@/enums/quran";
import { ThemeProvider } from "@/test-helpers/theme";
import { quietInk } from "@/utils/shareCard";

jest.mock("@/components/quran/AyahImage", () => ({ __esModule: true, default: () => null }));

const HIDDEN = { includeHiddenElements: true } as const;
const TAGLINE = "Shared with Nedaa";

const show = (includeLogo: boolean, quranTheme: QuranThemeType = QuranTheme.SEPIA) =>
  render(
    <ThemeProvider>
      <AyahShareCard
        version={MushafVersion.V1}
        page={1}
        surah={1}
        ayah={1}
        quranTheme={quranTheme}
        includeLogo={includeLogo}
        text="بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ١"
        surahName="Al-Fatihah"
        ayahRef="1"
        width={320}
      />
    </ThemeProvider>
  );

const styleOf = (id: string) => StyleSheet.flatten(screen.getByTestId(id, HIDDEN).props.style);

describe("AyahShareCard", () => {
  it("prints the mark and the brand line under the verse when on", async () => {
    await show(true);
    expect(screen.getByTestId(AYAH_SHARE_PART.MARK, HIDDEN)).toBeTruthy();
    expect(screen.getByText(TAGLINE, HIDDEN)).toBeTruthy();
  });

  it("prints neither when off", async () => {
    await show(false);
    expect(screen.queryByTestId(AYAH_SHARE_PART.BRAND, HIDDEN)).toBeNull();
    expect(screen.queryByText(TAGLINE, HIDDEN)).toBeNull();
  });

  it("leaves the brand line out of what the screen reader hears", async () => {
    await show(true);
    expect(screen.queryByTestId(AYAH_SHARE_PART.BRAND)).toBeNull();
  });

  it.each([QuranTheme.LIGHT, QuranTheme.NEDAA_DARK])(
    "takes the %s paper's quiet ink, untracked, out of the Quran face",
    async (theme) => {
      await show(true, theme);
      const c = QURAN_THEME_COLORS[theme];
      const quiet = quietInk(c.pageNumberColor, c.textTint ?? c.headerColor, c.innerBackground);
      const tagline = styleOf(AYAH_SHARE_PART.TAGLINE);
      expect(tagline.color).toBe(quiet);
      expect(tagline.letterSpacing ?? 0).toBe(0);
      expect(tagline.textTransform).toBeUndefined();
      expect(tagline.fontFamily).not.toBe(QURAN_TEXT_FONT);
      expect(screen.getByTestId(AYAH_SHARE_PART.MARK, HIDDEN).props.fill).toMatchObject({
        payload: processColor(quiet),
      });
    }
  );

  it("keeps the image's type at its own size, whatever the reader's text size", async () => {
    await show(true);
    expect(screen.getByTestId(AYAH_SHARE_PART.TAGLINE, HIDDEN).props.allowFontScaling).toBe(false);
  });
});
