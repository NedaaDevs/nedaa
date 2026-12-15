import { act, renderHook } from "@testing-library/react-native";

import { AUTO_SCROLL_SPEED_MAX, AUTO_SCROLL_SPEED_MIN } from "@/constants/Quran";
import {
  AutoScrollSpeed,
  QuranTheme,
  ReaderViewMode,
  ScrollDirection,
  type QuranThemeType,
} from "@/enums/quran";
import { PageTone, ReaderAppearance, ReadingMode } from "@/enums/quranReader";
import { useReaderPage } from "@/hooks/useReaderPage";
import { useResolvedQuranTheme } from "@/hooks/useResolvedQuranTheme";
import { useQuranStore } from "@/stores/quran";
import { deriveAutoScrollPace, useQuranReaderStore } from "@/stores/quranReader";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
let mockAppIsDark = false;
jest.mock("@/hooks/useAppIsDark", () => ({ useAppIsDark: () => mockAppIsDark }));

// A 2.x reader's saved choices, as quran-storage holds them.
const saved2x = (patch: Partial<ReturnType<typeof useQuranStore.getState>>) =>
  useQuranStore.setState({
    quranTheme: QuranTheme.NEDAA_LIGHT,
    quranThemeOverride: false,
    readerMode: ReaderViewMode.MADINAH,
    scrollDirection: ScrollDirection.HORIZONTAL,
    ...patch,
  });

const legacy = () => {
  const { quranTheme, quranThemeOverride, readerMode, scrollDirection } = useQuranStore.getState();
  return { quranTheme, quranThemeOverride, readerMode, scrollDirection };
};

beforeEach(() => {
  mockAppIsDark = false;
  useQuranReaderStore.setState({ pageTone: null });
  saved2x({});
});

