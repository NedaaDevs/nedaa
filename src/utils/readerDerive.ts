import { QuranTheme, ReaderViewMode, ScrollDirection, type QuranThemeType } from "@/enums/quran";
import { PageTone, ReaderAppearance, ReadingMode } from "@/enums/quranReader";

export const derivePageTone = ({
  quranTheme,
  quranThemeOverride,
}: {
  quranTheme: QuranThemeType;
  quranThemeOverride: boolean;
}): { appearance: ReaderAppearance; tone: PageTone } => {
  if (!quranThemeOverride) return { appearance: ReaderAppearance.AUTO, tone: PageTone.NEDAA };

  switch (quranTheme) {
    case QuranTheme.NEDAA_LIGHT:
      return { appearance: ReaderAppearance.LIGHT, tone: PageTone.NEDAA };
    case QuranTheme.LIGHT:
      return { appearance: ReaderAppearance.LIGHT, tone: PageTone.WHITE };
    case QuranTheme.SEPIA:
      return { appearance: ReaderAppearance.LIGHT, tone: PageTone.SEPIA };
    case QuranTheme.DARK:
    case QuranTheme.NEDAA_DARK:
      return { appearance: ReaderAppearance.DARK, tone: PageTone.NEDAA };
  }
};

const readingModeByDirection: Record<ScrollDirection, ReadingMode> = {
  [ScrollDirection.HORIZONTAL]: ReadingMode.PAGES,
  [ScrollDirection.VERTICAL]: ReadingMode.CONTINUOUS,
};

export const deriveReadingMode = ({
  readerMode,
  scrollDirection,
}: {
  readerMode: ReaderViewMode;
  scrollDirection: ScrollDirection;
}): ReadingMode => {
  switch (readerMode) {
    case ReaderViewMode.TEXT:
      return ReadingMode.TEXT;
    case ReaderViewMode.MADINAH:
      return readingModeByDirection[scrollDirection];
  }
};

const legacyThemeByTone: Record<PageTone, QuranThemeType> = {
  [PageTone.NEDAA]: QuranTheme.NEDAA_LIGHT,
  [PageTone.WHITE]: QuranTheme.LIGHT,
  [PageTone.SEPIA]: QuranTheme.SEPIA,
};

export const legacyThemeForTone = (tone: PageTone): QuranThemeType => legacyThemeByTone[tone];
