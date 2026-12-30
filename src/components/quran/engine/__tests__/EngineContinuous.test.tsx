import { act, screen } from "@testing-library/react-native";
import { useState } from "react";
import type { ListRenderItem } from "react-native";

import EngineContinuous, {
  CONTINUOUS_LANDING_PROBE,
} from "@/components/quran/engine/EngineContinuous";
import { TOTAL_PAGES } from "@/constants/Quran";
import { REST_REACH_MS } from "@/constants/QuranEngine";
import { AutoScrollSpeed, MushafVersion } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";
import { continuousSlots, landingShift } from "@/utils/continuousPage";
import {
  PageTextSizeContext,
  type PageTextSize,
} from "@/components/quran/engine/PageTextSizeContext";
import type { PageLine } from "@/components/quran/engine/useLargeTextReport";
import { ENGINE_PAGE_ASPECT, ENGINE_PAGE_FOOTER, ENGINE_PAGE_HEADER } from "@/utils/enginePageBox";
import { engineThemeFor } from "@/utils/engineTheme";
import type { AyahRef } from "@/utils/mushafAddress";

const mockJumpTo = jest.fn();
// True while the reader's finger or its coast moves the list.
let mockInteracting: { get: () => boolean; set: (next: boolean) => void };
let mockOffset: { get: () => number; set: (next: number) => void };
// What the glide, the pan and the list were last given.
const mockGlide = { playing: false, endOffset: 0, onReachEnd: () => {} };
const mockPan = { enabled: false };
const mockStopPan = jest.fn();
const mockList: { paddingBottom: number; onTouchStart?: () => void } = {
  paddingBottom: -1,
};
const mockZoom = { onZoomed: (_page: number, _on: boolean) => {} };
const mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("@/test-helpers/safeAreaMock"),
  useSafeAreaInsets: () => mockInsets,
}));
// The list's offset, as the real hook mirrors it; a test moves it by hand.
jest.mock("@/hooks/useAutoScroll", () => {
  const { useSharedValue } = jest.requireActual("@/test-helpers/reanimatedMock");
  return {
    useAutoScroll: (args: {
      initialOffset: number;
      playing: boolean;
      endOffset: number;
      onReachEnd: () => void;
    }) => {
      Object.assign(mockGlide, args);
      const liveOffset = useSharedValue(args.initialOffset);
      mockOffset = liveOffset;
      return {
        jumpTo: mockJumpTo,
        liveOffset,
        layoutH: useSharedValue(0),
        interacting: (mockInteracting = useSharedValue(false)),
      };
    },
  };
});
jest.mock("@/components/quran/engine/useContinuousPan", () => {
  const { usePanGesture } = jest.requireActual("react-native-gesture-handler");
  const stopPan = () => mockStopPan();
  return {
    useContinuousPan: (_scroll: unknown, _end: number, enabled: boolean) => {
      mockPan.enabled = enabled;
      return { gesture: usePanGesture({ enabled: false }), stopPan };
    },
  };
});
jest.mock("react-native-reanimated", () => {
  const { Fragment } = jest.requireActual<typeof import("react")>("react");
  const mock = jest.requireActual("@/test-helpers/reanimatedMock");
  return {
    ...mock,
    __esModule: true,
    default: {
      ...mock.default,
      FlatList: ({
        data,
        renderItem,
        contentContainerStyle,
        onTouchStart,
      }: {
        data: readonly number[];
        renderItem: ListRenderItem<number>;
        contentContainerStyle: { paddingBottom: number };
        onTouchStart?: () => void;
      }) => {
        mockList.paddingBottom = contentContainerStyle.paddingBottom;
        mockList.onTouchStart = onTouchStart;
        const separators = { highlight: jest.fn(), unhighlight: jest.fn(), updateProps: jest.fn() };
        return data.map((item, index) => (
          <Fragment key={item}>{renderItem({ item, index, separators })}</Fragment>
        ));
      },
    },
  };
});
// Each page's renders, and the recited word and the turn it was last given.
const mockDrawn: {
  renders: number[];
  words: Map<number, unknown>;
  turns: Map<number, ((by: number) => void) | undefined>;
  // The ayah each page is asked to place, and where it reports the shift.
  landings: Map<number, unknown>;
  shifts: Map<number, ((shift: number | null) => void) | undefined>;
  // Where each page reports the line of a pinch's word.
  anchorLines: Map<number, ((page: number, line: PageLine) => void) | undefined>;
  // A list slot's page load, by page; the probe reports none.
  loads: Map<number, () => void>;
} = {
  renders: [],
  words: new Map(),
  turns: new Map(),
  landings: new Map(),
  shifts: new Map(),
  anchorLines: new Map(),
  loads: new Map(),
};
jest.mock("@/components/quran/engine/EnginePage", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({
      page,
      onZoomed,
      recitedWord,
      onTurn,
      landingAyah,
      onLandingShift,
      onAnchorLine,
      onPageLoad,
    }: {
      page: number;
      onZoomed: (page: number, on: boolean) => void;
      recitedWord: unknown;
      onTurn?: (by: number) => void;
      landingAyah?: unknown;
      onLandingShift?: (shift: number | null) => void;
      onAnchorLine?: (page: number, line: PageLine) => void;
      onPageLoad?: (info: { page: number }) => void;
    }) => {
      mockZoom.onZoomed = onZoomed;
      mockDrawn.renders.push(page);
      mockDrawn.words.set(page, recitedWord);
      mockDrawn.turns.set(page, onTurn);
      mockDrawn.landings.set(page, landingAyah ?? null);
      mockDrawn.shifts.set(page, onLandingShift);
      mockDrawn.anchorLines.set(page, onAnchorLine);
      if (onPageLoad) mockDrawn.loads.set(page, () => onPageLoad({ page }));
      return <View testID={`mounted-page-${page}`} />;
    },
  };
});
// The recited word, handed to the pages that print its ayah as the reader does.
type MockWord = { ayah: { surah: number; ayah: number }; index: number } | null;
const mockWord: { current: MockWord; listeners: Set<() => void> } = {
  current: null,
  listeners: new Set(),
};
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/components/quran/engine/useEngineRecitationWord", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  const { printsAyah } = jest.requireActual("@/utils/recitationFollow");
  const { getEnginePageIndex } = jest.requireActual("@/test-helpers/engineAtlasMock");
  const subscribe = (listener: () => void) => {
    mockWord.listeners.add(listener);
    return () => mockWord.listeners.delete(listener);
  };
  return {
    useRecitedWordOn: () => {
      const word: MockWord = useSyncExternalStore(subscribe, () => mockWord.current);
      return (page: number) =>
        word && printsAyah(getEnginePageIndex(), page, word.ayah) ? word : null;
    },
  };
});

