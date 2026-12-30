import { act, fireEvent, screen } from "@testing-library/react-native";
import type { ComponentProps, ReactElement } from "react";
import { StyleSheet } from "react-native";

import EngineContinuous from "@/components/quran/engine/EngineContinuous";
import EngineLargeContinuous from "@/components/quran/engine/EngineLargeContinuous";
import EngineLargePage from "@/components/quran/engine/EngineLargePage";
import type EnginePage from "@/components/quran/engine/EnginePage";
import EnginePager from "@/components/quran/engine/EnginePager";
import type { PageWord } from "@/components/quran/engine/useLargeTextReport";
import { ENGINE_PAGE_SCROLLER } from "@/components/quran/engine/EnginePageScroller";
import {
  PageTextSizeContext,
  type PageTextSize,
} from "@/components/quran/engine/PageTextSizeContext";
import { AutoScrollSpeed, MushafVersion } from "@/enums/quran";
import { EnginePageSize, EngineScheme, PageTone, ReaderView } from "@/enums/quranReader";
import { engineReaderLayout } from "@/hooks/useEngineReaderLayout";
import { renderWithTheme } from "@/test-helpers/theme";
import { ENGINE_PAGE_FOOTER, ENGINE_PAGE_HEADER } from "@/utils/enginePageBox";
import { engineThemeFor } from "@/utils/engineTheme";
import { SPREAD_TOP_PAD } from "@/utils/readerSpread";
import { FOLLOW_BAND } from "@/utils/followScroll";
import type { AyahRef } from "@/utils/mushafAddress";
import type { TextAnchor } from "@/utils/textAnchor";

type PageProps = ComponentProps<typeof EnginePage>;
const mockPages = new Map<number, PageProps>();
const mockJumpTo = jest.fn();
const mockShiftBy = jest.fn();
const mockScrollToOffset = jest.fn();
let mockStill = false;
let mockRecitedPage: number | null = null;
let mockPlaying: AyahRef | null = null;
let mockWord: PageWord;
let mockInteracting: { set: (next: boolean) => void };
let mockOffset: { set: (next: number) => void };

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => {
  const mock = jest.requireActual("@/test-helpers/reanimatedMock");
  const { FlatList } = jest.requireActual("react-native");
  return { ...mock, __esModule: true, default: { ...mock.default, FlatList } };
});
jest.mock("react-native-worklets", () => ({
  scheduleOnUI: (run: () => void) => run(),
  scheduleOnRN: (run: (...args: unknown[]) => void, ...args: unknown[]) => run(...args),
}));
jest.mock("@/components/quran/engine/sheet/showPressSheet", () => ({ showPressSheet: jest.fn() }));
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/components/quran/engine/EnginePage", () => ({
  __esModule: true,
  default: (props: PageProps) => {
    mockPages.set(props.page, props);
    return null;
  },
}));
jest.mock("@/components/quran/engine/useEngineRecitationWord", () => ({
  useRecitedWordOn: () => (page: number) => (page === mockRecitedPage ? mockWord : null),
}));
jest.mock("@/hooks/useRecitation", () => ({ useRecitation: () => mockPlaying }));
jest.mock("@/hooks/useAutoScroll", () => {
  const { useSharedValue } = jest.requireActual("@/test-helpers/reanimatedMock");
  return {
    useAutoScroll: ({ initialOffset }: { initialOffset: number }) => ({
      // The list sets its own ref here; the calls still go to the mock.
      animatedRef: {
        get current() {
          return { scrollToOffset: mockScrollToOffset };
        },
        set current(_) {},
      },
      jumpTo: mockJumpTo,
      liveOffset: (mockOffset = useSharedValue(initialOffset)),
      layoutH: useSharedValue(0),
      glideTarget: useSharedValue(0),
      interacting: (mockInteracting = useSharedValue(false)),
    }),
  };
});
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockStill }));
jest.mock("@/components/quran/engine/useContinuousPan", () => {
  const { usePanGesture } = jest.requireActual("react-native-gesture-handler");
  const stopPan = jest.fn();
  return {
    useContinuousPan: () => ({
      gesture: usePanGesture({ enabled: false }),
      stopPan,
      shiftBy: mockShiftBy,
      touchScrolled: { get: () => false },
    }),
  };
});

