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
let mockOffset: { get: () => number; set: (next: number) => void };
// What the glide, the pan and the list were last given.
const mockGlide = { playing: false, endOffset: 0, onReachEnd: () => {} };
const mockPan = { enabled: false };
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
      return { jumpTo: mockJumpTo, liveOffset, layoutH: useSharedValue(0) };
    },
  };
});
jest.mock("@/components/quran/engine/useContinuousPan", () => {
  const { usePanGesture } = jest.requireActual("react-native-gesture-handler");
  const stopPan = jest.fn();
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
jest.mock("@/components/quran/engine/EnginePage", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({
      page,
      onZoomed,
    }: {
      page: number;
      onZoomed: (page: number, on: boolean) => void;
    }) => {
      mockZoom.onZoomed = onZoomed;
      return <View testID={`mounted-page-${page}`} />;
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
  onPageChange,
}: {
  start: number;
  jump?: number;
  landing?: number;
  frame?: { width: number; height: number };
  toScreenFoot?: boolean;
  playing?: boolean;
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
      onPageJump={onPageChange}
    />
  );
};

const mounted = () =>
  screen
    .getAllByTestId(/^mounted-page-/, { includeHiddenElements: true })
    .map((item) => Number(item.props.testID.split("-").at(-1)));

const scrollTo = (offset: number) => act(() => mockOffset.set(offset));
const see = (page: number) => scrollTo(topOf(page));

beforeEach(() => mockJumpTo.mockClear());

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