const pageUri = (page: number) => `file:///engine/${page}.qvp`;
const PHONE = { width: 402, height: 874 };
const BANDS = ENGINE_PAGE_HEADER + ENGINE_PAGE_FOOTER;
// One page's slot in the list, as the reader sizes it on this phone.
const SLOT = Math.max(Math.ceil(PHONE.width * ENGINE_PAGE_ASPECT), PHONE.height - BANDS) + BANDS;
const topOf = (page: number) => (page - 1) * SLOT;
const colors = engineThemeFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT });
const onPause = jest.fn();

const Reader = ({
  start,
  jump,
  landing,
  landOn,
  frame = PHONE,
  playing = false,
  onMoving,
  onFooterTurn,
  onLanded,
  onPageChange,
}: {
  start: number;
  jump?: number;
  landing?: number;
  landOn?: { page: number; ayah: AyahRef } | null;
  frame?: { width: number; height: number };
  playing?: boolean;
  onMoving?: (moving: boolean) => void;
  onFooterTurn?: (page: number) => void;
  onLanded?: (at: { page: number; ayah: AyahRef }) => void;
  onPageChange: (page: number) => void;
}) => {
  const [visible, setVisible] = useState(start);
  const [lastJump, setLastJump] = useState(jump);
  if (jump !== lastJump) {
    setLastJump(jump);
    if (jump !== undefined) setVisible(jump);
  }
  return (
    <EngineContinuous
      page={visible}
      landing={landing}
      landOn={landOn}
      frame={frame}
      pageUri={pageUri}
      wordsUri={pageUri}
      version={MushafVersion.V4}
      colors={colors}
      dress={null}
      tone={PageTone.NEDAA}
      scheme={EngineScheme.LIGHT}
      pace={AutoScrollSpeed.MEDIUM}
      playing={playing}
      onPause={onPause}
      onPageChange={(next) => {
        setVisible(next);
        onPageChange(next);
      }}
      onAyahJump={(jump) => onPageChange(jump.page)}
      onMoving={onMoving}
      onFooterTurn={onFooterTurn}
      onLanded={onLanded}
    />
  );
};

const mounted = () =>
  screen
    .getAllByTestId(/^mounted-page-/, { includeHiddenElements: true })
    .map((item) => Number(item.props.testID.split("-").at(-1)));

const scrollTo = (offset: number) => act(() => mockOffset.set(offset));
const see = (page: number) => scrollTo(topOf(page));

beforeEach(() => {
  mockJumpTo.mockClear();
  mockStopPan.mockClear();
  onPause.mockClear();
  mockWord.current = null;
  mockDrawn.turns.clear();
  mockDrawn.landings.clear();
  mockDrawn.shifts.clear();
  mockDrawn.loads.clear();
});

const recite = (surah: number, ayah: number, index: number) =>
  act(() => {
    mockWord.current = { ayah: { surah, ayah }, index };
    mockWord.listeners.forEach((listener) => listener());
  });

it("mounts only the visible engine page and its immediate neighbours as the list moves", async () => {
  const onPageChange = jest.fn();
  await renderWithTheme(<Reader start={1} onPageChange={onPageChange} />);
  expect(mounted()).toEqual([1, 2]);

  for (const page of [2, 22, 303, TOTAL_PAGES]) {
    await see(page);
    expect(onPageChange).toHaveBeenLastCalledWith(page);
    expect(mounted()).toEqual(
      [page - 1, page, page + 1].filter((near) => near >= 1 && near <= TOTAL_PAGES)
    );
  }
  expect(mockJumpTo).not.toHaveBeenCalled();
});

it("moves the list on a jump and keeps its destination through pending scroll events", async () => {
  const onPageChange = jest.fn();
  await renderWithTheme(<Reader start={7} onPageChange={onPageChange} />);
  await screen.rerender(<Reader start={7} jump={218} onPageChange={onPageChange} />);
  expect(mockJumpTo).toHaveBeenCalledTimes(1);
  expect(mounted()).toEqual([217, 218, 219]);

  await see(8);
  await see(218);
  expect(onPageChange).not.toHaveBeenCalled();
  await see(219);
  expect(onPageChange).toHaveBeenLastCalledWith(219);
  expect(mockJumpTo).toHaveBeenCalledTimes(1);
});

