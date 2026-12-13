import { QuranTheme, ReaderViewMode, ScrollDirection } from "@/enums/quran";
import { EngineScheme, PageTone, ReaderAppearance, ReadingMode } from "@/enums/quranReader";
import { useAppIsDark } from "@/hooks/useAppIsDark";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { legacyThemeFor } from "@/utils/engineTheme";
import { derivePageTone, deriveReadingMode, legacyThemeForTone } from "@/utils/readerDerive";

// The reader's page and reading settings: 2.x values are read as saved, and a
// choice is written where today's reader reads it, so both readers agree.
export const useReaderPage = () => {
  const quranTheme = useQuranStore((s) => s.quranTheme);
  const quranThemeOverride = useQuranStore((s) => s.quranThemeOverride);
  const readerMode = useQuranStore((s) => s.readerMode);
  const scrollDirection = useQuranStore((s) => s.scrollDirection);
  const pickedTone = useQuranReaderStore((s) => s.pageTone);
  const appIsDark = useAppIsDark();

  const derived = derivePageTone({ quranTheme, quranThemeOverride });
  const { appearance } = derived;
  // Light reads the saved theme, which today's reader can also change; Auto
  // and Dark use the pick, which Dark holds for its return to light.
  const tone = appearance === ReaderAppearance.LIGHT ? derived.tone : (pickedTone ?? derived.tone);
  const dark =
    appearance === ReaderAppearance.AUTO ? appIsDark : appearance === ReaderAppearance.DARK;
  const scheme = dark ? EngineScheme.DARK : EngineScheme.LIGHT;
  // What the new reader paints, page and text alike: Night in dark.
  const theme = legacyThemeFor({ tone, scheme });
  const readingMode = deriveReadingMode({ readerMode, scrollDirection });

  const setAppearance = (next: ReaderAppearance) => {
    // The colour on show is kept, so Auto and a return to Light find it.
    useQuranReaderStore.getState().setPageTone(tone);
    const store = useQuranStore.getState();
    if (next === ReaderAppearance.AUTO) store.setQuranThemeAuto();
    else if (next === ReaderAppearance.DARK) store.setQuranTheme(QuranTheme.NEDAA_DARK);
    else store.setQuranTheme(legacyThemeForTone(tone));
  };

  // In Dark the page stays Night; the colour waits for Light.
  const setTone = (next: PageTone) => {
    useQuranReaderStore.getState().setPageTone(next);
    if (appearance === ReaderAppearance.LIGHT) {
      useQuranStore.getState().setQuranTheme(legacyThemeForTone(next));
    }
  };

  const setReadingMode = (next: ReadingMode) => {
    const store = useQuranStore.getState();
    if (next === ReadingMode.TEXT) return store.setReaderMode(ReaderViewMode.TEXT);
    store.setReaderMode(ReaderViewMode.MADINAH);
    // Pages keeps the scroll direction today's reader saved.
    if (next === ReadingMode.CONTINUOUS) store.setScrollDirection(ScrollDirection.VERTICAL);
  };

  return {
    appearance,
    tone,
    dark,
    scheme,
    theme,
    readingMode,
    setAppearance,
    setTone,
    setReadingMode,
  };
};
