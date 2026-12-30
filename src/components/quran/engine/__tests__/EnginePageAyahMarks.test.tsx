import {
  act,
  configure,
  fireEvent,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import type { Dress } from "@quran.ws/qvp-react-native";
import { cloneElement, useState } from "react";
import { Animated, PixelRatio, Platform, processColor } from "react-native";

import { BOOKMARK_RIBBON_TAB } from "@/components/quran/BookmarkRibbonTab";
import { MUTASHABIHAT_DOT_ID } from "@/components/quran/MutashabihatDot";
import {
  ENGINE_AYAH_MARKS,
  ENGINE_BOOKMARK_WASH,
  ENGINE_MARK_LINE,
} from "@/components/quran/engine/EngineAyahMarks";
import EnginePage, { ENGINE_PAGE_READER } from "@/components/quran/engine/EnginePage";
import { MUTASHABIHAT_DOT, QURAN_THEME_COLORS } from "@/constants/Quran";
import { TAJWEED_BODY_PART, TAJWEED_FAMILY, type TajweedEntry } from "@/constants/tajweedFamilies";
import { MADINAH_KABIR_CROWN } from "@/utils/engineDress";
import {
  PageTextSizeContext,
  usePageTextSize,
} from "@/components/quran/engine/PageTextSizeContext";
import { pageBookmarksLabel, usePageBookmarks } from "@/components/quran/engine/usePageBookmarks";
import { pageTapId } from "@/components/quran/engine/usePageTap";
import { BookmarkColor, MushafVersion } from "@/enums/quran";
import { EngineScheme, PageSide, PageTone } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import * as engineAtlas from "@/services/quran-engine/engineAtlas";
import { useEngineDevAids } from "@/stores/engineDevAids";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { useBookmarkStore, type Bookmark } from "@/stores/quranBookmarks";
import { touchPage } from "@/test-helpers/ayahPress";
import { touchTap } from "@/test-helpers/pageTap";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { engineThemeFor, legacyThemeFor } from "@/utils/engineTheme";
import { PAGE_TAP_PART } from "@/utils/readerGestures";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
let mockStill = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockStill }));
let mockData: { dataVersion: string | null } = { dataVersion: null };
const mockListeners = new Set<() => void>();
const mockWarn = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({
      d: jest.fn(),
      i: jest.fn(),
      w: (...args: unknown[]) => mockWarn(...args),
      e: jest.fn(),
    }),
  },
}));
let mockHasTajweed = false;
let mockLettersUri: string | undefined;
let mockEntries: TajweedEntry[] = [];
const mockSimilar = jest.fn(async (_ayahs: unknown): Promise<Set<string>> => new Set());
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getMutashabihatKeysForAyahs: (ayahs: unknown) => mockSimilar(ayahs) },
}));
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    lettersUri: () => mockLettersUri,
    hasTajweed: () => mockHasTajweed,
    snapshot: () => mockData,
    subscribe: (listener: () => void) => {
      mockListeners.add(listener);
      return () => mockListeners.delete(listener);
    },
    tajweedEntries: () => mockEntries,
  },
}));

// The marks layer is hidden from screen readers; the queries still reach it.
configure({ defaultIncludeHiddenElements: true });

const look = { tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT };
const WIDTH = 430;

// Page 50 holds 3:1 to 3:9 and page 51 holds 3:10 to 3:15 in the fixture atlas.
const enginePage = (
  page: number,
  dress: Dress | null = null,
  side: PageSide = PageSide.SINGLE,
  onTap?: () => void
) => (
  <EnginePage
    key={page}
    page={page}
    pageUri={`file:///doc/quran/engine/v0.7.0/0${page}.qvp`}
    wordsUri={`file:///doc/quran/engine/v0.7.0/0${page}.words.json`}
    colors={engineThemeFor(look)}
    dress={dress}
    version={MushafVersion.V4}
    scheme={look.scheme}
    tone={look.tone}
    box={{ w: WIDTH, h: 766 }}
    fill={{ fillHeight: true }}
    side={side}
    onTap={onTap}
  />
);