it("reports the page covering the most of the view, the upper one on a tie", async () => {
  const onPageChange = jest.fn();
  await renderWithTheme(<Reader start={40} onPageChange={onPageChange} />);
  const half = PHONE.height / 2;

  await scrollTo(topOf(41) - half);
  expect(onPageChange).not.toHaveBeenCalled();
  await scrollTo(topOf(41) - half + 1);
  expect(onPageChange).toHaveBeenLastCalledWith(41);
});

it("lands at the top of the page in view on a jump to it", async () => {
  const onPageChange = jest.fn();
  await renderWithTheme(<Reader start={50} landing={0} onPageChange={onPageChange} />);
  await scrollTo(topOf(50) + 300);
  await screen.rerender(<Reader start={50} landing={1} onPageChange={onPageChange} />);
  expect(mockJumpTo).toHaveBeenLastCalledWith(topOf(50));

  // The jump waits for no page, so the next page is still reported.
  await see(51);
  expect(onPageChange).toHaveBeenLastCalledWith(51);
});

describe("the list over the home indicator", () => {
  afterEach(() => {
    mockInsets.bottom = 0;
  });

  it.each([
    ["an iPhone 17 Pro", { width: 402, height: 874 }, 34],
    ["an iPhone SE", { width: 375, height: 667 }, 0],
    ["an iPhone 17 Pro Max", { width: 440, height: 956 }, 34],
    ["an iPad Air", { width: 820, height: 1180 }, 20],
    ["a phone on its side", { width: 874, height: 402 }, 21],
  ])("keeps the inset at the list's foot and ends there on %s", async (_, frame, inset) => {
    mockInsets.bottom = inset;
    await renderWithTheme(<Reader start={1} frame={frame} onPageChange={jest.fn()} />);
    const { length, endOffset } = continuousSlots(frame, inset);
    expect(mockList.paddingBottom).toBe(inset);
    expect(mockGlide.endOffset).toBe(endOffset);
    expect(TOTAL_PAGES * length - mockGlide.endOffset).toBe(frame.height - inset);
    expect(mockGlide.onReachEnd).toBe(onPause);
  });

  it("turns only from the page in view, and not past the last page", async () => {
    const onFooterTurn = jest.fn();
    await renderWithTheme(
      <Reader start={TOTAL_PAGES - 1} onFooterTurn={onFooterTurn} onPageChange={jest.fn()} />
    );
    expect(mockDrawn.turns.get(TOTAL_PAGES)).toBeUndefined();
    mockDrawn.turns.get(TOTAL_PAGES - 1)?.(1);
    expect(onFooterTurn).toHaveBeenCalledWith(TOTAL_PAGES);

    onFooterTurn.mockClear();
    await see(TOTAL_PAGES);
    mockDrawn.turns.get(TOTAL_PAGES)?.(1);
    expect(onFooterTurn).not.toHaveBeenCalled();
    mockDrawn.turns.get(TOTAL_PAGES)?.(-1);
    expect(onFooterTurn).toHaveBeenCalledWith(TOTAL_PAGES - 1);
  });
});

describe("a zoomed page", () => {
  it("holds the list only while it is the page in view", async () => {
    const onPageChange = jest.fn();
    await renderWithTheme(<Reader start={10} playing onPageChange={onPageChange} />);
    expect(mockGlide.playing).toBe(true);

    await act(() => mockZoom.onZoomed(10, true));
    expect(mockGlide.playing).toBe(false);
    expect(mockPan.enabled).toBe(false);

    // Page 10 stays mounted beside 11, still zoomed, and no longer holds.
    await screen.rerender(<Reader start={10} jump={11} playing onPageChange={onPageChange} />);
    expect(mounted()).toContain(10);
    expect(mockGlide.playing).toBe(true);
    expect(mockPan.enabled).toBe(true);

    // Back on 10, it is still drawn zoomed, so it holds again.
    await screen.rerender(<Reader start={10} jump={10} playing onPageChange={onPageChange} />);
    expect(mockGlide.playing).toBe(false);
    await act(() => mockZoom.onZoomed(10, false));
    expect(mockGlide.playing).toBe(true);
  });
});

describe("following the recitation word by word", () => {
  it("gives the word to the page that prints it and redraws no other page", async () => {
    await renderWithTheme(<Reader start={50} onPageChange={jest.fn()} />);
    expect(mounted()).toEqual([49, 50, 51]);
    mockDrawn.renders = [];

    // Page 50 prints 3:1 to 3:9; 51 opens on 3:10.
    await recite(3, 1, 1);
    expect(mockDrawn.renders).toEqual([50]);
    expect(mockDrawn.words.get(50)).toEqual({ ayah: { surah: 3, ayah: 1 }, index: 1 });

    mockDrawn.renders = [];
    await recite(3, 1, 2);
    expect(mockDrawn.renders).toEqual([50]);

    // Crossing onto 51 redraws the page the word leaves and the one it reaches.
    mockDrawn.renders = [];
    await recite(3, 10, 1);
    expect(mockDrawn.renders.sort()).toEqual([50, 51]);
    expect(mockDrawn.words.get(50)).toBeNull();
    expect(mockDrawn.words.get(51)).toEqual({ ayah: { surah: 3, ayah: 10 }, index: 1 });
  });
});