const PAGE = 187;
const FRAME = { width: 393, height: 852 };
const anchor: TextAnchor = { page: PAGE, ayah: { surah: 9, ayah: 3 }, index: 5, y: 400 };
const line = { top: 1500, bottom: 1540 };
const verse: AyahRef = { surah: 9, ayah: 3 };
const nextVerse: AyahRef = { surah: 9, ayah: 4 };
const word: PageWord = { ayah: verse, index: 1 };
// The line's middle under the page's header, back at the fingers' height.
const ON_LINE = 1520 + ENGINE_PAGE_HEADER - anchor.y;

const sizeHolding = (held: TextAnchor | null): PageTextSize => ({
  step: 2,
  touch: jest.fn(),
  report: jest.fn(),
  anchorOn: (page) => (held?.page === page ? held : null),
  dropAnchor: jest.fn(),
});

const look = { tone: Object.values(PageTone)[0], scheme: EngineScheme.LIGHT };
const reader = {
  step: 2,
  frame: FRAME,
  pageUri: (page: number) => `${page}.qvp`,
  wordsUri: (page: number) => `${page}.json`,
  colors: engineThemeFor(look),
  dress: null,
  version: MushafVersion.V4,
  ...look,
  follows: true,
  onPageChange: () => {},
  onAyahJump: () => {},
};

const pageProps = (page: number) => {
  const props = mockPages.get(page);
  if (!props) throw new Error(`page ${page} is not drawn`);
  return props;
};
const measured = async (page: number) => {
  const { box, onContentHeight } = pageProps(page);
  await act(async () => onContentHeight?.(page, box.h));
};
const linePlaced = (page: number) =>
  act(async () => pageProps(page).onAnchorLine?.(page, line, word));

beforeEach(() => {
  mockPages.clear();
  mockJumpTo.mockClear();
  mockShiftBy.mockClear();
  mockScrollToOffset.mockClear();
  mockStill = false;
  mockRecitedPage = null;
  mockPlaying = null;
  mockWord = word;
});

