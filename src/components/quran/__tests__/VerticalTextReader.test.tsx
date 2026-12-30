import { act } from "@testing-library/react-native";
import type { ComponentProps, ReactElement } from "react";
import type { FlatListProps } from "react-native";

import VerticalTextReader from "@/components/quran/VerticalTextReader";
import type TextPage from "@/components/quran/TextPage";
import { QuranTheme } from "@/enums/quran";
import { renderWithTheme } from "@/test-helpers/theme";
import { FOLLOW_BAND } from "@/utils/followScroll";

let mockList: FlatListProps<number>;
const mockScrollToIndex = jest.fn();
const mockScrollToOffset = jest.fn();

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("react-native-worklets", () => ({ scheduleOnUI: (run: () => void) => run() }));
jest.mock("react-native-reanimated", () => {
  const mock = jest.requireActual("@/test-helpers/reanimatedMock");
  return {
    ...mock,
    __esModule: true,
    default: {
      ...mock.default,
      FlatList: (props: FlatListProps<number>) => {
        mockList = props;
        return null;
      },
    },
  };
});
jest.mock("@/hooks/useAutoScroll", () => {
  const shared = { get: () => 0, set: () => {} };
  const list = {
    current: {
      scrollToIndex: (to: object) => mockScrollToIndex(to),
      scrollToOffset: (to: object) => mockScrollToOffset(to),
    },
  };
  const result = {
    animatedRef: list,
    scrollHandler: () => {},
    syncToLive: () => {},
    maxOffset: shared,
    liveOffset: shared,
    interacting: shared,
  };
  return { useAutoScroll: () => result };
});
let mockTarget: { page: number } | null = null;
const mockLookUp = jest.fn();
jest.mock("@/hooks/useAudioFollowTarget", () => ({
  useAudioFollowTarget: (enabled: boolean) => {
    mockLookUp(enabled);
    return mockTarget;
  },
}));
let mockStill = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockStill }));
jest.mock("@/utils/measureInWindow", () => ({
  measureInWindow: () => Promise.resolve({ x: 0, y: 0, width: 390, height: 800 }),
}));
jest.mock("@/components/quran/TextPage", () => ({ __esModule: true, default: () => null }));

const FAR = 300;
const onPageChange = jest.fn();
const reader = (page: number, recitedPage?: number | null) => (
  <VerticalTextReader
    width={390}
    currentPage={page}
    quranTheme={QuranTheme.LIGHT}
    fontSize={24}
    recitedPage={recitedPage}
    onPageChange={onPageChange}
  />
);
const show = (...pages: number[]) =>
  act(async () =>
    mockList.onViewableItemsChanged?.({
      viewableItems: pages.map((page) => ({
        item: page,
        key: String(page),
        index: page - 1,
        isViewable: true,
      })),
      changed: [],
    })
  );

const drag = () => act(async () => mockList.onScrollBeginDrag?.({} as never));
const pageProps = (page: number) => {
  const item = { item: page, index: page - 1, separators: {} as never };
  const slot = mockList.renderItem?.(item) as ReactElement<{
    children: ReactElement<ComponentProps<typeof TextPage>>;
  }>;
  return slot.props.children.props;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockTarget = null;
  mockStill = false;
});

