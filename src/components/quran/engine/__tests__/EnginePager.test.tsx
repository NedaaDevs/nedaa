import { act, screen, waitFor, within } from "@testing-library/react-native";
import { useState, type ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { DEFAULTS } from "@quran.ws/qvp-react-native";
import { State } from "react-native-gesture-handler";

import {
  ENGINE_PAGE_FOOT,
  ENGINE_PAGE_TURNER,
  ENGINE_PAGE_WINDOW,
} from "@/components/quran/engine/EnginePage";
import { bodySwipeId } from "@/components/quran/engine/BodySwipe";
import { marginSwipeId } from "@/components/quran/engine/EnginePageMarginTap";
import { ENGINE_PAGE_SCROLLER } from "@/components/quran/engine/EnginePageScroller";
import EnginePager, { ENGINE_PAGER_PART } from "@/components/quran/engine/EnginePager";
import { surroundSwipeId } from "@/components/quran/engine/EnginePageSurround";
import { HideAyahsContext, type HideAyahs } from "@/components/quran/engine/hide/useHideAyahs";
import { pageTapId } from "@/components/quran/engine/usePageTap";
import { PAGE_TAP_PART } from "@/utils/readerGestures";
import { MushafVersion, SpreadPreference } from "@/enums/quran";
import { EnginePageSize, PageTone, ReaderView, RecitationFollowLevel } from "@/enums/quranReader";
import { ENGINE_BAND } from "@/constants/QuranEngine";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { useQuranReaderStore } from "@/stores/quranReader";
import { QURAN_QUEUE_KIND, QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { ayahKey } from "@/utils/quranVerse";
import type { AyahRef } from "@/utils/mushafAddress";
import { answerTimingsFetch } from "@/test-helpers/quranTimings";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { dragGesture, gestureConfig, tapGesture, touchTap } from "@/test-helpers/pageTap";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import {
  ENGINE_PAGE_ASPECT,
  ENGINE_SPREAD_GUTTER,
  enginePageBox,
  ordinaryFillSpacing,
} from "@/utils/enginePageBox";
import { engineThemeFor } from "@/utils/engineTheme";
import { juzForPage } from "@/utils/juz";
import { hideStripHeight } from "@/utils/hidePill";
import { engineReaderLayout } from "@/hooks/useEngineReaderLayout";
import { ReaderLayoutMode, resolveReaderLayout, type ReaderLayout } from "@/utils/readerSpread";
import { PAGE_A11Y_PART, pageA11yId } from "@/utils/pageA11yOrder";

const TIMED_RECITER = "word-timings";
const VERSE_RECITER = "no-timings";
const AYAH_TIMED_RECITER = "ayah-timings";
jest.mock("@/services/quran-audio/quranReciterRegistry", () => {
  const { TimingsLevel } = jest.requireActual("@/enums/quran");
  const { timedRecitation } = jest.requireActual("@/test-helpers/quranTimings");
  return {
    quranReciterRegistry: {
      getRecitationById: async (id: string) => {
        const recitation = timedRecitation(id);
        if (id === VERSE_RECITER) return { ...recitation, timings: undefined };
        if (id === AYAH_TIMED_RECITER) {
          return { ...recitation, timings: { ...recitation.timings, level: TimingsLevel.AYAH } };
        }
        return recitation;
      },
    },
  };
});
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: async () => ({ baseUrl: "https://cdn.test" }) },
}));

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
let mockInsets = NO_INSETS;
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
// A screen reader's scroller is a plain scroll view, whose lock a test can read.
let mockScreenReader = false;
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: () => mockScreenReader }));
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
// The header and the cartouche; this suite checks what each page hands them.
jest.mock("@/components/quran/PageHeader", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ surahNumber, juz }: { surahNumber: number; juz: number }) => (
      <MockText testID="page-header">{`surah ${surahNumber} juz ${juz}`}</MockText>
    ),
  };
});
jest.mock("@/components/quran/PageNumber", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ page, side }: { page: number; side: string }) => (
      <MockText testID="page-number">{`page ${page} ${side}`}</MockText>
    ),
  };
});

type PagerProps = ComponentProps<typeof EnginePager>;

const PHONE = { width: 430, height: 839 };
const IPAD_LANDSCAPE = { width: 1194, height: 810 };

const layoutOf = (frame: { width: number; height: number }) =>
  resolveReaderLayout({ ...frame, spreadPreference: SpreadPreference.AUTO });

const HIDING: HideAyahs = {
  state: { cursor: { surah: 1, ayah: 1, word: 1 } },
  hiding: true,
  shownHere: false,
  said: null,
  start: jest.fn(),
  nextWord: jest.fn(),
  nextAyah: jest.fn(),
  showAll: jest.fn(),
  setWords: jest.fn(),
  setReadFailed: jest.fn(),
  clearWords: jest.fn(),
};