const mark = (surah: number, ayah: number, cy: number) => ({
  decoration: 0,
  surah,
  ayah,
  line: 1,
  cx: 40,
  cy,
  r: 10,
  ornamentPath: 0,
  numeralPath: 1,
});

// The engine's fit: marks arrive in engine px, word bounds in view units.
const FIT = { fitScale: 0.9, fitX: 12, fitY: 4 };
const viewY = (px: number) => FIT.fitY + FIT.fitScale * px;

// The column's right edge, in view units.
let columnEdge = 400;
// The lines' left edge, past their last words, in view units.
let lineLeft = 30;

beforeEach(() => {
  mockHasTajweed = false;
  mockLettersUri = undefined;
  mockEntries = [];
  useQuranReaderStore.setState({ tajweedColours: null });
  resetQvpApi();
  mockWarn.mockReset();
  columnEdge = 400;
  lineLeft = 30;
  qvpApi.ayahMarksView.mockResolvedValue([mark(3, 5, 200), mark(3, 6, 260), mark(3, 12, 120)]);
  qvpApi.currentLayout.mockResolvedValue(FIT);
  qvpApi.lines.mockResolvedValue([{ index: 0, isHeader: false, firstWord: 0, nWords: 3 }]);
  qvpApi.wordBoundsView.mockImplementation(async () => ({
    x0: lineLeft,
    y0: 0,
    x1: columnEdge,
    y1: 20,
  }));
  useBookmarkStore.setState({ bookmarks: [] });
  useEngineDevAids.setState({ markLines: false });
  mockStill = false;
  mockData = { dataVersion: null };
  mockSimilar.mockReset().mockResolvedValue(new Set());
  useQuranStore.setState({ showMutashabihatMarkers: false });
});

const reader = (page: number) => screen.getAllByTestId(ENGINE_PAGE_READER)[page];

// The tab's box, read back from its outline's first three commands.
const tabBox = (d: string) => {
  const [x, y, right, foot] = (d.match(/^M([-\d.e]+) ([-\d.e]+)H([-\d.e]+)V([-\d.e]+)/) ?? [])
    .slice(1)
    .map(Number);
  return { x, y, w: right - x, h: foot - y };
};
const tabOf = (node: { props: Record<string, unknown> }) => tabBox(String(node.props.d));