describe("VerticalTextReader", () => {
  it("reports no page before the list lands on the one it opens at", async () => {
    await renderWithTheme(reader(FAR));
    await show(1);
    expect(onPageChange).not.toHaveBeenCalled();
    await show(FAR);
    await show(FAR + 1);
    expect(onPageChange).toHaveBeenLastCalledWith(FAR + 1);
  });

  it("reports the page it lands on, not the end of the one before", async () => {
    await renderWithTheme(reader(FAR));
    await show(FAR - 1, FAR);
    expect(onPageChange).toHaveBeenLastCalledWith(FAR);
  });

  it("knows where a far page is before it has laid out", async () => {
    await renderWithTheme(reader(1));
    const at = (page: number) => mockList.getItemLayout?.([], page - 1);
    expect(at(FAR)?.offset).toBeGreaterThan(at(FAR - 1)?.offset ?? Infinity);
  });

  it("reports no page passed on the way to a far one", async () => {
    const { rerender } = await renderWithTheme(reader(1));
    await show(1);
    await rerender(reader(FAR));
    expect(mockScrollToIndex).toHaveBeenLastCalledWith({ index: FAR - 1, animated: false });
    await show(6);
    expect(onPageChange).not.toHaveBeenCalledWith(6);
  });

  it("reports pages once the reader drags, landed or not", async () => {
    await renderWithTheme(reader(FAR));
    await drag();
    await show(2);
    expect(onPageChange).toHaveBeenLastCalledWith(2);
  });

  it("tells one page alone that it is the page in hand", async () => {
    await renderWithTheme(reader(FAR));
    expect([FAR - 1, FAR, FAR + 1].map((page) => pageProps(page).current)).toEqual([
      false,
      true,
      false,
    ]);
  });

  describe("with a recitation", () => {
    const LINE = { top: 700, bottom: 740 };
    const HIDDEN = { top: 900, bottom: 940 };
    // Tells a line, and where a later look finds it.
    const told = (line: typeof LINE, later = line) =>
      act(async () => pageProps(FAR).onRecitedLine?.(line, (seen) => seen(later)));
    const recite = () => told(LINE);
    const lift = (velocity: number) =>
      act(async () =>
        mockList.onScrollEndDrag?.({ nativeEvent: { velocity: { x: 0, y: velocity } } } as never)
      );

    it("follows the next line once a drag ends with the last one in view", async () => {
      await renderWithTheme(reader(FAR, FAR));
      await told(HIDDEN, LINE);
      mockScrollToOffset.mockClear();
      await drag();
      await lift(0);
      await told(HIDDEN);
      expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
    });

    it("waits for a flick to come to rest before it looks", async () => {
      await renderWithTheme(reader(FAR, FAR));
      await told(HIDDEN, LINE);
      mockScrollToOffset.mockClear();
      await drag();
      await lift(2);
      await told(HIDDEN, LINE);
      expect(mockScrollToOffset).not.toHaveBeenCalled();
      await act(async () => mockList.onMomentumScrollEnd?.({} as never));
      await told(HIDDEN);
      expect(mockScrollToOffset).toHaveBeenCalledTimes(1);
    });

    it("names no page passed on the way to the recited one", async () => {
      const { rerender } = await renderWithTheme(reader(1, 1));
      await show(1);
      onPageChange.mockClear();
      await rerender(reader(1, FAR));
      expect(mockScrollToIndex).toHaveBeenLastCalledWith(
        expect.objectContaining({ index: FAR - 1 })
      );
      await show(6);
      expect(onPageChange).not.toHaveBeenCalled();
      await show(FAR);
      expect(onPageChange).toHaveBeenLastCalledWith(FAR);
    });

    it("looks the page up only when it is not given one", async () => {
      const { rerender } = await renderWithTheme(reader(FAR));
      expect(mockLookUp).toHaveBeenLastCalledWith(true);
      await rerender(reader(FAR, null));
      expect(mockLookUp).toHaveBeenLastCalledWith(false);
    });

    it("brings the recited line to its resting place", async () => {
      await renderWithTheme(reader(FAR, FAR));
      await recite();
      expect(mockScrollToOffset).toHaveBeenLastCalledWith({
        offset: LINE.top - 800 * FOLLOW_BAND.REST,
        animated: true,
      });
    });

    it("moves there without the glide under Reduce Motion", async () => {
      mockStill = true;
      await renderWithTheme(reader(FAR, FAR));
      await recite();
      expect(mockScrollToOffset.mock.lastCall?.[0].animated).toBe(false);
    });

    it.each([
      ["given", FAR + 1],
      ["looked up", undefined],
    ])("stays where a drag left it when the page is %s", async (_, next) => {
      mockTarget = { page: FAR };
      const { rerender } = await renderWithTheme(reader(FAR, next && FAR));
      await show(FAR);
      await drag();
      mockTarget = { page: FAR + 1 };
      await rerender(reader(FAR, next));
      expect(mockScrollToIndex).not.toHaveBeenCalled();
    });

    it("follows a looked-up page again once the reader is back on it", async () => {
      mockTarget = { page: FAR };
      const { rerender } = await renderWithTheme(reader(FAR));
      await show(FAR);
      await drag();
      await show(FAR - 1);
      await rerender(reader(FAR - 1));
      await show(FAR);
      await rerender(reader(FAR));
      mockTarget = { page: FAR + 1 };
      await rerender(reader(FAR));
      expect(mockScrollToIndex).toHaveBeenLastCalledWith(expect.objectContaining({ index: FAR }));
    });
  });
});