describe("the glide on a zoomed page", () => {
  it("stops, so the control shows it stopped, when the page in view zooms in", async () => {
    await renderWithTheme(<Reader start={10} playing onPageChange={jest.fn()} />);
    expect(onPause).not.toHaveBeenCalled();
    await act(() => mockZoom.onZoomed(10, true));
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it("does not start from Play while the page in view is zoomed", async () => {
    const onPageChange = jest.fn();
    await renderWithTheme(<Reader start={10} onPageChange={onPageChange} />);
    await act(() => mockZoom.onZoomed(10, true));
    await screen.rerender(<Reader start={10} playing onPageChange={onPageChange} />);
    expect(mockGlide.playing).toBe(false);
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it("leaves the glide alone for a zoomed neighbour", async () => {
    await renderWithTheme(<Reader start={10} playing onPageChange={jest.fn()} />);
    await act(() => mockZoom.onZoomed(11, true));
    expect(onPause).not.toHaveBeenCalled();
    expect(mockGlide.playing).toBe(true);
  });
});

describe("the reader moving the list", () => {
  const move = (moving: boolean) => act(() => mockInteracting.set(moving));

  it("says when a finger or its coast starts and stops moving it, once per change", async () => {
    const onMoving = jest.fn();
    await renderWithTheme(<Reader start={30} onMoving={onMoving} onPageChange={jest.fn()} />);
    expect(onMoving).not.toHaveBeenCalled();
    await move(true);
    await move(true);
    expect(onMoving.mock.calls).toEqual([[true]]);
    await move(false);
    expect(onMoving.mock.calls).toEqual([[true], [false]]);
  });

  it("lands a jump the reader asks for at once, mid-coast", async () => {
    const onPageChange = jest.fn();
    await renderWithTheme(<Reader start={30} onPageChange={onPageChange} />);
    await move(true);
    await screen.rerender(<Reader start={30} jump={218} landing={1} onPageChange={onPageChange} />);
    expect(mockJumpTo).toHaveBeenLastCalledWith(topOf(218));
  });

  // Holds the list's reports to the JS thread until `late` runs them, as on a
  // remount that lands before they do.
  const holdReports = () => {
    const worklets =
      jest.requireMock<typeof import("react-native-worklets")>("react-native-worklets");
    const late: (() => void)[] = [];
    const hold = jest.spyOn(worklets, "scheduleOnRN").mockImplementation(((
      fn: (...args: unknown[]) => void,
      ...args: unknown[]
    ) => {
      late.push(() => fn(...args));
    }) as typeof worklets.scheduleOnRN);
    return {
      late: () => {
        hold.mockRestore();
        late.forEach((run) => run());
      },
    };
  };

  it("drops a report that arrives after it left, as on a remount mid-touch", async () => {
    const onMoving = jest.fn();
    const reports = holdReports();
    await renderWithTheme(<Reader start={30} onMoving={onMoving} onPageChange={jest.fn()} />);
    await move(true);
    await act(() => screen.unmount());
    reports.late();
    expect(onMoving).not.toHaveBeenCalled();
  });

  it("drops a page in view that arrives after it left, so a newer place stays", async () => {
    let place = 30;
    const reports = holdReports();
    await renderWithTheme(<Reader start={30} onPageChange={(next) => (place = next)} />);
    await see(31);
    await act(() => screen.unmount());
    place = 40;
    reports.late();
    expect(place).toBe(40);
  });

  it("says it stopped when it leaves mid-move", async () => {
    const onMoving = jest.fn();
    await renderWithTheme(<Reader start={30} onMoving={onMoving} onPageChange={jest.fn()} />);
    await move(true);
    await act(() => screen.unmount());
    expect(onMoving).toHaveBeenLastCalledWith(false);
  });
});

describe("a jump that lands on an ayah", () => {
  // Fake time: a slow test run is not taken for a page that never answers.
  beforeEach(() => jest.useFakeTimers({ doNotFake: ["Date"] }));
  afterEach(() => jest.useRealTimers());
  const { endOffset } = continuousSlots(PHONE, 0);
  // Lines 52 pt apart from 40 pt down, as the engine gives a page's word boxes.
  const line = (n: number) => [{ x0: 200, y0: 40 + (n - 1) * 52, x1: 380, y1: 80 + (n - 1) * 52 }];
  const shift = (page: number, value: number | null) =>
    act(() => mockDrawn.shifts.get(page)?.(value));

  it.each([
    ["the first ayah of a page", 3, { surah: 2, ayah: 6 }, line(1), [], null],
    ["the last ayah of a page", 3, { surah: 2, ayah: 16 }, line(15), [], topOf(3) + 14 * 52],
    ["an ayah on a page not laid out yet", 3, { surah: 2, ayah: 16 }, [null], [], null],
    [
      "a surah's first ayah on the page that opens it",
      50,
      { surah: 3, ayah: 1 },
      line(9),
      [{ surah: 3, box: { x0: 20, y0: 404, x1: 380, y1: 450 } }],
      topOf(50) + 404 - 40,
    ],
    ["the last ayah of the mushaf", TOTAL_PAGES, { surah: 114, ayah: 6 }, line(15), [], endOffset],
  ])(
    "brings %s to where a page's first line rests",
    async (_, page, ayah, ayahLine, headers, at) => {
      await renderWithTheme(<Reader start={200} landing={0} onPageChange={jest.fn()} />);
      await screen.rerender(
        <Reader
          start={200}
          jump={page}
          landing={1}
          landOn={{ page, ayah }}
          onPageChange={jest.fn()}
        />
      );
      // Nothing moves until the ayah's page, mounted unseen, measures its line.
      expect(mockJumpTo).not.toHaveBeenCalled();
      expect(mockDrawn.landings.get(page)).toEqual(ayah);

      await shift(page, landingShift({ ayah, ayahLine, firstLine: line(1), headers }));
      // One move: to the line, or to the page's top for one at the top or not measured.
      expect(mockJumpTo.mock.calls).toEqual([[at ?? topOf(page)]]);
      expect(mockDrawn.landings.get(page)).toBeNull();
    }
  );

  it("asks only the ayah's page, even while the page in view is still the one left", async () => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={jest.fn()} />);
    const ayah = { surah: 20, ayah: 30 };
    await screen.rerender(
      <Reader start={200} landing={1} landOn={{ page: 201, ayah }} onPageChange={jest.fn()} />
    );
    expect(mockDrawn.landings.get(200)).toBeNull();
    expect(mockDrawn.landings.get(201)).toEqual(ayah);
    await screen.rerender(<Reader start={200} jump={202} landing={2} onPageChange={jest.fn()} />);
    expect([...mockDrawn.landings.values()].every((asked) => asked === null)).toBe(true);
  });

  it("keeps the reader on the page left when a touch comes before the page is ready", async () => {
    const onPageChange = jest.fn();
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={onPageChange} />);
    await screen.rerender(
      <Reader
        start={200}
        jump={300}
        landing={1}
        landOn={{ page: 300, ayah: { surah: 20, ayah: 30 } }}
        onPageChange={onPageChange}
      />
    );
    await act(() => mockList.onTouchStart?.());
    expect(screen.queryByTestId(CONTINUOUS_LANDING_PROBE)).toBeNull();
    expect(onPageChange).toHaveBeenLastCalledWith(200);
    await shift(300, 400);
    expect(mockJumpTo).not.toHaveBeenCalled();
  });

  const landOnLastLine = async (onPageChange: jest.Mock, playing = false) => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={onPageChange} />);
    const props = {
      start: 200,
      jump: 300,
      landing: 1,
      landOn: { page: 300, ayah: { surah: 20, ayah: 30 } },
      onPageChange,
    };
    await screen.rerender(<Reader {...props} />);
    await shift(300, 14 * 52);
    if (playing) await screen.rerender(<Reader {...props} playing />);
  };

  it("names the ayah's page while the list rests on its line", async () => {
    const onPageChange = jest.fn();
    await landOnLastLine(onPageChange);
    await scrollTo(topOf(300) + 14 * 52);
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("names the page in view as soon as the list moves on, with no touch", async () => {
    const onPageChange = jest.fn();
    await landOnLastLine(onPageChange);
    await scrollTo(topOf(300) + 14 * 52);
    await scrollTo(topOf(300) + 14 * 52 + 20);
    expect(onPageChange).toHaveBeenLastCalledWith(301);
    await see(302);
    expect(onPageChange).toHaveBeenLastCalledWith(302);
  });

  it("names the pages a glide from the chrome passes after the landing", async () => {
    const onPageChange = jest.fn();
    await landOnLastLine(onPageChange, true);
    expect(mockGlide.playing).toBe(true);
    await scrollTo(topOf(300) + 14 * 52);
    await scrollTo(topOf(300) + 14 * 52 + 4);
    await see(302);
    await see(303);
    expect(onPageChange.mock.calls).toEqual([[301], [302], [303]]);
  });

  it("ends the rest with the next jump", async () => {
    const onPageChange = jest.fn();
    await landOnLastLine(onPageChange);
    await scrollTo(topOf(300) + 14 * 52);
    await screen.rerender(
      <Reader start={200} jump={400} landing={2} onPageChange={onPageChange} />
    );
    await see(400);
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("stays where a touch found it when a pinch's word is placed after it", async () => {
    const held = { page: 200, ayah: { surah: 18, ayah: 30 }, index: 2, y: 400 };
    const size: PageTextSize = {
      step: 0,
      touch: jest.fn(),
      report: jest.fn(),
      anchorOn: () => held,
      dropAnchor: jest.fn(),
    };
    await renderWithTheme(
      <PageTextSizeContext value={size}>
        <Reader start={200} landing={0} onPageChange={jest.fn()} />
      </PageTextSizeContext>
    );
    // The callback the page holds as the finger lands, before the next render.
    const placeWord = mockDrawn.anchorLines.get(200);
    if (!placeWord) throw new Error("page 200 takes no anchor line");
    await act(async () => {
      mockList.onTouchStart?.();
      placeWord(200, { top: PHONE.height, bottom: PHONE.height + 40 });
    });
    expect(mockJumpTo).not.toHaveBeenCalled();
  });

  it("names the page in view when a touch comes between the move and its arrival", async () => {
    const onPageChange = jest.fn();
    await landOnLastLine(onPageChange);
    await act(() => mockList.onTouchStart?.());
    await scrollTo(topOf(300) + 14 * 52);
    expect(onPageChange).toHaveBeenLastCalledWith(301);
  });

  it("hands every page the same report, before, during and after a landing", async () => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={jest.fn()} />);
    const before = mockDrawn.shifts.get(201);
    await screen.rerender(
      <Reader
        start={200}
        landing={1}
        landOn={{ page: 201, ayah: { surah: 20, ayah: 30 } }}
        onPageChange={jest.fn()}
      />
    );
    expect(mockDrawn.shifts.get(201)).toBe(before);
    await shift(201, 3 * 52);
    expect(mockDrawn.shifts.get(201)).toBe(before);
    expect(mockDrawn.shifts.get(200)).toBe(before);
  });

  it("leaves a zoomed page at its top, since its lines are measured zoomed", async () => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={jest.fn()} />);
    await act(() => mockZoom.onZoomed(201, true));
    await screen.rerender(
      <Reader
        start={200}
        jump={201}
        landing={1}
        landOn={{ page: 201, ayah: { surah: 20, ayah: 30 } }}
        onPageChange={jest.fn()}
      />
    );
    expect(mockJumpTo).not.toHaveBeenCalled();
    await shift(201, 6 * 52);
    expect(mockJumpTo.mock.calls).toEqual([[topOf(201)]]);
    expect(mockDrawn.landings.get(201)).toBeNull();
  });
});