// The reader holds the page; the pager asks it to turn.
const Host = ({
  start,
  onPageChange,
  frame,
  pageSize = EnginePageSize.WHOLE,
  hiding = false,
  view,
  layout = layoutOf(frame),
}: {
  start: number;
  onPageChange: (page: number) => void;
  frame: { width: number; height: number };
  pageSize?: EnginePageSize;
  hiding?: boolean;
  view?: ReaderView;
  layout?: ReaderLayout;
}) => {
  const [page, setPage] = useState(start);
  const props: PagerProps = {
    page,
    frame,
    pageSize,
    view,
    layout,
    pageUri: uri,
    wordsUri: (p) => uri(p).replace(".qvp", ".words.json"),
    colors: engineThemeFor({ tone: PageTone.NEDAA, scheme: "light" }),
    dress: null,
    version: MushafVersion.V4,
    tone: PageTone.NEDAA,
    scheme: "light",
    onPageChange: (next) => {
      setPage(next);
      onPageChange(next);
    },
  };
  return (
    <HideAyahsContext value={hiding ? HIDING : null}>
      <EnginePager {...props} />
    </HideAyahsContext>
  );
};

const uri = (page: number) => `file:///e/${String(page).padStart(3, "0")}.qvp`;

const renderPager = async (
  start: number,
  {
    frame = PHONE,
    isRTL = false,
    onPageChange = jest.fn(),
    // Tests size the whole page unless they name another.
    pageSize = EnginePageSize.WHOLE,
    hiding = false,
    readerView,
  }: {
    frame?: { width: number; height: number };
    isRTL?: boolean;
    onPageChange?: (page: number) => void;
    pageSize?: EnginePageSize;
    hiding?: boolean;
    readerView?: ReaderView;
  } = {}
) => {
  const view = await renderWithTheme(
    <Host
      start={start}
      frame={frame}
      onPageChange={onPageChange}
      pageSize={pageSize}
      hiding={hiding}
      view={readerView}
    />,
    { isRTL }
  );
  return { onPageChange, rerender: view.rerender };
};

const views = () => screen.getAllByTestId("qvp-page-view", { includeHiddenElements: true });
const pageOfView = (v: { props: Record<string, unknown> }) =>
  Number(/(\d{3})\.qvp$/.exec(String(v.props.pageUri))?.[1]);
const mounted = () =>
  views()
    .map(pageOfView)
    .sort((a, b) => a - b);
const viewOf = (page: number) => views().find((v) => pageOfView(v) === page)!;
// The pages a reader can see; the rest are hidden from touch and VoiceOver.
const shown = () =>
  screen
    .queryAllByTestId("qvp-page-view")
    .map(pageOfView)
    .sort((a, b) => a - b);

const swipe = async (page: number, pages: number) => {
  await dragGesture(bodySwipeId(page), pages * DEFAULTS.SWIPE_DISTANCE, State.END);
};

beforeEach(() => {
  resetQvpApi();
  useQuranAudioStore.getState().resetPlayback();
  useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.VERSE });
  mockScreenReader = false;
  mockInsets = NO_INSETS;
});