describe("one larger page", () => {
  const scroller = () => screen.getByTestId(ENGINE_PAGE_SCROLLER);
  const pages = () => scroller().children[0] as ReturnType<typeof scroller>;
  const scrolled = () => {
    const [move] = StyleSheet.flatten(pages().props.style).transform as [{ translateY: number }];
    return -move.translateY;
  };
  const height = (value: number) => ({ nativeEvent: { layout: { height: value } } });
  const open = async (held: TextAnchor | null) => {
    const size = sizeHolding(held);
    await renderWithTheme(
      <PageTextSizeContext value={size}>
        <EngineLargePage {...reader} page={PAGE} />
      </PageTextSizeContext>
    );
    await fireEvent(scroller(), "layout", height(800));
    await fireEvent(pages(), "layout", height(3000));
    return size;
  };

  it("opens with the word under the fingers where it was on the screen", async () => {
    const size = await open(anchor);
    // Drawn at a guessed height first, where its lines are not settled.
    expect(pageProps(PAGE).anchorWord).toBeNull();
    await measured(PAGE);
    expect(pageProps(PAGE).anchorWord).toMatchObject({ ayah: anchor.ayah, index: anchor.index });
    expect(size.dropAnchor).toHaveBeenCalled();
    expect(scroller()).not.toBeVisible();
    await linePlaced(PAGE);
    expect(scroller()).toBeVisible();
    expect(scrolled()).toBe(ON_LINE);
    expect(pageProps(PAGE).anchorWord).toBeNull();
  });

  it("opens at its top with no word held", async () => {
    await open(null);
    expect(pageProps(PAGE).anchorWord).toBeNull();
    expect(scrolled()).toBe(0);
  });

  describe("asked to go to an ayah on it", () => {
    const jump = { page: PAGE, ayah: { surah: 9, ayah: 7 } };
    const land = async () => {
      const view = await renderWithTheme(<EngineLargePage {...reader} page={PAGE} />);
      await fireEvent(scroller(), "layout", height(800));
      await fireEvent(pages(), "layout", height(3000));
      await view.rerender(<EngineLargePage {...reader} page={PAGE} landing={1} landOn={jump} />);
    };

    it("moves to the ayah's line once the page has its height", async () => {
      await land();
      expect(pageProps(PAGE).landingAyah ?? null).toBeNull();
      await measured(PAGE);
      expect(pageProps(PAGE).landingAyah).toEqual(jump.ayah);
      await act(async () => pageProps(PAGE).onLandingShift?.(640));
      expect(scrolled()).toBe(640);
      expect(pageProps(PAGE).landingAyah).toBeNull();
    });

    it("leaves the pages beside it alone", async () => {
      await land();
      await measured(PAGE + 1);
      expect(pageProps(PAGE + 1).landingAyah).toBeNull();
    });
  });

  it("goes back to its top when asked for the page it is on", async () => {
    const view = await renderWithTheme(<EngineLargePage {...reader} page={PAGE} />);
    await fireEvent(scroller(), "layout", height(800));
    await fireEvent(pages(), "layout", height(3000));
    mockPlaying = verse;
    await act(async () => pageProps(PAGE).onRecitedLine?.(PAGE, line, word));
    expect(scrolled()).toBeGreaterThan(0);
    await view.rerender(<EngineLargePage {...reader} page={PAGE} landing={1} landOn={null} />);
    expect(scrolled()).toBe(0);
  });

  it("moves with the recited line only while it follows", async () => {
    const view = await renderWithTheme(<EngineLargePage {...reader} follows={false} page={PAGE} />);
    await fireEvent(scroller(), "layout", height(800));
    await fireEvent(pages(), "layout", height(3000));
    mockPlaying = verse;
    await act(async () => pageProps(PAGE).onRecitedLine?.(PAGE, line, word));
    expect(scrolled()).toBe(0);
    await view.rerender(<EngineLargePage {...reader} page={PAGE} />);
    expect(scrolled()).toBe(line.top + ENGINE_PAGE_HEADER - 800 * FOLLOW_BAND.REST);
  });

  it("leaves the line of a verse already over", async () => {
    const view = await renderWithTheme(<EngineLargePage {...reader} follows={false} page={PAGE} />);
    await fireEvent(scroller(), "layout", height(800));
    await fireEvent(pages(), "layout", height(3000));
    mockPlaying = verse;
    await act(async () => pageProps(PAGE).onRecitedLine?.(PAGE, line, word));
    mockPlaying = nextVerse;
    await view.rerender(<EngineLargePage {...reader} page={PAGE} />);
    expect(scrolled()).toBe(0);
  });
});