describe("the reader's page settings over 2.x values", () => {
  it("reads a 2.x Sepia pick as Light and Sepia, and writes nothing", async () => {
    saved2x({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    const before = legacy();
    const { result } = await renderHook(() => useReaderPage());

    expect(result.current).toMatchObject({
      appearance: ReaderAppearance.LIGHT,
      tone: PageTone.SEPIA,
      dark: false,
    });
    expect(legacy()).toEqual(before);
    expect(useQuranReaderStore.getState().pageTone).toBeNull();
  });

  it("reads a 2.x vertical scroll as Continuous and Text as Text", async () => {
    saved2x({ scrollDirection: ScrollDirection.VERTICAL });
    const { result, rerender } = await renderHook(() => useReaderPage());
    expect(result.current.readingMode).toBe(ReadingMode.CONTINUOUS);

    saved2x({ readerMode: ReaderViewMode.TEXT });
    await rerender({});
    expect(result.current.readingMode).toBe(ReadingMode.TEXT);
  });

  it("follows the app's scheme on Auto", async () => {
    mockAppIsDark = true;
    const { result } = await renderHook(() => useReaderPage());
    expect(result.current).toMatchObject({ appearance: ReaderAppearance.AUTO, dark: true });
  });

  it("writes White in Light as the light theme and keeps the choice made", async () => {
    saved2x({ quranTheme: QuranTheme.NEDAA_LIGHT, quranThemeOverride: true });
    const { result } = await renderHook(() => useReaderPage());

    await act(() => result.current.setTone(PageTone.WHITE));

    expect(useQuranReaderStore.getState().pageTone).toBe(PageTone.WHITE);
    expect(legacy()).toMatchObject({ quranTheme: QuranTheme.LIGHT, quranThemeOverride: true });
    expect(result.current.tone).toBe(PageTone.WHITE);
  });

  it("keeps the dark page when a colour is picked in Dark, and shows it in Light", async () => {
    saved2x({ quranTheme: QuranTheme.DARK, quranThemeOverride: true });
    const { result } = await renderHook(() => useReaderPage());

    await act(() => result.current.setTone(PageTone.SEPIA));
    expect(legacy()).toMatchObject({ quranTheme: QuranTheme.DARK, quranThemeOverride: true });
    expect(result.current.dark).toBe(true);

    await act(() => result.current.setAppearance(ReaderAppearance.LIGHT));
    expect(legacy()).toMatchObject({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    expect(result.current).toMatchObject({ tone: PageTone.SEPIA, dark: false });
  });

  it("leaves the saved theme alone on Auto, and draws Night on Dark", async () => {
    saved2x({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    const { result } = await renderHook(() => useReaderPage());

    await act(() => result.current.setAppearance(ReaderAppearance.AUTO));
    expect(legacy()).toMatchObject({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: false });

    await act(() => result.current.setAppearance(ReaderAppearance.DARK));
    expect(legacy()).toMatchObject({ quranTheme: QuranTheme.NEDAA_DARK, quranThemeOverride: true });
  });

  it("lets the saved theme decide in Light, where today's reader can change it", async () => {
    saved2x({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    useQuranReaderStore.setState({ pageTone: PageTone.WHITE });
    const { result } = await renderHook(() => useReaderPage());
    expect(result.current.tone).toBe(PageTone.SEPIA);
  });

  it("uses the colour picked on Auto", async () => {
    useQuranReaderStore.setState({ pageTone: PageTone.WHITE });
    const { result } = await renderHook(() => useReaderPage());
    expect(result.current.tone).toBe(PageTone.WHITE);
  });

  // 2.x values before the press: Text keeps the direction it was saved with.
  const FROM = [
    ["Pages", ReaderViewMode.MADINAH, ScrollDirection.HORIZONTAL],
    ["Continuous", ReaderViewMode.MADINAH, ScrollDirection.VERTICAL],
    ["Text over pages", ReaderViewMode.TEXT, ScrollDirection.HORIZONTAL],
    ["Text over continuous", ReaderViewMode.TEXT, ScrollDirection.VERTICAL],
  ] as const;
  // What today's reader finds saved after each press.
  const TO = [
    [ReadingMode.PAGES, ReaderViewMode.MADINAH, ScrollDirection.HORIZONTAL],
    [ReadingMode.CONTINUOUS, ReaderViewMode.MADINAH, ScrollDirection.VERTICAL],
    [ReadingMode.TEXT, ReaderViewMode.TEXT, null],
  ] as const;

  it.each(FROM.flatMap((from) => TO.map((to) => [from[0], to[0], from, to] as const)))(
    "moves from %s to %s, saved where today's reader reads it",
    async (_from, _to, [, readerMode, scrollDirection], [next, savedMode, savedDirection]) => {
      saved2x({ readerMode, scrollDirection });
      const { result } = await renderHook(() => useReaderPage());

      await act(() => result.current.setReadingMode(next));

      expect(result.current.readingMode).toBe(next);
      expect(legacy()).toMatchObject({
        readerMode: savedMode,
        // Text leaves the saved direction for the way back.
        scrollDirection: savedDirection ?? scrollDirection,
      });
    }
  );
});

// What each reader paints: the new reader's theme, and today's resolved one.
const useBothReaders = () => {
  const page = useReaderPage();
  return { page, shown: { now: page.theme, today: useResolvedQuranTheme() } };
};

// The old settings sheet, writing the theme under the new reader.
const oldSheet = {
  pick: (theme: QuranThemeType) => act(() => useQuranStore.getState().setQuranTheme(theme)),
  auto: () => act(() => useQuranStore.getState().setQuranThemeAuto()),
};

describe("the page colour across Appearance changes", () => {
  it("brings a 2.x Sepia back after Dark", async () => {
    saved2x({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    const { result } = await renderHook(useBothReaders);

    await act(() => result.current.page.setAppearance(ReaderAppearance.DARK));
    expect(result.current.shown).toEqual({
      now: QuranTheme.NEDAA_DARK,
      today: QuranTheme.NEDAA_DARK,
    });

    await act(() => result.current.page.setAppearance(ReaderAppearance.LIGHT));
    expect(result.current.shown).toEqual({ now: QuranTheme.SEPIA, today: QuranTheme.SEPIA });
  });

  it("keeps a 2.x Sepia on Auto, where today's reader shows Nedaa", async () => {
    saved2x({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    const { result } = await renderHook(useBothReaders);

    await act(() => result.current.page.setAppearance(ReaderAppearance.AUTO));
    expect(result.current.shown).toEqual({
      now: QuranTheme.SEPIA,
      today: QuranTheme.NEDAA_LIGHT,
    });

    await act(() => result.current.page.setAppearance(ReaderAppearance.LIGHT));
    expect(result.current.shown).toEqual({ now: QuranTheme.SEPIA, today: QuranTheme.SEPIA });
  });

  it("brings back the colour the old sheet set, not an older pick", async () => {
    saved2x({ quranTheme: QuranTheme.LIGHT, quranThemeOverride: true });
    useQuranReaderStore.setState({ pageTone: PageTone.WHITE });
    const { result } = await renderHook(useBothReaders);

    await oldSheet.pick(QuranTheme.SEPIA);
    expect(result.current.shown).toEqual({ now: QuranTheme.SEPIA, today: QuranTheme.SEPIA });

    await act(() => result.current.page.setAppearance(ReaderAppearance.DARK));
    await act(() => result.current.page.setAppearance(ReaderAppearance.LIGHT));
    expect(result.current.shown).toEqual({ now: QuranTheme.SEPIA, today: QuranTheme.SEPIA });
  });

  it("takes a light colour the old sheet sets while the page is dark", async () => {
    saved2x({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    const { result } = await renderHook(useBothReaders);
    await act(() => result.current.page.setAppearance(ReaderAppearance.DARK));

    await oldSheet.pick(QuranTheme.LIGHT);
    expect(result.current.shown).toEqual({ now: QuranTheme.LIGHT, today: QuranTheme.LIGHT });

    await act(() => result.current.page.setAppearance(ReaderAppearance.DARK));
    await act(() => result.current.page.setAppearance(ReaderAppearance.LIGHT));
    expect(result.current.shown).toEqual({ now: QuranTheme.LIGHT, today: QuranTheme.LIGHT });
  });

  it("shows the last colour kept when the old sheet turns Auto on", async () => {
    saved2x({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
    const { result } = await renderHook(useBothReaders);

    await oldSheet.auto();
    expect(result.current.shown).toEqual({
      now: QuranTheme.NEDAA_LIGHT,
      today: QuranTheme.NEDAA_LIGHT,
    });

    await act(() => result.current.page.setAppearance(ReaderAppearance.LIGHT));
    expect(result.current.shown).toEqual({
      now: QuranTheme.NEDAA_LIGHT,
      today: QuranTheme.NEDAA_LIGHT,
    });
  });

  it("draws Night in dark on both readers, from Auto and from Dark", async () => {
    mockAppIsDark = true;
    useQuranReaderStore.setState({ pageTone: PageTone.SEPIA });
    const { result } = await renderHook(useBothReaders);
    expect(result.current.shown).toEqual({
      now: QuranTheme.NEDAA_DARK,
      today: QuranTheme.NEDAA_DARK,
    });

    await act(() => result.current.page.setAppearance(ReaderAppearance.DARK));
    expect(result.current.shown).toEqual({
      now: QuranTheme.NEDAA_DARK,
      today: QuranTheme.NEDAA_DARK,
    });

    mockAppIsDark = false;
    await act(() => result.current.page.setAppearance(ReaderAppearance.AUTO));
    expect(result.current.shown).toEqual({
      now: QuranTheme.SEPIA,
      today: QuranTheme.NEDAA_LIGHT,
    });
  });
});

describe("auto-scroll pace", () => {
  const speeds = Array.from(
    { length: AUTO_SCROLL_SPEED_MAX - AUTO_SCROLL_SPEED_MIN + 1 },
    (_, i) => AUTO_SCROLL_SPEED_MIN + i
  );

  it.each(speeds)("groups the saved speed of %i points per second", (speed) => {
    const pace =
      speed <= 9
        ? AutoScrollSpeed.SLOW
        : speed <= 18
          ? AutoScrollSpeed.MEDIUM
          : AutoScrollSpeed.FAST;
    expect(deriveAutoScrollPace(speed)).toBe(pace);
  });
});