describe("EnginePager on a phone", () => {
  it("keeps the page and its two neighbours mounted", async () => {
    await renderPager(10);
    expect(mounted()).toEqual([9, 10, 11]);
    expect(shown()).toEqual([10]);
  });

  it("turns by the engine's page count, in reading order", async () => {
    const { onPageChange } = await renderPager(10);
    await swipe(10, 1);
    expect(onPageChange).toHaveBeenLastCalledWith(11);
    expect(mounted()).toEqual([10, 11, 12]);
    await swipe(11, -1);
    expect(onPageChange).toHaveBeenLastCalledWith(10);
  });

  // A drag on the page number band past the first or last page turns nothing.
  it.each([
    [1, -1, null],
    [1, 1, 2],
    [604, 1, null],
    [604, -1, 603],
  ])("turns page %i by %i on its number band to %p", async (page, by, to) => {
    const { onPageChange } = await renderPager(page);
    const band = marginSwipeId(page, PAGE_TAP_PART.FOOT);
    await dragGesture(band, by * DEFAULTS.SWIPE_DISTANCE, State.END);
    if (to === null) expect(onPageChange).not.toHaveBeenCalled();
    else expect(onPageChange).toHaveBeenLastCalledWith(to);
  });

  it("stops at the first and last page", async () => {
    const { onPageChange } = await renderPager(604);
    expect(mounted()).toEqual([603, 604]);
    await swipe(604, 1);
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("sizes the page view between the header and the page number", async () => {
    await renderPager(262);
    const box = enginePageBox({
      mode: ReaderLayoutMode.PHONE,
      slotWidth: PHONE.width,
      availHeight: PHONE.height,
    });
    expect(StyleSheet.flatten(viewOf(262).props.style)).toMatchObject({
      width: box.w,
      height: box.h,
    });
    const surah = getEnginePageIndex().firstAyahOn(262)?.surah;
    expect(screen.getByText(`surah ${surah} juz ${juzForPage(262)}`)).toBeTruthy();
    expect(screen.getByText("page 262 single")).toBeTruthy();
  });

  // Both views' bars float over the page, so both leave the same room.
  it.each(Object.values(ReaderView))(
    "leaves the home indicator's room once in %s",
    async (readerView) => {
      mockInsets = { ...NO_INSETS, bottom: 34 };
      await renderPager(262, { readerView });
      const box = enginePageBox({
        mode: ReaderLayoutMode.PHONE,
        slotWidth: PHONE.width,
        availHeight: PHONE.height - 34,
      });
      expect(StyleSheet.flatten(viewOf(262).props.style)).toMatchObject({
        width: box.w,
        height: box.h,
      });
    }
  );

  // No bar sits at the foot at rest, so the number band stays where it is.
  it.each(Object.values(ReaderView))("keeps the page number in place in %s", async (readerView) => {
    mockInsets = { ...NO_INSETS, bottom: 34 };
    await renderPager(262, { readerView });
    const feet = screen.getAllByTestId(ENGINE_PAGE_FOOT, { includeHiddenElements: true });
    for (const foot of feet) expect(foot).toHaveStyle({ marginTop: 0 });
  });

  it("keeps the screen reader's turner in the number band in Simple", async () => {
    mockScreenReader = true;
    await renderPager(262, { readerView: ReaderView.SIMPLE });
    const foot = screen.getAllByTestId(ENGINE_PAGE_FOOT)[0];
    const turner = within(foot).getByTestId(ENGINE_PAGE_TURNER);
    expect(foot).toHaveStyle({ marginTop: 0 });
    expect(turner).toHaveProp("accessibilityRole", "adjustable");
    expect(turner).toHaveProp("nativeID", pageA11yId(262, PAGE_A11Y_PART.TURNER));
  });

  it("fills the height on an ordinary page", async () => {
    await renderPager(262);
    expect(viewOf(262).props.fillHeight).toBe(true);
    expect(viewOf(262).props.lineSpacing).toBeUndefined();
  });

  it("gives pages 1 and 2 an ordinary page's spacing until the engine measures one", async () => {
    // The engine has not answered.
    qvpApi.layoutLineSpacingToFill.mockReturnValue(new Promise<number>(() => undefined));
    await renderPager(1);
    const box = enginePageBox({
      mode: ReaderLayoutMode.PHONE,
      slotWidth: PHONE.width,
      availHeight: PHONE.height,
    });
    for (const page of [1, 2]) {
      expect(viewOf(page).props.fillHeight).toBe(false);
      expect(viewOf(page).props.lineSpacing).toBeCloseTo(ordinaryFillSpacing(box), 5);
    }
  });

  it("takes the engine's spacing from an ordinary page for pages 1 and 2", async () => {
    qvpApi.layoutLineSpacingToFill.mockResolvedValue(1.13);
    await renderPager(2);
    await waitFor(() => expect(viewOf(1).props.lineSpacing).toBe(1.13));
    expect(viewOf(2).props.lineSpacing).toBe(1.13);
  });
});

describe("EnginePager spacing for pages 1 and 2", () => {
  const settle = (ms: number, value: number) =>
    new Promise<number>((resolve) => setTimeout(() => resolve(value), ms));

  it("takes it from the one ordinary page that measures, the first of the unit in hand", async () => {
    qvpApi.layoutLineSpacingToFill.mockImplementation(() => settle(0, 1.13));
    await renderPager(3, { frame: IPAD_LANDSCAPE });
    await waitFor(() => expect(viewOf(1).props.lineSpacing).toBe(1.13));
    expect(viewOf(2).props.lineSpacing).toBe(1.13);
    expect(qvpApi.layoutLineSpacingToFill).toHaveBeenCalledTimes(1);
  });

  it("keeps page 3 mounted to measure while page 1 is in hand", async () => {
    qvpApi.layoutLineSpacingToFill.mockResolvedValue(1.13);
    await renderPager(1);
    expect(mounted()).toEqual([1, 2, 3]);
    expect(shown()).toEqual([1]);
    await waitFor(() => expect(viewOf(1).props.lineSpacing).toBe(1.13));
  });

  it("does not measure again when the pager draws again in the same box", async () => {
    qvpApi.layoutLineSpacingToFill.mockResolvedValue(1.13);
    const { rerender } = await renderPager(10);
    await waitFor(() => expect(qvpApi.layoutLineSpacingToFill).toHaveBeenCalledTimes(1));
    // The reader draws again with a new callback; the page and its box are the same.
    await act(async () => rerender(<Host start={10} frame={PHONE} onPageChange={jest.fn()} />));
    expect(qvpApi.layoutLineSpacingToFill).toHaveBeenCalledTimes(1);
  });
});

describe("EnginePager on an iPad in landscape", () => {
  it.each([false, true])("shows the odd page on the right (RTL %s)", async (isRTL) => {
    await renderPager(42, { frame: IPAD_LANDSCAPE, isRTL });
    expect(shown()).toEqual([41, 42]);
    const row = screen.getByTestId(`${ENGINE_PAGER_PART.SPREAD}-21`);
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({
      direction: "ltr",
      flexDirection: "row-reverse",
      gap: ENGINE_SPREAD_GUTTER,
    });
    // row-reverse lays the first child at the right edge.
    expect(
      views()
        .filter((v) => shown().includes(pageOfView(v)))
        .map(pageOfView)
    ).toEqual([41, 42]);
    expect(screen.getByText("page 41 right")).toBeTruthy();
    expect(screen.getByText("page 42 left")).toBeTruthy();
  });

  it("keeps the spread and its neighbours mounted", async () => {
    await renderPager(41, { frame: IPAD_LANDSCAPE });
    expect(mounted()).toEqual([39, 40, 41, 42, 43, 44]);
  });

  it("turns a whole spread at a time", async () => {
    const { onPageChange } = await renderPager(41, { frame: IPAD_LANDSCAPE });
    await swipe(41, 1);
    expect(onPageChange).toHaveBeenLastCalledWith(43);
    expect(shown()).toEqual([43, 44]);
    await swipe(44, -1);
    expect(onPageChange).toHaveBeenLastCalledWith(41);
  });

  // LARGER fills each slot, so its pages and the gap span the screen exactly.
  it.each([EnginePageSize.WHOLE, EnginePageSize.LARGER])(
    "holds the two pages apart by the gutter, inside the screen: %s",
    async (pageSize) => {
      await renderPager(41, { frame: IPAD_LANDSCAPE, pageSize });
      // The nearest host view that holds both pages lays them out.
      const ancestors = (el: ReturnType<typeof viewOf>) => {
        const up: ReturnType<typeof viewOf>[] = [];
        for (let at = el.parent; at; at = at.parent) if (typeof at.type === "string") up.push(at);
        return up;
      };
      const above41 = ancestors(viewOf(41));
      const holder = ancestors(viewOf(42)).find((el) => above41.includes(el))!;
      // A style length the layout sets in points.
      const points = (el: ReturnType<typeof viewOf>, key: "gap" | "width"): number => {
        const value: unknown = StyleSheet.flatten(el.props.style)[key];
        if (typeof value !== "number") throw new Error(`${key} is not in points`);
        return value;
      };
      const gap = points(holder, "gap");
      expect(holder).toHaveStyle({ flexDirection: "row-reverse" });
      expect(gap).toBeGreaterThan(0);
      expect(points(viewOf(41), "width") + gap + points(viewOf(42), "width")).toBeLessThanOrEqual(
        IPAD_LANDSCAPE.width
      );
    }
  );

  it("keeps the same page when the screen turns or folds", async () => {
    const onPageChange = jest.fn();
    const { rerender } = await renderPager(42, { frame: IPAD_LANDSCAPE, onPageChange });
    await act(async () =>
      rerender(<Host start={42} frame={{ width: 810, height: 1194 }} onPageChange={onPageChange} />)
    );
    expect(shown()).toEqual([42]);
    await act(async () =>
      rerender(<Host start={42} frame={IPAD_LANDSCAPE} onPageChange={onPageChange} />)
    );
    expect(shown()).toEqual([41, 42]);
    expect(onPageChange).not.toHaveBeenCalled();
  });
});

// The open Duo's inner display turned sideways, under its status bar.
const DUO_SIDEWAYS = { width: 951, height: 645 };
const duoLayout = (twoPages: boolean) =>
  engineReaderLayout(
    { width: 951, height: 669 },
    { isPad: false, insets: { top: 24, bottom: 20, left: 0, right: 0 }, twoPages }
  );

describe("EnginePager on an open iPhone Duo held sideways", () => {
  const renderDuo = (start: number, onPageChange = jest.fn()) =>
    renderWithTheme(
      <Host
        start={start}
        frame={DUO_SIDEWAYS}
        onPageChange={onPageChange}
        layout={duoLayout(true)}
      />
    ).then(() => onPageChange);

  it("shows the odd page on the right and the even one on the left", async () => {
    await renderDuo(42);
    expect(shown()).toEqual([41, 42]);
    expect(screen.getByText("page 41 right")).toBeTruthy();
    expect(screen.getByText("page 42 left")).toBeTruthy();
  });

  it("turns a spread at a time and saves its right page", async () => {
    const onPageChange = await renderDuo(41);
    await swipe(41, 1);
    expect(onPageChange).toHaveBeenLastCalledWith(43);
    await swipe(44, -1);
    expect(onPageChange).toHaveBeenLastCalledWith(41);
  });

  it("keeps the page in hand when the reader turns back to one page", async () => {
    const onPageChange = jest.fn();
    const { rerender } = await renderWithTheme(
      <Host start={42} frame={DUO_SIDEWAYS} onPageChange={onPageChange} layout={duoLayout(true)} />
    );
    await act(async () =>
      rerender(
        <Host
          start={42}
          frame={DUO_SIDEWAYS}
          onPageChange={onPageChange}
          layout={duoLayout(false)}
        />
      )
    );
    expect(shown()).toEqual([42]);
    expect(onPageChange).not.toHaveBeenCalled();
  });
});

describe("EnginePager page size on an iPad in landscape", () => {
  const slot = Math.floor((IPAD_LANDSCAPE.width - ENGINE_SPREAD_GUTTER) / 2);
  const styleOf = (page: number) => StyleSheet.flatten(viewOf(page).props.style);
  const scrollers = () => screen.queryAllByTestId(ENGINE_PAGE_SCROLLER);
  const larger = { frame: IPAD_LANDSCAPE, pageSize: EnginePageSize.LARGER };

  it("makes each page as wide as its place when the reader chose the larger page", async () => {
    await renderPager(41, larger);
    expect(styleOf(41).width).toBe(slot);
    expect(scrollers()).toHaveLength(1);
  });

  it("keeps the whole page in view when the reader chose it", async () => {
    await renderPager(41, { frame: IPAD_LANDSCAPE, pageSize: EnginePageSize.WHOLE });
    expect(styleOf(41).width).toBeLessThan(slot);
    expect(scrollers()).toHaveLength(0);
  });

  it("draws both pages as wide as their places inside one scroller", async () => {
    await renderPager(41, larger);
    for (const page of [41, 42]) {
      expect(styleOf(page)).toMatchObject({
        width: slot,
        height: Math.ceil(slot * ENGINE_PAGE_ASPECT),
      });
    }
    expect(scrollers()).toHaveLength(1);
    expect(within(scrollers()[0]).getAllByTestId("qvp-page-view")).toHaveLength(2);
  });

  it("pins the surah and juz names above the scroller and ends each page with its number", async () => {
    await renderPager(41, larger);
    const scroller = scrollers()[0];
    expect(screen.getAllByTestId("page-header")).toHaveLength(2);
    expect(within(scroller).queryAllByTestId("page-header")).toHaveLength(0);
    expect(within(scroller).getAllByTestId("page-number")).toHaveLength(2);
  });

  it("keeps the odd page on the right", async () => {
    await renderPager(41, larger);
    expect(shown()).toEqual([41, 42]);
    const pages = within(scrollers()[0]).getAllByTestId("qvp-page-view").map(pageOfView);
    // Laid out row-reverse, pinned LTR: the first child sits at the right.
    expect(pages).toEqual([41, 42]);
    let headsRow = screen.getAllByTestId("page-header")[0];
    // The row pins its own direction; the parts inside it do not.
    while (headsRow.parent && !StyleSheet.flatten(headsRow.props.style)?.direction) {
      headsRow = headsRow.parent;
    }
    expect(StyleSheet.flatten(headsRow.props.style)).toMatchObject({
      direction: "ltr",
      flexDirection: "row-reverse",
    });
  });

  it("shows pages 1 and 2 whole and centred, without a scroller", async () => {
    await renderPager(1, larger);
    expect(shown()).toEqual([1, 2]);
    expect(screen.queryAllByTestId(ENGINE_PAGE_SCROLLER)).toHaveLength(0);
    const windows = screen.getAllByTestId(ENGINE_PAGE_WINDOW);
    expect(windows).toHaveLength(2);
    const windowHeight = StyleSheet.flatten(windows[0].props.style).height;
    expect(windowHeight).toBeLessThan(styleOf(1).height);
    // The same letter size as every other page.
    expect(styleOf(1).width).toBe(slot);
    expect(screen.getAllByTestId("page-header")).toHaveLength(2);
  });

  describe("while Hide ayahs is on", () => {
    const strip = () => screen.queryByTestId(ENGINE_PAGER_PART.STRIP);

    beforeEach(() => {
      mockInsets = { ...NO_INSETS, bottom: 20 };
    });

    it("keeps a paper strip for the pill under the scroller", async () => {
      await renderPager(41, { ...larger, hiding: true });
      expect(StyleSheet.flatten(strip()!.props.style).height).toBe(hideStripHeight(13));
      const content = within(scrollers()[0]).getAllByTestId("qvp-page-view")[0];
      let moved = content.parent;
      while (moved && StyleSheet.flatten(moved.props.style)?.paddingBottom === undefined) {
        moved = moved.parent;
      }
      expect(StyleSheet.flatten(moved!.props.style).paddingBottom).toBe(0);
    });

    it("keeps no strip under a page in view whole", async () => {
      await renderPager(41, { frame: IPAD_LANDSCAPE, hiding: true });
      expect(strip()).toBeNull();
    });

    it("scrolls to the screen's foot without Hide ayahs", async () => {
      await renderPager(41, larger);
      expect(strip()).toBeNull();
    });
  });

  it("still turns by the engine's swipe and passes a tap on", async () => {
    const { onPageChange } = await renderPager(41, larger);
    await swipe(41, 1);
    expect(onPageChange).toHaveBeenLastCalledWith(43);
  });

  it("turns by a drag on the names pinned above the scroller", async () => {
    const { onPageChange } = await renderPager(41, larger);
    await dragGesture(marginSwipeId(41, PAGE_TAP_PART.HEAD), DEFAULTS.SWIPE_DISTANCE, State.END);
    expect(onPageChange).toHaveBeenLastCalledWith(43);
  });

  it.each([EnginePageSize.WHOLE, EnginePageSize.LARGER])(
    "leaves every band's drags to the zoom while a page of the spread is zoomed (%s)",
    async (pageSize) => {
      await renderPager(41, { frame: IPAD_LANDSCAPE, pageSize });
      const bands = [41, 42].flatMap((page) =>
        [PAGE_TAP_PART.HEAD, PAGE_TAP_PART.FOOT].map((part) => marginSwipeId(page, part))
      );
      const enabled = () => bands.map((id) => gestureConfig(id).enabled);
      expect(enabled()).toEqual([true, true, true, true]);
      await act(async () => viewOf(42).props.onZoomChanged({ zoom: 2 }));
      expect(enabled()).toEqual([false, false, false, false]);
    }
  );

  it("keeps the bands' drags at a zoom that settles a hair off 1", async () => {
    await renderPager(41, { frame: IPAD_LANDSCAPE, pageSize: EnginePageSize.LARGER });
    const band = marginSwipeId(41, PAGE_TAP_PART.FOOT);
    await act(async () => viewOf(41).props.onZoomChanged({ zoom: 1.005 }));
    expect(gestureConfig(band).enabled).toBe(true);
  });

  it("holds the scroll while either page of the spread is zoomed in", async () => {
    mockScreenReader = true;
    await renderPager(41, larger);
    const zoom = (page: number, to: number) =>
      act(async () => viewOf(page).props.onZoomChanged({ zoom: to }));
    expect(scrollers()[0]).toHaveProp("scrollEnabled", true);
    await zoom(42, 2);
    expect(scrollers()[0]).toHaveProp("scrollEnabled", false);
    await zoom(41, 1.5);
    await zoom(42, 1);
    expect(scrollers()[0]).toHaveProp("scrollEnabled", false);
    await zoom(41, 1);
    expect(scrollers()[0]).toHaveProp("scrollEnabled", true);
  });

  it("leaves the scroll free after the page size goes to whole and back with a page zoomed", async () => {
    mockScreenReader = true;
    const onPageChange = jest.fn();
    const { rerender } = await renderPager(41, { ...larger, onPageChange });
    const sized = (pageSize: EnginePageSize) =>
      act(async () =>
        rerender(
          <Host start={41} frame={IPAD_LANDSCAPE} pageSize={pageSize} onPageChange={onPageChange} />
        )
      );
    await act(async () => viewOf(42).props.onZoomChanged({ zoom: 2 }));
    expect(scrollers()[0]).toHaveProp("scrollEnabled", false);
    await sized(EnginePageSize.WHOLE);
    await act(async () => viewOf(42).props.onZoomChanged({ zoom: 2 }));
    await sized(EnginePageSize.LARGER);
    expect(scrollers()[0]).toHaveProp("scrollEnabled", true);
    await act(async () => viewOf(42).props.onZoomChanged({ zoom: 2 }));
    expect(scrollers()[0]).toHaveProp("scrollEnabled", false);
  });

  it("brings the foot of the pages to rest above the home indicator", async () => {
    mockInsets = { ...NO_INSETS, bottom: 20 };
    await renderPager(41, larger);
    expect(scrollers()[0].children[0]).toHaveStyle({ paddingBottom: 20 });
    // The page keeps the size the place maths gives it.
    expect(styleOf(41).width).toBe(slot);
  });

  it.each(Object.values(EnginePageSize))(
    "keeps the %s page's number in place in Simple",
    async (pageSize) => {
      mockInsets = { ...NO_INSETS, bottom: 20 };
      await renderPager(41, { frame: IPAD_LANDSCAPE, pageSize, readerView: ReaderView.SIMPLE });
      const feet = screen.getAllByTestId(ENGINE_PAGE_FOOT, { includeHiddenElements: true });
      for (const foot of feet) expect(foot).toHaveStyle({ marginTop: 0 });
    }
  );

  it("brings the foot of the pages to rest above the home indicator in Simple", async () => {
    mockInsets = { ...NO_INSETS, bottom: 20 };
    await renderPager(41, { ...larger, readerView: ReaderView.SIMPLE });
    expect(scrollers()[0].children[0]).toHaveStyle({ paddingBottom: 20 });
  });

  it("forgets the zoom of a page that leaves", async () => {
    mockScreenReader = true;
    await renderPager(41, larger);
    await act(async () => viewOf(41).props.onZoomChanged({ zoom: 2 }));
    for (const turn of [41, 43, 45]) await swipe(turn, 1);
    for (const turn of [47, 45, 43]) await swipe(turn, -1);
    expect(shown()).toEqual([41, 42]);
    expect(scrollers()[0]).toHaveProp("scrollEnabled", true);
  });

  it("changes nothing on a phone", async () => {
    await renderPager(41, { pageSize: EnginePageSize.LARGER });
    expect(styleOf(41).width).toBe(PHONE.width);
    expect(scrollers()).toHaveLength(0);
    expect(screen.queryByTestId(ENGINE_PAGE_WINDOW)).toBeNull();
  });
});

const pagerProps = (overrides: Partial<PagerProps>): PagerProps => ({
  page: 3,
  frame: PHONE,
  pageSize: EnginePageSize.WHOLE,
  layout: layoutOf(overrides.frame ?? PHONE),
  onPageChange: jest.fn(),
  pageUri: uri,
  wordsUri: uri,
  colors: engineThemeFor({ tone: PageTone.NEDAA, scheme: "light" }),
  dress: null,
  version: MushafVersion.V4,
  tone: PageTone.NEDAA,
  scheme: "light",
  ...overrides,
});

describe("EnginePager beside the page on an upright iPad", () => {
  const IPAD_PORTRAIT = { width: 834, height: 1170 };

  it.each(Object.values(EnginePageSize))(
    "turns by a drag that starts beside the page (%s)",
    async (pageSize) => {
      const { onPageChange } = await renderPager(50, { frame: IPAD_PORTRAIT, pageSize });
      await dragGesture(surroundSwipeId(50), DEFAULTS.SWIPE_DISTANCE, State.END);
      await dragGesture(surroundSwipeId(51), -DEFAULTS.SWIPE_DISTANCE, State.END);
      expect(jest.mocked(onPageChange).mock.calls).toEqual([[51], [50]]);
    }
  );

  it("lies under the page, so the page keeps the drags that start on it", async () => {
    await renderPager(50, { frame: IPAD_PORTRAIT });
    const surround = screen.getByTestId(surroundSwipeId(50));
    expect(StyleSheet.flatten(surround.props.style)).toMatchObject(StyleSheet.absoluteFill);
    expect(surround.parent?.children[0]).toBe(surround);
  });

  it("turns a whole spread by a drag beside it", async () => {
    const { onPageChange } = await renderPager(50, { frame: IPAD_LANDSCAPE });
    await dragGesture(surroundSwipeId(25), DEFAULTS.SWIPE_DISTANCE, State.END);
    expect(jest.mocked(onPageChange).mock.calls).toEqual([[51]]);
  });

  it("keeps its drags while the page is zoomed in", async () => {
    await renderPager(50, { frame: IPAD_PORTRAIT });
    expect(gestureConfig(surroundSwipeId(50))).toMatchObject({ enabled: true });
    await act(async () => viewOf(50).props.onZoomChanged({ zoom: 2 }));
    expect(gestureConfig(surroundSwipeId(50))).toMatchObject({ enabled: false });
  });
});

describe("EnginePager taps", () => {
  it("hands a tap on the page to the reader", async () => {
    const onTap = jest.fn();
    await renderWithTheme(<EnginePager {...pagerProps({ onTap })} />);
    await touchTap(pageTapId(3, PAGE_TAP_PART.BODY));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("passes a tap on the names pinned above a scrolling spread", async () => {
    const onTap = jest.fn();
    const frame = IPAD_LANDSCAPE;
    const props = { page: 41, frame, layout: layoutOf(frame), pageSize: EnginePageSize.LARGER };
    await renderWithTheme(<EnginePager {...pagerProps({ ...props, onTap })} />);
    expect(screen.getAllByTestId(ENGINE_PAGE_SCROLLER)).toHaveLength(1);
    await tapGesture(pageTapId(41, PAGE_TAP_PART.HEAD));
    expect(onTap).toHaveBeenCalledTimes(1);
  });
});

describe("EnginePager page dress", () => {
  it("reports the dress of the saved page only, not its facing page", async () => {
    const onDressChanged = jest.fn();
    await renderWithTheme(
      <EnginePager {...pagerProps({ page: 42, frame: IPAD_LANDSCAPE, onDressChanged })} />
    );
    expect(viewOf(41).props.onDressChanged).toBeUndefined();
    await act(async () => viewOf(42).props.onDressChanged({ info: null }));
    expect(onDressChanged).toHaveBeenCalledTimes(1);
  });
});

describe("EnginePager's order under a screen reader", () => {
  const { PAGE, HEAD } = PAGE_A11Y_PART;
  const id = pageA11yId;
  const spreadOrder = () =>
    screen.getByTestId(`${ENGINE_PAGER_PART.SPREAD}-21`).props.experimental_accessibilityOrder;
  // Every id an order names, found in the spread.
  const found = (ids: string[]) =>
    ids.every(
      (nativeID) =>
        screen
          .getByTestId(`${ENGINE_PAGER_PART.SPREAD}-21`)
          .queryAll((n) => typeof n.type === "string" && n.props.nativeID === nativeID).length === 1
    );
  beforeEach(() => {
    mockScreenReader = true;
  });
  afterEach(() => {
    mockScreenReader = false;
  });

  it.each([false, true])("reads the earlier page of a spread first (RTL %s)", async (isRTL) => {
    await renderPager(42, { frame: IPAD_LANDSCAPE, isRTL });
    expect(spreadOrder()).toEqual([id(41, PAGE), id(42, PAGE)]);
    expect(found(spreadOrder())).toBe(true);
  });

  it("reads each pinned head just before its page in a scrolling spread", async () => {
    await renderPager(41, { frame: IPAD_LANDSCAPE, pageSize: EnginePageSize.LARGER });
    expect(spreadOrder()).toEqual([id(41, HEAD), id(41, PAGE), id(42, HEAD), id(42, PAGE)]);
    expect(found(spreadOrder())).toBe(true);
  });

  it("sets no order while no screen reader is on", async () => {
    mockScreenReader = false;
    await renderPager(42, { frame: IPAD_LANDSCAPE });
    expect(spreadOrder()).toBeUndefined();
  });
});

describe("EnginePager word follow", () => {
  beforeEach(() => {
    // Progress reports drive playback in these tests.
    jest.useFakeTimers({ now: 100_000 });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const page = 42;
  const pickAyah = () => {
    const ayah = getEnginePageIndex().firstAyahOn(page);
    if (!ayah) throw new Error("Expected an ayah on the facing page");
    return ayah;
  };
  const target = (pageNumber: number) =>
    viewOf(pageNumber).props.highlights.find(({ id }: { id: string }) =>
      id.startsWith(ENGINE_BAND.RECITATION)
    );
  const progress = (position: number) =>
    act(async () => useQuranAudioStore.getState().setProgress(position, 5, Date.now(), 1));
  const playFrom = (ayah: AyahRef, recitationId: string) =>
    useQuranAudioStore.setState({
      playerState: QURAN_PLAYER_STATE.PLAYING,
      queue: {
        kind: QURAN_QUEUE_KIND.FROM_HERE,
        surah: ayah.surah,
        fromAyah: ayah.ayah,
        toAyah: ayah.ayah + 1,
        recitationId,
      },
      currentSurah: ayah.surah,
      currentAyah: ayah.ayah,
    });

  it("marks the recited word, holds it through pauses and breaths, and replays", async () => {
    const first = pickAyah();
    const next = { ...first, ayah: first.ayah + 1 };
    // Word 3 of the first ayah is the timings' tail: the page prints two words.
    // Word 1 ends before word 2 starts: a gap-free ayah keeps the verse mark.
    answerTimingsFetch({
      [ayahKey(first)]: [
        [1, 0, 950],
        [2, 1000, 3000],
        [3, 3000, 3200],
      ],
      [ayahKey(next)]: [
        [1, 0, 1450],
        [2, 1500, 3000],
      ],
    });
    qvpApi.words.mockResolvedValue(
      [first, next].flatMap((at) => [1, 2].map((word) => ({ ayahKey: ayahKey(at), word })))
    );
    useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD });
    playFrom(first, TIMED_RECITER);
    await renderPager(page - 1, { frame: IPAD_LANDSCAPE, isRTL: true });
    // Word 1 waits out its lead-in: the verse is marked meanwhile.
    expect(target(page)?.target).toBe(ayahKey(first));

    await progress(0.6);
    expect(target(page)).toMatchObject({ target: `${ayahKey(first)}:1`, style: { ms: 0 } });
    expect(target(page - 1)).toBeUndefined();
    await progress(1.5);
    expect(target(page)?.target).toBe(`${ayahKey(first)}:2`);
    await progress(3.05);
    expect(target(page)?.target).toBe(`${ayahKey(first)}:2`);

    await act(async () => useQuranAudioStore.getState().setPlayerState(QURAN_PLAYER_STATE.PAUSED));
    expect(target(page)?.target).toBe(`${ayahKey(first)}:2`);
    await act(async () => useQuranAudioStore.getState().setPlayerState(QURAN_PLAYER_STATE.PLAYING));
    expect(target(page)?.target).toBe(`${ayahKey(first)}:2`);

    await act(async () => useQuranAudioStore.getState().setCurrentAyah(next.surah, next.ayah));
    expect(target(page)?.target).toBe(`${ayahKey(first)}:2`);
    await progress(0.6);
    expect(target(page)?.target).toBe(`${ayahKey(next)}:1`);
    await progress(2.9);
    expect(target(page)?.target).toBe(`${ayahKey(next)}:2`);
    // Repeat plays the ayah again from its start.
    await progress(0.6);
    expect(target(page)?.target).toBe(`${ayahKey(next)}:1`);

    // A mounted neighbour keeps its mark, as it keeps the verse band.
    await swipe(page, 1);
    expect(target(page)?.target).toBe(`${ayahKey(next)}:1`);
    expect(target(page + 2)).toBeUndefined();

    await act(async () => {
      const state = useQuranAudioStore.getState();
      if (state.queue) state.setQueue({ ...state.queue, recitationId: VERSE_RECITER });
    });
    expect(target(page)?.target).toBe(ayahKey(next));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("marks only the verse for a recitation timed by the ayah", async () => {
    const first = pickAyah();
    answerTimingsFetch({ [ayahKey(first)]: [[1, 0, 9000]] });
    qvpApi.words.mockResolvedValue([{ ayahKey: ayahKey(first), word: 1 }]);
    useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.WORD });
    playFrom(first, AYAH_TIMED_RECITER);
    await renderPager(page - 1, { frame: IPAD_LANDSCAPE, isRTL: true });
    await progress(1);

    expect(target(page)?.target).toBe(ayahKey(first));
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
