import { act, screen } from "@testing-library/react-native";
import { useState } from "react";
import type { ListRenderItem } from "react-native";

import EngineContinuous from "@/components/quran/engine/EngineContinuous";
import { TOTAL_PAGES } from "@/constants/Quran";
import { AutoScrollSpeed, MushafVersion } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";
import { continuousSlots } from "@/utils/continuousPage";
import { ENGINE_PAGE_ASPECT, ENGINE_PAGE_FOOTER, ENGINE_PAGE_HEADER } from "@/utils/enginePageBox";
import { engineThemeFor } from "@/utils/engineTheme";

const mockJumpTo = jest.fn();
// True while the reader's finger or its coast moves the list.
let mockInteracting: { get: () => boolean; set: (next: boolean) => void };
let mockOffset: { get: () => number; set: (next: number) => void };
// What the glide, the pan and the list were last given.
const mockGlide = { playing: false, endOffset: 0, onReachEnd: () => {} };
const mockPan = { enabled: false };
const mockStopPan = jest.fn();
const mockList = { paddingBottom: -1 };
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
      }: {
        data: readonly number[];
        renderItem: ListRenderItem<number>;
        contentContainerStyle: { paddingBottom: number };
      }) => {
        mockList.paddingBottom = contentContainerStyle.paddingBottom;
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
} = {
  renders: [],
  words: new Map(),
  turns: new Map(),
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
    }: {
      page: number;
      onZoomed: (page: number, on: boolean) => void;
      recitedWord: unknown;
      onTurn?: (by: number) => void;
    }) => {
      mockZoom.onZoomed = onZoomed;
      mockDrawn.renders.push(page);
      mockDrawn.words.set(page, recitedWord);
      mockDrawn.turns.set(page, onTurn);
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
  frame = PHONE,
  toScreenFoot,
  playing = false,
  onMoving,
  onFooterTurn,
  onPageChange,
}: {
  start: number;
  jump?: number;
  landing?: number;
  frame?: { width: number; height: number };
  toScreenFoot?: boolean;
  playing?: boolean;
  onMoving?: (moving: boolean) => void;
  onFooterTurn?: (page: number) => void;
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
      frame={frame}
      toScreenFoot={toScreenFoot}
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
    await renderWithTheme(<Reader start={1} frame={frame} toScreenFoot onPageChange={jest.fn()} />);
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

  it("takes no inset in Simple, whose bar already sits over it", async () => {
    mockInsets.bottom = 34;
    const frame = { width: 402, height: 707 };
    await renderWithTheme(<Reader start={1} frame={frame} onPageChange={jest.fn()} />);
    expect(mockList.paddingBottom).toBe(0);
    expect(mockGlide.endOffset).toBe(continuousSlots(frame, 0).endOffset);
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
