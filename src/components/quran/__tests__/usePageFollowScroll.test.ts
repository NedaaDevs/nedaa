import { act, renderHook } from "@testing-library/react-native";
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from "react-native";

import { usePageFollowScroll } from "@/components/quran/usePageFollowScroll";
import { FOLLOW_BAND } from "@/utils/followScroll";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockStill = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockStill }));

const VIEW = 800;
const BELOW = { top: 700, bottom: 740 };
const HIDDEN = { top: 900, bottom: 940 };
const scrollTo = jest.fn();
const view = {
  scrollTo,
  measureInWindow: (done: (...box: number[]) => void) => done(0, 0, 390, VIEW),
} as unknown as ScrollViewInstance;

const setUp = async (enabled = true) => {
  const { result } = await renderHook(() => usePageFollowScroll(enabled));
  result.current.ref.current = view;
  return result;
};
const scrolledTo = (y: number, velocity = 0) =>
  ({
    nativeEvent: { contentOffset: { x: 0, y }, velocity: { x: 0, y: velocity } },
  }) as NativeSyntheticEvent<NativeScrollEvent>;
type Line = typeof BELOW;
// Tells a line, and where a later look finds it.
const tell = (page: Awaited<ReturnType<typeof setUp>>, line: Line, later = line) =>
  page.current.follow(line, (seen) => seen(later));

beforeEach(() => {
  scrollTo.mockClear();
  mockStill = false;
});

describe("usePageFollowScroll", () => {
  it("brings the line to its resting place from where the page is", async () => {
    const page = await setUp();
    page.current.onScroll(scrolledTo(100));
    tell(page, BELOW);
    expect(scrollTo).toHaveBeenLastCalledWith({
      y: 100 + BELOW.top - VIEW * FOLLOW_BAND.REST,
      animated: true,
    });
  });

  it("moves there without the glide under Reduce Motion", async () => {
    mockStill = true;
    tell(await setUp(), BELOW);
    expect(scrollTo.mock.lastCall?.[0].animated).toBe(false);
  });

  it("leaves a page in a list to the list", async () => {
    tell(await setUp(false), BELOW);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("never moves under a finger, even with the line in view", async () => {
    const page = await setUp();
    await act(async () => page.current.onDrag());
    tell(page, BELOW);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("holds after a drag until the line shows", async () => {
    const page = await setUp();
    await act(async () => page.current.onDrag());
    page.current.onDragEnd(scrolledTo(0));
    tell(page, HIDDEN);
    expect(scrollTo).not.toHaveBeenCalled();
    tell(page, BELOW);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("follows the next line once a drag ends with the last one in view", async () => {
    const page = await setUp();
    tell(page, HIDDEN, BELOW);
    scrollTo.mockClear();
    await act(async () => page.current.onDrag());
    page.current.onDragEnd(scrolledTo(200));
    tell(page, HIDDEN);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("waits for a flick to come to rest before it looks", async () => {
    const page = await setUp();
    tell(page, HIDDEN, BELOW);
    scrollTo.mockClear();
    await act(async () => page.current.onDrag());
    page.current.onDragEnd(scrolledTo(200, 2));
    tell(page, HIDDEN, BELOW);
    expect(scrollTo).not.toHaveBeenCalled();
    page.current.onMomentumEnd();
    tell(page, HIDDEN);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("holds through a line that a flick passes", async () => {
    const page = await setUp();
    await act(async () => page.current.onDrag());
    page.current.onDragEnd(scrolledTo(200, 2));
    page.current.onMomentumBegin();
    tell(page, BELOW, HIDDEN);
    page.current.onMomentumEnd();
    scrollTo.mockClear();
    tell(page, HIDDEN);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