describe("the larger pages in one column", () => {
  const column = (
    held: TextAnchor | null,
    landOn: ComponentProps<typeof EngineLargeContinuous>["landOn"] = null
  ) =>
    renderWithTheme(
      <PageTextSizeContext value={sizeHolding(held)}>
        <EngineLargeContinuous
          {...reader}
          page={PAGE}
          landOn={landOn}
          pace={Object.values(AutoScrollSpeed)[0]}
          playing={false}
          onPause={() => {}}
        />
      </PageTextSizeContext>
    );
  const bands = ENGINE_PAGE_HEADER + ENGINE_PAGE_FOOTER;
  const topOf = (page: number) => (page - 1) * (pageProps(page).box.h + bands);

  it("opens with the word under the fingers where it was on the screen", async () => {
    await column(anchor);
    expect(pageProps(PAGE).anchorWord).toBeNull();
    await measured(PAGE);
    expect(pageProps(PAGE).anchorWord).toMatchObject({ ayah: anchor.ayah, index: anchor.index });
    await linePlaced(PAGE);
    expect(mockJumpTo.mock.calls).toEqual([[topOf(PAGE) + ON_LINE]]);
    expect(pageProps(PAGE).anchorWord).toBeNull();
  });

  it("lets the word under the fingers win over an earlier jump's ayah", async () => {
    const earlier = { page: PAGE, ayah: { surah: 9, ayah: 1 } };
    await column(anchor, earlier);
    expect(pageProps(PAGE).landingAyah).toBeNull();
  });

  it("still lands on a jump's ayah with no word held", async () => {
    const jump = { page: PAGE, ayah: { surah: 9, ayah: 1 } };
    await column(null, jump);
    expect(pageProps(PAGE).landingAyah).toEqual(jump.ayah);
  });

  it("counts a page measured in the same moment as the line", async () => {
    await column(anchor);
    const top = topOf(PAGE);
    const grown = pageProps(PAGE).box.h + 90;
    await act(async () => {
      pageProps(PAGE).onContentHeight?.(PAGE - 1, grown);
      pageProps(PAGE).onAnchorLine?.(PAGE, line, word);
    });
    expect(mockJumpTo).toHaveBeenLastCalledWith(top + 90 + ON_LINE);
    expect(mockShiftBy).not.toHaveBeenCalled();
  });

  // Fingers low on the screen leave most of it to the page above.
  const showAbove = () => act(async () => mockOffset.set(topOf(PAGE) - 700));
  const growAbove = async () => {
    const { box, onContentHeight } = pageProps(PAGE);
    await act(async () => onContentHeight?.(PAGE - 1, box.h + 90));
  };

  it("keeps the word in place as the page above it is measured", async () => {
    await column(anchor);
    await linePlaced(PAGE);
    await showAbove();
    await growAbove();
    expect(mockShiftBy).toHaveBeenLastCalledWith(90);
  });

  it("lets the word go once the reader moves the column", async () => {
    await column(anchor);
    await linePlaced(PAGE);
    await act(async () => mockInteracting.set(true));
    await showAbove();
    await growAbove();
    expect(mockShiftBy).not.toHaveBeenCalled();
  });
});