describe("a landing's wait for the ayah's page", () => {
  // Fake time drives when the page reports, against the wait's safety cap.
  beforeEach(() => jest.useFakeTimers({ doNotFake: ["Date"] }));
  afterEach(() => jest.useRealTimers());
  const ayah = { surah: 20, ayah: 30 };
  const land = async (onLanded: jest.Mock, onPageChange = jest.fn()) => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={onPageChange} />);
    await screen.rerender(
      <Reader
        start={200}
        jump={300}
        landing={1}
        landOn={{ page: 300, ayah }}
        onLanded={onLanded}
        onPageChange={onPageChange}
      />
    );
  };
  const after = (ms: number) => act(() => jest.advanceTimersByTime(ms));
  const ready = (shift: number | null) => act(() => mockDrawn.shifts.get(300)?.(shift));

  it("keeps the page left on screen while the ayah's page loads unseen beneath it", async () => {
    const onLanded = jest.fn();
    await land(onLanded);
    expect(mounted().sort((a, b) => a - b)).toEqual([199, 200, 201, 300]);
    const probe = screen.getByTestId(CONTINUOUS_LANDING_PROBE, { includeHiddenElements: true });
    expect(probe.props.pointerEvents).toBe("none");
    expect(probe.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(mockDrawn.landings.get(300)).toEqual(ayah);
    expect(mockJumpTo).not.toHaveBeenCalled();
    expect(onLanded).not.toHaveBeenCalled();
  });

  it.each([100, 300, 800])(
    "moves once, onto the line, when the page is ready after %i ms",
    async (ms) => {
      const onLanded = jest.fn();
      await land(onLanded);
      await after(ms);
      expect(mockJumpTo).not.toHaveBeenCalled();
      await ready(6 * 52);
      expect(mockJumpTo.mock.calls).toEqual([[topOf(300) + 6 * 52]]);
      expect(onLanded.mock.calls).toEqual([[{ page: 300, ayah }]]);
      // The probe's page covers the ayah's slot until that slot's page loads.
      expect(mounted().sort((a, b) => a - b)).toEqual([299, 300, 300, 301]);
      await act(() => mockDrawn.loads.get(300)?.());
      expect(screen.queryByTestId(CONTINUOUS_LANDING_PROBE)).toBeNull();
      expect(mounted()).toEqual([299, 300, 301]);
      // Nothing more comes of the wait.
      await after(2000);
      expect(mockJumpTo).toHaveBeenCalledTimes(1);
      expect(onLanded).toHaveBeenCalledTimes(1);
    }
  );

  it("lands at the page's top, once, when the page is ready only after 1600 ms", async () => {
    const onLanded = jest.fn();
    await land(onLanded);
    await after(1600);
    expect(mockJumpTo.mock.calls).toEqual([[topOf(300)]]);
    expect(onLanded.mock.calls).toEqual([[{ page: 300, ayah }]]);
    await ready(6 * 52);
    expect(mockJumpTo).toHaveBeenCalledTimes(1);
    expect(onLanded).toHaveBeenCalledTimes(1);
  });

  it("lands at the page's top at once when the page fails to load", async () => {
    const onLanded = jest.fn();
    await land(onLanded);
    await after(300);
    await ready(null);
    expect(mockJumpTo.mock.calls).toEqual([[topOf(300)]]);
    expect(onLanded.mock.calls).toEqual([[{ page: 300, ayah }]]);
    await after(2000);
    expect(mockJumpTo).toHaveBeenCalledTimes(1);
  });

  it("releases a landing whose page never reports, with no touch", async () => {
    const onLanded = jest.fn();
    await land(onLanded);
    await after(5000);
    expect(mockJumpTo.mock.calls).toEqual([[topOf(300)]]);
    expect(onLanded).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId(CONTINUOUS_LANDING_PROBE)).toBeNull();
  });

  it("drops the wait for a second jump, and the first page's answer moves nothing", async () => {
    const onLanded = jest.fn();
    await land(onLanded);
    const report = mockDrawn.shifts.get(300);
    await screen.rerender(<Reader start={200} jump={400} landing={2} onPageChange={jest.fn()} />);
    expect(mockJumpTo.mock.calls).toEqual([[topOf(400)]]);
    expect(screen.queryByTestId(CONTINUOUS_LANDING_PROBE)).toBeNull();
    await act(() => report?.(6 * 52));
    await after(2000);
    expect(mockJumpTo).toHaveBeenCalledTimes(1);
    expect(onLanded).not.toHaveBeenCalled();
  });

  it("waits for the second ayah's page when a second landing comes first", async () => {
    const onLanded = jest.fn();
    await land(onLanded);
    const second = { surah: 37, ayah: 118 };
    await screen.rerender(
      <Reader
        start={200}
        jump={450}
        landing={2}
        landOn={{ page: 450, ayah: second }}
        onLanded={onLanded}
        onPageChange={jest.fn()}
      />
    );
    // The page first left stays on screen; the probe now loads the second page.
    expect(mounted().sort((a, b) => a - b)).toEqual([199, 200, 201, 450]);
    expect(mockJumpTo).not.toHaveBeenCalled();
    await act(() => mockDrawn.shifts.get(450)?.(2 * 52));
    expect(mockJumpTo.mock.calls).toEqual([[topOf(450) + 2 * 52]]);
    expect(onLanded.mock.calls).toEqual([[{ page: 450, ayah: second }]]);
  });

  it("moves nothing once the reader leaves, by Back or for the other view", async () => {
    const onLanded = jest.fn();
    await land(onLanded);
    const report = mockDrawn.shifts.get(300);
    await screen.unmount();
    await act(() => report?.(6 * 52));
    await after(5000);
    expect(mockJumpTo).not.toHaveBeenCalled();
    expect(onLanded).not.toHaveBeenCalled();
  });

  it("drops the wait on a touch and keeps the page left named", async () => {
    const onLanded = jest.fn();
    const onPageChange = jest.fn();
    await land(onLanded, onPageChange);
    await act(() => mockList.onTouchStart?.());
    expect(onPageChange.mock.calls).toEqual([[200]]);
    await ready(6 * 52);
    await after(5000);
    expect(mockJumpTo).not.toHaveBeenCalled();
    expect(onLanded).not.toHaveBeenCalled();
  });

  it("ends the rest when a drag starts on it", async () => {
    const onPageChange = jest.fn();
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={onPageChange} />);
    await screen.rerender(
      <Reader
        start={200}
        jump={300}
        landing={1}
        landOn={{ page: 300, ayah: { surah: 20, ayah: 30 } }}
        onPageChange={onPageChange}
      />
    );
    await act(() => mockDrawn.shifts.get(300)?.(14 * 52));
    await scrollTo(topOf(300) + 14 * 52);
    expect(onPageChange).not.toHaveBeenCalled();
    await act(() => mockInteracting.set(true));
    expect(onPageChange).toHaveBeenLastCalledWith(301);
  });

  it("ends a rest the list never reaches, as at the Mushaf's end", async () => {
    {
      const onPageChange = jest.fn();
      const page = TOTAL_PAGES - 1;
      await renderWithTheme(<Reader start={200} landing={0} onPageChange={onPageChange} />);
      await screen.rerender(
        <Reader
          start={200}
          jump={page}
          landing={1}
          landOn={{ page, ayah: { surah: 113, ayah: 5 } }}
          onPageChange={onPageChange}
        />
      );
      await act(() => mockDrawn.shifts.get(page)?.(14 * 52));
      // The list stops short of the rest.
      await scrollTo(topOf(page) + 14 * 52 - 40);
      expect(onPageChange).not.toHaveBeenCalled();
      await act(() => jest.advanceTimersByTime(REST_REACH_MS));
      expect(onPageChange).toHaveBeenLastCalledWith(TOTAL_PAGES);
    }
  });
});