describe("EnginePage bookmarks", () => {
  it("marks a bookmarked ayah with a wash in its medallion and a tab at its line", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));

    const tab = tabOf(await screen.findByTestId(BOOKMARK_RIBBON_TAB));
    expect(tab.x).toBeGreaterThan(columnEdge);
    expect(tab.y + tab.h / 2).toBeCloseTo(viewY(200));
    const wash = screen.getByTestId(ENGINE_BOOKMARK_WASH).props;
    expect(wash.cy).toBeCloseTo(viewY(200));
    expect(wash.cx).toBeCloseTo(FIT.fitX + FIT.fitScale * 40);
    expect(wash.r).toBeCloseTo(9 * 0.86);
    // Fill and opacity paint #9E3B4E3d, the wash the contrast test reads.
    expect(wash.fill).toEqual({ type: 0, payload: processColor("#9E3B4E") });
    expect(Math.round(wash.fillOpacity * 255)).toBe(0x3d);
    expect(reader(0).props.accessibilityLabel).toContain("Bookmark on ayah 5");
  });

  it("hangs a left spread page's tab in its left margin, off the spine", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50, null, PageSide.LEFT));

    const tab = tabOf(await screen.findByTestId(BOOKMARK_RIBBON_TAB));
    expect(tab.x).toBeGreaterThan(0);
    expect(tab.x + tab.w).toBeLessThan(30);
  });

  it("keeps a left page's tab clear of a medallion that ends a line", async () => {
    lineLeft = 200;
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50, null, PageSide.LEFT));

    const tab = tabOf(await screen.findByTestId(BOOKMARK_RIBBON_TAB));
    const medallionLeft = FIT.fitX + FIT.fitScale * 40 - 9;
    expect(tab.x + tab.w).toBeLessThan(medallionLeft);
  });

  it("takes Android's engine px to dp", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    jest.spyOn(PixelRatio, "get").mockReturnValue(2.625);
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));

    const tab = tabOf(await screen.findByTestId(BOOKMARK_RIBBON_TAB));
    expect(tab.y + tab.h / 2).toBeCloseTo(viewY(200) / 2.625);
    jest.restoreAllMocks();
  });

  it("names the page's bookmarked ayahs in reading order in one sentence", async () => {
    useBookmarkStore.getState().setBookmark(3, 9, 50, BookmarkColor.PINE);
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));
    await screen.findAllByTestId(BOOKMARK_RIBBON_TAB);
    expect(reader(0).props.accessibilityLabel).toMatch(/\. Bookmarks on ayahs 5 and 9$/);
  });

  it("reads the marks again when the dress changes", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    const { rerender } = await renderWithTheme(enginePage(50));
    await screen.findByTestId(BOOKMARK_RIBBON_TAB);
    const reads = qvpApi.ayahMarksView.mock.calls.length;

    await rerender(enginePage(50, { ornaments: 0, ayahMarkScale: 1.2 }));
    await waitFor(() => expect(qvpApi.ayahMarksView.mock.calls.length).toBeGreaterThan(reads));
  });

  it("logs a failed mark read and draws no marks", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    qvpApi.ayahMarksView.mockRejectedValue(new Error("view gone"));
    await renderWithTheme(enginePage(50));
    await waitFor(() =>
      expect(mockWarn).toHaveBeenCalledWith("Marks", expect.stringContaining("view gone"))
    );
    expect(screen.queryByTestId(ENGINE_BOOKMARK_WASH)).toBeNull();
  });

  it("leaves a page with no bookmark bare", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(51));

    await waitFor(() => expect(qvpApi.divisions).toHaveBeenCalled());
    expect(screen.queryByTestId(BOOKMARK_RIBBON_TAB)).toBeNull();
    expect(qvpApi.ayahMarksView).not.toHaveBeenCalled();
    expect(reader(0).props.accessibilityLabel).not.toContain("Bookmark");
  });

  it("shows each page of a spread its own bookmarks", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(
      <>
        {enginePage(50)}
        {enginePage(51)}
      </>
    );

    await waitFor(() => expect(screen.getAllByTestId(BOOKMARK_RIBBON_TAB)).toHaveLength(1));
    expect(within(reader(0)).getByTestId(BOOKMARK_RIBBON_TAB)).toBeTruthy();
    expect(within(reader(1)).queryByTestId(BOOKMARK_RIBBON_TAB)).toBeNull();

    await act(async () => useBookmarkStore.getState().setBookmark(3, 12, 51, BookmarkColor.PINE));
    await waitFor(() => expect(within(reader(1)).getByTestId(BOOKMARK_RIBBON_TAB)).toBeTruthy());
    expect(within(reader(0)).getAllByTestId(BOOKMARK_RIBBON_TAB)).toHaveLength(1);
  });

  it("fades the marks out while zoomed and back in place at zoom 1", async () => {
    const timing = jest.spyOn(Animated, "timing");
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));
    const at = (await screen.findByTestId(BOOKMARK_RIBBON_TAB)).props.d;
    const view = screen.getByTestId("qvp-page-view");
    const lastFade = () => timing.mock.calls[timing.mock.calls.length - 1][1];

    await act(async () => view.props.onZoomChanged({ mode: "stepped", step: 1, zoom: 2 }));
    expect(lastFade()).toEqual(expect.objectContaining({ toValue: 0, useNativeDriver: true }));
    expect(lastFade().duration).toBeGreaterThan(0);
    expect(screen.getByTestId(BOOKMARK_RIBBON_TAB)).toBeTruthy();

    await act(async () => view.props.onZoomChanged({ mode: "stepped", step: 0, zoom: 1 }));
    expect(lastFade()).toEqual(expect.objectContaining({ toValue: 1 }));
    expect(screen.getByTestId(BOOKMARK_RIBBON_TAB).props.d).toBe(at);
    timing.mockRestore();
  });

  it("takes the text size from the page under the fingers, current or not", async () => {
    const sizes: number[] = [];
    const Pages = () => {
      const [step, setStep] = useState(0);
      const size = usePageTextSize(
        step,
        50,
        (_, next) => {
          sizes.push(next);
          setStep(next);
        },
        async () => 0
      );
      return (
        <PageTextSizeContext value={size}>
          {cloneElement(enginePage(50), { active: true })}
          {cloneElement(enginePage(51), { active: false })}
        </PageTextSizeContext>
      );
    };
    await renderWithTheme(<Pages />);
    const zoomed = (at: number, step: number) =>
      act(async () =>
        screen
          .getAllByTestId("qvp-page-view")
          [at].props.onZoomChanged({ mode: "stepped", step, zoom: 1.4 })
      );
    await touchPage(51);
    await zoomed(1, 1);
    await zoomed(1, 2);
    // The other page tells of the first step only now.
    await zoomed(0, 1);
    expect(sizes).toEqual([1, 2]);
  });

  it("asks for the word between two fingers as the second lands", async () => {
    const size = { step: 1, touch: jest.fn(), report: jest.fn(), anchorOn: () => null };
    await renderWithTheme(
      <PageTextSizeContext value={{ ...size, dropAnchor: jest.fn() }}>
        {enginePage(50)}
      </PageTextSizeContext>
    );
    await touchPage(50, [
      { x: 100, y: 200, absoluteY: 260 },
      { x: 200, y: 400, absoluteY: 460 },
    ]);
    expect(size.touch).toHaveBeenCalledTimes(2);
    expect(qvpApi.hitTestView).toHaveBeenLastCalledWith(150, 300, { maxDistance: 0 });
  });

  it("keeps the marks at a zoom that settles a hair off 1", async () => {
    const timing = jest.spyOn(Animated, "timing");
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));
    await screen.findByTestId(BOOKMARK_RIBBON_TAB);
    const view = screen.getByTestId("qvp-page-view");

    await act(async () => view.props.onZoomChanged({ mode: "stepped", step: 0, zoom: 1.004 }));
    expect(timing.mock.calls.some(([, c]) => c.toValue === 0)).toBe(false);
    timing.mockRestore();
  });

  it("switches the marks without a fade under Reduce Motion", async () => {
    mockStill = true;
    const timing = jest.spyOn(Animated, "timing");
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));
    await screen.findByTestId(BOOKMARK_RIBBON_TAB);
    const view = screen.getByTestId("qvp-page-view");

    await act(async () => view.props.onZoomChanged({ mode: "stepped", step: 1, zoom: 2 }));
    expect(timing.mock.calls[timing.mock.calls.length - 1][1]).toEqual(
      expect.objectContaining({ toValue: 0, duration: 0 })
    );
    timing.mockRestore();
  });

  it("keeps the wash and drops the tab where the margin is too narrow", async () => {
    columnEdge = WIDTH - 2;
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));

    expect(await screen.findByTestId(ENGINE_BOOKMARK_WASH)).toBeTruthy();
    expect(screen.queryByTestId(BOOKMARK_RIBBON_TAB)).toBeNull();
  });

  it("logs a dropped tab once, however often the page reads its marks", async () => {
    columnEdge = WIDTH - 2;
    useBookmarkStore.getState().setBookmark(3, 6, 50, BookmarkColor.GARNET);
    const dropped = () =>
      mockWarn.mock.calls.filter(([tag, text]) => tag === "Marks" && String(text).includes("3:6"));
    const { rerender } = await renderWithTheme(enginePage(50));
    await waitFor(() => expect(dropped()).toHaveLength(1));

    const reads = qvpApi.ayahMarksView.mock.calls.length;
    await rerender(enginePage(50, { ornaments: 0, ayahMarkScale: 1.2 }));
    await waitFor(() => expect(qvpApi.ayahMarksView.mock.calls.length).toBeGreaterThan(reads));
    await screen.findByTestId(ENGINE_BOOKMARK_WASH);
    expect(dropped()).toHaveLength(1);
    expect(dropped()[0][1]).toContain("no room");
  });

  it("does not take the page's touches", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));
    await screen.findByTestId(BOOKMARK_RIBBON_TAB);
    expect(screen.getByTestId(ENGINE_AYAH_MARKS)).toHaveProp("pointerEvents", "none");
  });

  // The layer takes no touch: one on a tab or a dot is the page's, below it.
  it("toggles the bars once from a tap on a bookmark tab or a similar-verse dot", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    useQuranStore.setState({ showMutashabihatMarkers: true });
    mockSimilar.mockResolvedValue(new Set(["3:6"]));
    const onTap = jest.fn();
    await renderWithTheme(enginePage(50, null, PageSide.SINGLE, onTap));
    const marks = [
      await screen.findByTestId(BOOKMARK_RIBBON_TAB),
      await screen.findByTestId(MUTASHABIHAT_DOT_ID),
    ];
    const body = pageTapId(50, PAGE_TAP_PART.BODY);
    expect(within(screen.getByTestId(body)).queryByTestId(ENGINE_AYAH_MARKS)).toBeNull();
    for (const at of marks) {
      fireEvent(at, "touchStart", { nativeEvent: { touches: [{}], timestamp: 1_000 } });
      fireEvent(at, "touchEnd", { nativeEvent: { touches: [], timestamp: 1_001 } });
    }
    expect(onTap).not.toHaveBeenCalled();
    await touchTap(body);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("hides the marks from screen readers", async () => {
    useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET);
    await renderWithTheme(enginePage(50));
    await screen.findByTestId(BOOKMARK_RIBBON_TAB);
    const layer = screen.getByTestId(ENGINE_AYAH_MARKS);
    expect(layer).toHaveProp("accessibilityElementsHidden", true);
    expect(layer).toHaveProp("importantForAccessibility", "no-hide-descendants");
  });

  it("draws a line at every mark when the developer aid is on", async () => {
    useEngineDevAids.setState({ markLines: true });
    await renderWithTheme(enginePage(50));
    await waitFor(() => expect(screen.getAllByTestId(ENGINE_MARK_LINE)).toHaveLength(3));
    const line = screen.getAllByTestId(ENGINE_MARK_LINE)[0].props;
    expect(line).toMatchObject({ x1: 0, x2: "100%", strokeWidth: 1 });
    expect(line.y1).toBeCloseTo(viewY(200));
    expect(line.y2).toBeCloseTo(viewY(200));
  });
});

