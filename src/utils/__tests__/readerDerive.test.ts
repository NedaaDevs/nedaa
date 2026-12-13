import { QuranTheme, ReaderViewMode, ScrollDirection, type QuranThemeType } from "@/enums/quran";
import { PageTone, ReaderAppearance, ReadingMode } from "@/enums/quranReader";
import { legacyThemeForTone } from "@/utils/engineTheme";
import { derivePageTone, deriveReadingMode } from "@/utils/readerDerive";

const legacyThemes = Object.values(QuranTheme);
const themeCases = legacyThemes.flatMap((quranTheme) =>
  [false, true].map((quranThemeOverride) => ({ quranTheme, quranThemeOverride }))
);
const readingCases = Object.values(ReaderViewMode).flatMap((readerMode) =>
  Object.values(ScrollDirection).map((scrollDirection) => ({ readerMode, scrollDirection }))
);

const expectedOverrides = {
  [QuranTheme.NEDAA_LIGHT]: { appearance: ReaderAppearance.LIGHT, tone: PageTone.NEDAA },
  [QuranTheme.LIGHT]: { appearance: ReaderAppearance.LIGHT, tone: PageTone.WHITE },
  [QuranTheme.SEPIA]: { appearance: ReaderAppearance.LIGHT, tone: PageTone.SEPIA },
  [QuranTheme.DARK]: { appearance: ReaderAppearance.DARK, tone: PageTone.NEDAA },
  [QuranTheme.NEDAA_DARK]: { appearance: ReaderAppearance.DARK, tone: PageTone.NEDAA },
} satisfies Record<QuranThemeType, { appearance: ReaderAppearance; tone: PageTone }>;

const expectedReadingModes = {
  [ReaderViewMode.MADINAH]: {
    [ScrollDirection.HORIZONTAL]: ReadingMode.PAGES,
    [ScrollDirection.VERTICAL]: ReadingMode.CONTINUOUS,
  },
  [ReaderViewMode.TEXT]: {
    [ScrollDirection.HORIZONTAL]: ReadingMode.TEXT,
    [ScrollDirection.VERTICAL]: ReadingMode.TEXT,
  },
} satisfies Record<ReaderViewMode, Record<ScrollDirection, ReadingMode>>;

const expectedLegacyThemes = {
  [PageTone.NEDAA]: QuranTheme.NEDAA_LIGHT,
  [PageTone.WHITE]: QuranTheme.LIGHT,
  [PageTone.SEPIA]: QuranTheme.SEPIA,
} satisfies Record<PageTone, QuranThemeType>;

describe("derivePageTone", () => {
  it.each(themeCases)("maps $quranTheme with override $quranThemeOverride", (legacy) => {
    const expected = legacy.quranThemeOverride
      ? expectedOverrides[legacy.quranTheme]
      : { appearance: ReaderAppearance.AUTO, tone: PageTone.NEDAA };

    expect(derivePageTone(legacy)).toEqual(expected);
  });
});

describe("deriveReadingMode", () => {
  it.each(readingCases)("maps $readerMode with $scrollDirection scrolling", (legacy) => {
    expect(deriveReadingMode(legacy)).toBe(
      expectedReadingModes[legacy.readerMode][legacy.scrollDirection]
    );
  });
});

describe("legacyThemeForTone", () => {
  it.each(Object.values(PageTone))("returns the matching legacy theme for %s", (tone) => {
    expect(legacyThemeForTone(tone)).toBe(expectedLegacyThemes[tone]);
  });

  // A light 2.x pick read as a colour is written back as the same pick.
  it.each([QuranTheme.NEDAA_LIGHT, QuranTheme.LIGHT, QuranTheme.SEPIA])(
    "writes back %s as it was read",
    (quranTheme) => {
      const { tone } = derivePageTone({ quranTheme, quranThemeOverride: true });
      expect(legacyThemeForTone(tone)).toBe(quranTheme);
    }
  );
});