describe("the ayah's page after the move", () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ["Date"] }));
  afterEach(() => jest.useRealTimers());
  const ayah = { surah: 20, ayah: 30 };
  const SHIFT = 6 * 52;
  const probe = () =>
    screen.queryByTestId(CONTINUOUS_LANDING_PROBE, { includeHiddenElements: true });
  // The probe's look: whether it shows, and where it sits over the list.
  const look = () => {
    const style = [probe()?.props.style].flat(Infinity).filter(Boolean);
    const merged = Object.assign({}, ...style);
    return { opacity: merged.opacity, y: merged.transform?.[0]?.translateY };
  };
  const landOn = (landing: number, page: number, to: AyahRef = ayah) =>
    screen.rerender(
      <Reader
        start={200}
        jump={page}
        landing={landing}
        landOn={{ page, ayah: to }}
        onPageChange={jest.fn()}
      />
    );
  const ready = (page: number, shift: number | null = SHIFT) =>
    act(() => mockDrawn.shifts.get(page)?.(shift));
  const loaded = (page: number) => act(() => mockDrawn.loads.get(page)?.());
  const after = (ms: number) => act(() => jest.advanceTimersByTime(ms));
  // Renders the list at page 200 and gives the timers the screen keeps on its own.
  const open = async () => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={jest.fn()} />);
    await after(10_000);
    return jest.getTimerCount();
  };

  it("shows a loaded page at every step, the probe's until the slot's own page loads", async () => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={jest.fn()} />);
    await landOn(1, 300);
    // While it measures, the page left shows and the probe is unseen.
    expect(mounted()).toContain(200);
    expect(look().opacity).toBe(0);
    await ready(300);
    // The list moves; its slots for 300 load anew under the probe's page, shown over them.
    const offset = topOf(300) + SHIFT;
    expect(mockJumpTo.mock.calls).toEqual([[offset]]);
    await scrollTo(offset);
    await landOn(1, 300);
    expect(look()).toEqual({ opacity: 1, y: topOf(300) - offset });
    // A neighbour's load leaves the cover.
    await loaded(301);
    await loaded(299);
    expect(look().opacity).toBe(1);
    await loaded(300);
    expect(probe()).toBeNull();
    expect(mounted()).toEqual([299, 300, 301]);
  });

  it("measures a near page in its own slot, with no cover", async () => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={jest.fn()} />);
    await landOn(1, 201);
    expect(probe()).toBeNull();
    await ready(201);
    expect(probe()).toBeNull();
  });

  it("ends the cover when the slot's page never loads", async () => {
    const kept = await open();
    await landOn(1, 300);
    await ready(300);
    expect(look().opacity).toBe(1);
    await after(1499);
    expect(probe()).not.toBeNull();
    await after(1);
    expect(probe()).toBeNull();
    // The gesture handler's frame callbacks for newly mounted pages run first.
    await after(20);
    expect(jest.getTimerCount()).toBe(kept);
  });

  it("drops the cover for a newer landing, whose probe starts unseen", async () => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={jest.fn()} />);
    await landOn(1, 300);
    await ready(300);
    await landOn(2, 450, { surah: 37, ayah: 118 });
    expect(
      screen.getAllByTestId(CONTINUOUS_LANDING_PROBE, { includeHiddenElements: true })
    ).toHaveLength(1);
    expect(look().opacity).toBe(0);
    expect(mockDrawn.landings.get(450)).toEqual({ surah: 37, ayah: 118 });
  });

  it("leaves one probe at most and no timer behind over ten far landings", async () => {
    const kept = await open();
    for (let n = 1; n <= 10; n++) {
      const page = n % 2 ? 450 : 1 + n;
      await landOn(n, page);
      expect(
        screen.queryAllByTestId(CONTINUOUS_LANDING_PROBE, { includeHiddenElements: true }).length
      ).toBeLessThanOrEqual(1);
      expect(mounted().length).toBeLessThanOrEqual(4);
      await ready(page);
      expect(look().opacity).toBe(1);
      expect(
        screen.queryAllByTestId(CONTINUOUS_LANDING_PROBE, { includeHiddenElements: true }).length
      ).toBeLessThanOrEqual(1);
      expect(mounted().length).toBeLessThanOrEqual(4);
      await loaded(page);
      expect(probe()).toBeNull();
      expect(mounted().length).toBeLessThanOrEqual(3);
      // The gesture handler's frame callbacks for newly mounted pages run first.
      await after(20);
      expect(jest.getTimerCount()).toBe(kept);
    }
  });
});

