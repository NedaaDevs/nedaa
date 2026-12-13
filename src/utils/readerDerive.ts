import { ReaderViewMode, ScrollDirection, type QuranThemeType } from "@/enums/quran";
import { EngineScheme, PageTone, ReaderAppearance, ReadingMode } from "@/enums/quranReader";
import { engineLookFor } from "@/utils/engineTheme";

export const derivePageTone = ({
  quranTheme,
  quranThemeOverride,
}: {
  quranTheme: QuranThemeType;
  quranThemeOverride: boolean;
}): { appearance: ReaderAppearance; tone: PageTone } => {
  if (!quranThemeOverride) return { appearance: ReaderAppearance.AUTO, tone: PageTone.NEDAA };
  // The engine's own reading of a saved theme, so both name one page.
  const { tone, scheme } = engineLookFor(quranTheme);
  const appearance = scheme === EngineScheme.DARK ? ReaderAppearance.DARK : ReaderAppearance.LIGHT;
  return { appearance, tone };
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
