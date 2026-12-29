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
const scrolledTo = (y: number) =>
  ({ nativeEvent: { contentOffset: { x: 0, y } } }) as NativeSyntheticEvent<NativeScrollEvent>;

beforeEach(() => {
  scrollTo.mockClear();
  mockStill = false;
});

describe("usePageFollowScroll", () => {
  it("brings the line to its resting place from where the page is", async () => {
    const page = await setUp();
    page.current.onScroll(scrolledTo(100));
    page.current.follow(BELOW);
    expect(scrollTo).toHaveBeenLastCalledWith({
      y: 100 + BELOW.top - VIEW * FOLLOW_BAND.REST,
      animated: true,
    });
  });

  it("moves there without the glide under Reduce Motion", async () => {
    mockStill = true;
    (await setUp()).current.follow(BELOW);
    expect(scrollTo.mock.lastCall?.[0].animated).toBe(false);
  });

  it("leaves a page in a list to the list", async () => {
    (await setUp(false)).current.follow(BELOW);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("never moves under a finger, even with the line in view", async () => {
    const page = await setUp();
    await act(async () => page.current.onDrag());
    page.current.follow(BELOW);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("holds after a drag until the line shows", async () => {
    const page = await setUp();
    await act(async () => page.current.onDrag());
    page.current.onDragEnd();
    page.current.follow(HIDDEN);
    expect(scrollTo).not.toHaveBeenCalled();
    page.current.follow(BELOW);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});