describe("a landing the reader moves away from", () => {
  // Fake time: a slow test run is not taken for a page that never answers.
  beforeEach(() => jest.useFakeTimers({ doNotFake: ["Date"] }));
  afterEach(() => jest.useRealTimers());
  const ayah = { surah: 20, ayah: 30 };
  const landSlow = async (onLanded: jest.Mock, onPageChange: jest.Mock) => {
    await renderWithTheme(<Reader start={200} landing={0} onPageChange={onPageChange} />);
    await screen.rerender(
      <Reader
        start={200}
        jump={300}
        landing={1}
        landOn={{ page: 300, ayah }}
        onLanded={onLanded}
        onPageChange={onPageChange}
      />
    );
    await see(300);
  };

  it("drops it when the list names another page before the ayah's page answers", async () => {
    const onLanded = jest.fn();
    const onPageChange = jest.fn();
    await landSlow(onLanded, onPageChange);
    const report = mockDrawn.shifts.get(300);
    // Two screen-reader scrolls, no touch, before page 300 lays out.
    await see(301);
    await see(302);
    expect(onPageChange.mock.calls).toEqual([[301], [302]]);
    expect(mockDrawn.landings.get(300) ?? null).toBeNull();
    // Page 300 answers late: the list stays where the reader took it.
    mockJumpTo.mockClear();
    await act(() => report?.(6 * 52));
    expect(mockJumpTo).not.toHaveBeenCalled();
    expect(onLanded).not.toHaveBeenCalled();
  });

  it("drops it when the page moves off the ayah's page without a new landing", async () => {
    const onLanded = jest.fn();
    const onPageChange = jest.fn();
    await landSlow(onLanded, onPageChange);
    const report = mockDrawn.shifts.get(300);
    await screen.rerender(
      <Reader
        start={200}
        jump={310}
        landing={1}
        landOn={{ page: 300, ayah }}
        onLanded={onLanded}
        onPageChange={onPageChange}
      />
    );
    expect(mockJumpTo).toHaveBeenLastCalledWith(topOf(310));
    mockJumpTo.mockClear();
    await act(() => report?.(6 * 52));
    expect(mockJumpTo).not.toHaveBeenCalled();
    expect(onLanded).not.toHaveBeenCalled();
  });
});