describe("pageBookmarksLabel", () => {
  const mark = (surah: number, ayah: number): Bookmark => ({
    surah,
    ayah,
    page: 1,
    color: BookmarkColor.GARNET,
    createdAt: 0,
  });
  const two = [mark(2, 5), mark(1, 5)];

  afterEach(() => i18n.changeLanguage("en"));

  it("names each ayah's surah when the page's bookmarks span two", () => {
    expect(pageBookmarksLabel(two, i18n.t)).toBe(
      "Bookmarks on ayah 5 of Surah Al-Fatihah and ayah 5 of Surah Al-Baqarah"
    );
  });

  it("names the surahs in Arabic with the dual", async () => {
    await i18n.changeLanguage("ar");
    expect(pageBookmarksLabel(two, i18n.t)).toBe(
      "فاصلان عند الآية ٥ من سورة الفاتحة والآية ٥ من سورة البقرة"
    );
  });

  it("keeps the short form while every bookmark is in one surah", () => {
    expect(pageBookmarksLabel([mark(2, 7), mark(2, 5)], i18n.t)).toBe("Bookmarks on ayahs 5 and 7");
  });
});

describe("EnginePage similar-verse dots", () => {
  it("logs a failed read and draws no dots", async () => {
    useQuranStore.setState({ showMutashabihatMarkers: true });
    mockSimilar.mockRejectedValue(new Error("db closed"));
    await renderWithTheme(enginePage(50));
    await waitFor(() =>
      expect(mockWarn).toHaveBeenCalledWith("Mutashabihat", expect.stringContaining("db closed"))
    );
    expect(screen.queryByTestId(MUTASHABIHAT_DOT_ID)).toBeNull();
  });

  it("draws none and asks nothing while the setting is off", async () => {
    mockSimilar.mockResolvedValue(new Set(["3:6"]));
    await renderWithTheme(enginePage(50));
    await waitFor(() => expect(qvpApi.divisions).toHaveBeenCalled());
    expect(mockSimilar).not.toHaveBeenCalled();
    expect(screen.queryByTestId(MUTASHABIHAT_DOT_ID)).toBeNull();
  });

  it("dots each similar ayah the dot's gap above its medallion's crown", async () => {
    useQuranStore.setState({ showMutashabihatMarkers: true });
    mockSimilar.mockResolvedValue(new Set(["3:6"]));
    await renderWithTheme(enginePage(50));

    const dot = (await screen.findByTestId(MUTASHABIHAT_DOT_ID)).props;
    expect(screen.getAllByTestId(MUTASHABIHAT_DOT_ID)).toHaveLength(1);
    expect(dot.cx).toBeCloseTo(FIT.fitX + FIT.fitScale * 40);
    const inkTop = viewY(260) - 9 - 9 * MADINAH_KABIR_CROWN;
    expect(dot.cy).toBeCloseTo(inkTop - MUTASHABIHAT_DOT.gap - MUTASHABIHAT_DOT.size / 2);
    expect(dot.r).toBe(2.5);
    const asked = mockSimilar.mock.calls[0][0];
    expect(asked).toEqual(engineAtlas.getEnginePageIndex()?.ayahsOn(50));
  });

  const dotFill = async () => (await screen.findByTestId(MUTASHABIHAT_DOT_ID)).props.fill;
  const paint = (hex: string) => ({ type: 0, payload: processColor(hex) });
  const MARKER_INK = QURAN_THEME_COLORS[legacyThemeFor(look)].markerColor;
  const BODY_INK = engineThemeFor(look).defaultInk;
  // Each row reads its own layer, so no row meets another's placed rules.
  const similarOn50 = (tajweed: boolean, layer?: string) => {
    mockData = { dataVersion: "v0.7.0" };
    mockHasTajweed = tajweed;
    mockLettersUri = layer && `file:///letters/${layer}/050.qvl`;
    mockEntries = [["3:6:1", 0, TAJWEED_BODY_PART, TAJWEED_FAMILY.GREEN]];
    qvpApi.words.mockResolvedValue([{ index: 0, wordKey: "3:6:1" }]);
    useQuranReaderStore.setState({ tajweedColours: tajweed });
    useQuranStore.setState({ showMutashabihatMarkers: true });
    mockSimilar.mockResolvedValue(new Set(["3:6"]));
  };

  it("keeps the marker ink with tajweed colours off", async () => {
    similarOn50(false, "off");
    await renderWithTheme(enginePage(50));
    expect(await dotFill()).toEqual(paint(MARKER_INK));
  });

  it("takes the body ink once the page draws a rule colour", async () => {
    similarOn50(true, "drawn");
    await renderWithTheme(enginePage(50));
    await waitFor(async () => expect(await dotFill()).toEqual(paint(BODY_INK)));
  });

  it("keeps the marker ink when the page has no letter layer", async () => {
    similarOn50(true);
    await renderWithTheme(enginePage(50));
    await waitFor(() => expect(qvpApi.divisions).toHaveBeenCalled());
    expect(await dotFill()).toEqual(paint(MARKER_INK));
  });

  it("keeps the marker ink when the engine refuses the letter layer", async () => {
    similarOn50(true, "refused");
    qvpApi.hasLetters.mockResolvedValue(false);
    qvpApi.attachLetters.mockResolvedValue(false);
    await renderWithTheme(enginePage(50));
    await waitFor(() => expect(qvpApi.attachLetters).toHaveBeenCalled());
    expect(await dotFill()).toEqual(paint(MARKER_INK));
  });

  it("keeps the marker ink while the letter layer attaches", async () => {
    similarOn50(true, "attaching");
    qvpApi.hasLetters.mockResolvedValue(false);
    qvpApi.attachLetters.mockReturnValue(new Promise<boolean>(() => undefined));
    await renderWithTheme(enginePage(50));
    await waitFor(() => expect(qvpApi.attachLetters).toHaveBeenCalled());
    expect(await dotFill()).toEqual(paint(MARKER_INK));
  });

  it("keeps the marker ink when the page has no rules", async () => {
    similarOn50(true, "empty");
    mockEntries = [];
    await renderWithTheme(enginePage(50));
    await waitFor(() => expect(screen.getByTestId("qvp-page-view").props.styles).toEqual([]));
    expect(await dotFill()).toEqual(paint(MARKER_INK));
  });

  it("asks each page of a spread for its own ayahs", async () => {
    useQuranStore.setState({ showMutashabihatMarkers: true });
    mockSimilar.mockImplementation(async (ayahs) =>
      Array.isArray(ayahs) && ayahs.some((a) => a.ayah === 12) ? new Set(["3:12"]) : new Set()
    );
    await renderWithTheme(
      <>
        {enginePage(50)}
        {enginePage(51)}
      </>
    );

    await waitFor(() => expect(within(reader(1)).getByTestId(MUTASHABIHAT_DOT_ID)).toBeTruthy());
    expect(within(reader(0)).queryByTestId(MUTASHABIHAT_DOT_ID)).toBeNull();
  });
});