describe("the column under the recitation", () => {
  const column = (props: Partial<ComponentProps<typeof EngineLargeContinuous>> = {}) => (
    <EngineLargeContinuous
      {...reader}
      page={PAGE}
      pace={Object.values(AutoScrollSpeed)[0]}
      playing={false}
      onPause={() => {}}
      {...props}
    />
  );
  const recited = () => act(async () => pageProps(PAGE).onRecitedLine?.(PAGE, line, word));
  const drag = async () => {
    await act(async () => mockInteracting.set(true));
    await act(async () => mockInteracting.set(false));
  };
  const topOf = (page: number) =>
    (page - 1) * (pageProps(page).box.h + ENGINE_PAGE_HEADER + ENGINE_PAGE_FOOTER);

  it("glides to a line below the window", async () => {
    await renderWithTheme(column());
    await recited();
    expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
    const [{ offset, animated }] = mockScrollToOffset.mock.calls[0];
    const top = topOf(PAGE) + ENGINE_PAGE_HEADER + line.top;
    expect(offset).toBeGreaterThan(topOf(PAGE));
    expect(offset).toBeLessThan(top);
    expect(animated).toBe(true);
  });

  it("goes there without the glide under Reduce Motion", async () => {
    mockStill = true;
    await renderWithTheme(column());
    await recited();
    expect(mockScrollToOffset.mock.calls[0][0].animated).toBe(false);
  });

  it("stays put while the follow is off", async () => {
    await renderWithTheme(column({ follows: false }));
    await recited();
    expect(mockScrollToOffset).not.toHaveBeenCalled();
  });

  it("goes to the line told before the follow came on", async () => {
    mockRecitedPage = PAGE;
    const view = await renderWithTheme(column({ follows: false }));
    await recited();
    await view.rerender(column());
    expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
  });

  it("goes to the verse's line where no word is marked", async () => {
    mockPlaying = verse;
    const view = await renderWithTheme(column({ follows: false }));
    await recited();
    await view.rerender(column());
    expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
  });

  it("leaves the line of a verse already over", async () => {
    mockPlaying = verse;
    const view = await renderWithTheme(column({ follows: false }));
    await recited();
    mockPlaying = nextVerse;
    await view.rerender(column());
    expect(mockScrollToOffset).not.toHaveBeenCalled();
  });

  it("leaves a line on a page no longer recited", async () => {
    mockRecitedPage = PAGE + 1;
    const view = await renderWithTheme(column({ follows: false }));
    await recited();
    await view.rerender(column());
    expect(mockScrollToOffset).not.toHaveBeenCalled();
  });

  it("says it stopped once when it leaves mid-move, and nothing when still", async () => {
    const onMoving = jest.fn();
    const moving = await renderWithTheme(column({ onMoving }));
    await act(async () => mockInteracting.set(true));
    await moving.unmount();
    expect(onMoving.mock.calls).toEqual([[true], [false]]);
    onMoving.mockClear();
    const still = await renderWithTheme(column({ onMoving }));
    await still.unmount();
    expect(onMoving).not.toHaveBeenCalled();
  });

  describe("once a drag ends", () => {
    const next = { top: 3000, bottom: 3040 };
    const dragTo = async (offset: number) => {
      await act(async () => mockInteracting.set(true));
      await act(async () => mockOffset.set(offset));
      await act(async () => mockInteracting.set(false));
      mockScrollToOffset.mockClear();
    };
    const tellNext = () => act(async () => pageProps(PAGE).onRecitedLine?.(PAGE, next, word));

    it("follows the next line when the last one shows, and moves nothing itself", async () => {
      mockRecitedPage = PAGE;
      await renderWithTheme(column());
      await recited();
      await act(async () => mockInteracting.set(true));
      await act(async () => mockOffset.set(topOf(PAGE) + line.top - 700));
      mockScrollToOffset.mockClear();
      await act(async () => mockInteracting.set(false));
      expect(mockScrollToOffset).not.toHaveBeenCalled();
      await tellNext();
      expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
    });

    it("follows the next line where only the verse is marked", async () => {
      mockPlaying = verse;
      await renderWithTheme(column());
      await recited();
      await dragTo(topOf(PAGE) + line.top - 700);
      await tellNext();
      expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
    });

    it("holds when the verse being recited is not the one told", async () => {
      mockPlaying = nextVerse;
      await renderWithTheme(column());
      await recited();
      await dragTo(topOf(PAGE) + line.top - 700);
      await tellNext();
      expect(mockScrollToOffset).not.toHaveBeenCalled();
    });

    it.each([
      ["verse", null, () => (mockPlaying = nextVerse)],
      ["word", PAGE, () => (mockWord = { ayah: nextVerse, index: 1 })],
    ])("holds when the %s moved on and its line is not told", async (_, wordPage, moveOn) => {
      mockPlaying = verse;
      mockRecitedPage = wordPage;
      const view = await renderWithTheme(column());
      await recited();
      moveOn();
      await view.rerender(column());
      await dragTo(topOf(PAGE) + line.top - 700);
      await tellNext();
      expect(mockScrollToOffset).not.toHaveBeenCalled();
    });

    it("follows on at a word of the verse that has no line of its own", async () => {
      mockRecitedPage = PAGE;
      const view = await renderWithTheme(column());
      await recited();
      mockWord = { ayah: verse, index: 99 };
      await view.rerender(column());
      await dragTo(topOf(PAGE) + line.top - 700);
      await tellNext();
      expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
    });

    it("holds when the last line is out of view", async () => {
      mockRecitedPage = PAGE;
      await renderWithTheme(column());
      await recited();
      await dragTo(topOf(PAGE));
      await tellNext();
      expect(mockScrollToOffset).not.toHaveBeenCalled();
    });

    it("holds when a line told during the drag has left the view", async () => {
      mockRecitedPage = PAGE;
      await renderWithTheme(column());
      await act(async () => mockInteracting.set(true));
      await act(async () => mockOffset.set(topOf(PAGE) + line.top - 700));
      await recited();
      await act(async () => mockOffset.set(topOf(PAGE)));
      await act(async () => mockInteracting.set(false));
      await tellNext();
      expect(mockScrollToOffset).not.toHaveBeenCalled();
    });

    it("holds when the line in view is no longer recited", async () => {
      await renderWithTheme(column());
      await recited();
      await dragTo(topOf(PAGE) + line.top - 700);
      await tellNext();
      expect(mockScrollToOffset).not.toHaveBeenCalled();
    });
  });

  it("holds after a drag, until a landing", async () => {
    const view = await renderWithTheme(column());
    await drag();
    await recited();
    expect(mockScrollToOffset).not.toHaveBeenCalled();
    await view.rerender(column({ landing: 1 }));
    await recited();
    expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
  });

  it("shows the text when the reader moves it before a pinch's word is found", async () => {
    await renderWithTheme(
      <PageTextSizeContext value={sizeHolding(anchor)}>{column()}</PageTextSizeContext>
    );
    await measured(PAGE);
    await drag();
    await linePlaced(PAGE);
    expect(pageProps(PAGE).anchorWord).toBeNull();
    expect(mockJumpTo).not.toHaveBeenCalled();
  });
});

