import { renderHook } from "@testing-library/react-native";
import { scrollTo } from "react-native-reanimated";

import { GLIDE_FRAME_MS, glideSeconds, useAutoScroll } from "@/hooks/useAutoScroll";

// The glide's frame loop, driven by hand: one call is one frame.
let mockFrame: ((f: { timeSincePreviousFrame: number | null }) => void) | null = null;
// One handle for every render, as reanimated keeps one per hook.
const mockFrameHandle = { setActive: jest.fn() };
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-helpers/reanimatedMock"),
  useAnimatedRef: () => ({ current: null }),
  scrollTo: jest.fn(),
  useFrameCallback: (callback: typeof mockFrame) => {
    mockFrame = callback;
    return mockFrameHandle;
  },
}));
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: () => void) => fn(),
}));

describe("glideSeconds", () => {
  it("moves by the time since the last frame", () => {
    expect(glideSeconds(16)).toBeCloseTo(0.016);
  });

  it("takes one frame before the first frame's time is known", () => {
    expect(glideSeconds(null)).toBeCloseTo(0.016);
    expect(glideSeconds(undefined)).toBeCloseTo(0.016);
  });

  it("moves by the whole stall unless asked to cap it", () => {
    expect(glideSeconds(2000)).toBe(2);
    expect(glideSeconds(2000, true)).toBe(GLIDE_FRAME_MS.MAX / 1000);
  });
});

describe("useAutoScroll's frame", () => {
  const PX_PER_SEC = 100;
  const glideAfterStall = async (capFrames?: boolean) => {
    jest.mocked(scrollTo).mockClear();
    await renderHook(() =>
      useAutoScroll<number>({
        playing: true,
        pxPerSec: PX_PER_SEC,
        endOffset: 100_000,
        onReachEnd: jest.fn(),
        capFrames,
      })
    );
    mockFrame?.({ timeSincePreviousFrame: 2000 });
    return jest.mocked(scrollTo).mock.calls.at(-1)?.[2];
  };

  it("keeps the 2.x readers' glide uncapped after a slow frame", async () => {
    expect(await glideAfterStall()).toBe(2 * PX_PER_SEC);
  });

  it("caps one frame's move for the reader that asks", async () => {
    expect(await glideAfterStall(true)).toBeCloseTo((GLIDE_FRAME_MS.MAX / 1000) * PX_PER_SEC);
  });
});