describe("usePageBookmarks", () => {
  it("renders a page again only when one of its own bookmarks changes", async () => {
    let renders = 0;
    const { result } = await renderHook(() => {
      renders += 1;
      return usePageBookmarks(50);
    });
    expect(result.current).toEqual([]);
    const before = renders;

    await act(async () => useBookmarkStore.getState().setBookmark(3, 12, 51, BookmarkColor.PINE));
    expect(renders).toBe(before);

    await act(async () => useBookmarkStore.getState().setBookmark(3, 5, 50, BookmarkColor.GARNET));
    expect(renders).toBe(before + 1);
    expect(result.current.map((b) => b.ayah)).toEqual([5]);

    await act(async () => useBookmarkStore.getState().removeBookmark(3, 5));
    expect(result.current).toEqual([]);
  });
});

describe("usePageBookmarks with the atlas late", () => {
  it("places a bookmark again once the installed data brings the atlas", async () => {
    const index = engineAtlas.getEnginePageIndex();
    const atlas = jest.spyOn(engineAtlas, "getEnginePageIndex");
    atlas.mockReturnValue(null);
    // Saved on the old reader's page; the engine puts 3:5 on 50.
    useBookmarkStore.getState().setBookmark(3, 5, 49, BookmarkColor.GARNET);
    const { result } = await renderHook(() => usePageBookmarks(50));
    expect(result.current).toEqual([]);

    atlas.mockReturnValue(index);
    await act(async () => {
      mockData = { dataVersion: "v0.7.0" };
      mockListeners.forEach((l) => l());
    });
    expect(result.current.map((b) => b.ayah)).toEqual([5]);
    atlas.mockRestore();
  });
});

describe("EnginePage's top line at a larger text size", () => {
  const drawn = async (step: number) => {
    const size = {
      step,
      touch: jest.fn(),
      report: jest.fn(),
      anchorOn: () => null,
      dropAnchor: jest.fn(),
    };
    await renderWithTheme(<PageTextSizeContext value={size}>{enginePage(1)}</PageTextSizeContext>);
    return screen.getByTestId("qvp-page-view").props.padTop;
  };

  it("keeps room for a surah frame above it", async () => {
    expect(await drawn(1)).toBeGreaterThan(0);
  });

  it("keeps none on the printed page", async () => {
    expect(await drawn(0)).toBeUndefined();
  });
});