describe("the printed page after a pinch in", () => {
  const LANDSCAPE = { width: 1194, height: 810 };
  const printed = {
    pageUri: reader.pageUri,
    wordsUri: reader.wordsUri,
    colors: reader.colors,
    dress: null,
    version: reader.version,
    ...look,
    onPageChange: () => {},
    onAyahJump: () => {},
  };
  const open = (view: ReactElement) =>
    renderWithTheme(<PageTextSizeContext value={sizeHolding(anchor)}>{view}</PageTextSizeContext>);

  it("opens a page taller than the screen on the word", async () => {
    const layout = engineReaderLayout(LANDSCAPE, {
      isPad: true,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
      twoPages: true,
    });
    const pager = (page: number) => (
      <EnginePager
        {...printed}
        page={page}
        frame={LANDSCAPE}
        layout={layout}
        pageSize={EnginePageSize.LARGER}
      />
    );
    const size = sizeHolding(anchor);
    const reading = (page: number) => (
      <PageTextSizeContext value={size}>{pager(page)}</PageTextSizeContext>
    );
    const { rerender } = await renderWithTheme(reading(PAGE));
    expect(pageProps(PAGE).anchorWord).toMatchObject({ ayah: anchor.ayah, index: anchor.index });
    await linePlaced(PAGE);
    // The other views count the page's header in the scroll; here it is pinned.
    const scrolled = async () => {
      const heights = { nativeEvent: { layout: { height: 700 } } };
      const [scroller] = screen.getAllByTestId(ENGINE_PAGE_SCROLLER);
      const pages = scroller.children[0] as typeof scroller;
      await fireEvent(scroller, "layout", heights);
      await fireEvent(pages, "layout", { nativeEvent: { layout: { height: 2600 } } });
      const [move] = StyleSheet.flatten(pages.props.style).transform;
      return Math.abs(move.translateY);
    };
    expect(await scrolled()).toBe(1520 - (anchor.y - SPREAD_TOP_PAD - ENGINE_PAGE_HEADER));

    // Turned away from and back to, it opens at its top.
    await rerender(reading(PAGE + 20));
    await rerender(reading(PAGE));
    expect(await scrolled()).toBe(0);
  });

  const column = (height: number) =>
    open(
      <EngineContinuous
        {...printed}
        page={PAGE}
        frame={{ width: 393, height }}
        view={ReaderView.FULL}
        pace={Object.values(AutoScrollSpeed)[0]}
        playing={false}
        held={false}
        onPause={() => {}}
      />
    );

  it("leaves the column at the page's top when the word shows there", async () => {
    await column(2000);
    mockJumpTo.mockClear();
    await linePlaced(PAGE);
    expect(mockJumpTo).not.toHaveBeenCalled();
  });

  it("moves the column to a word below the screen", async () => {
    await column(700);
    mockJumpTo.mockClear();
    await linePlaced(PAGE);
    expect(mockJumpTo).toHaveBeenCalledTimes(1);
    expect(mockJumpTo.mock.calls[0][0]).toBeGreaterThan(0);
  });

  it("stays under the finger when the word's line comes with the touch", async () => {
    await column(700);
    mockJumpTo.mockClear();
    const { onAnchorLine } = pageProps(PAGE);
    const list = screen.container.queryAll((node) => Boolean(node.props.onTouchStart))[0];
    // Both in one act: the line arrives before the touch is rendered.
    await act(async () => {
      list.props.onTouchStart();
      onAnchorLine?.(PAGE, line, word);
    });
    expect(mockJumpTo).not.toHaveBeenCalled();
  });
});
