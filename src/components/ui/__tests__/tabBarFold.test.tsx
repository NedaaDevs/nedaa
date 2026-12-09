import { render, renderHook, screen } from "@testing-library/react-native";
import { ReduceMotion, withDelay, withTiming, type SharedValue } from "react-native-reanimated";

import {
  applyBarCommand,
  readScrollEvent,
  useTabBarScrollValues,
  type FoldBoxes,
} from "@/components/ui/tab-bar-item/scroll";
import { SHEET_MOTION } from "@/constants/Motion";
import { TAB_BAR_COLLAPSE } from "@/constants/TabBar";
import {
  BAR_COMMAND,
  SCROLL_EVENT,
  START_TRACK,
  type ScrollEventType,
  type ScrollTrack,
} from "@/utils/tabBarScroll";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("expo-router", () => ({ useIsFocused: () => true }));

const { CLOSE_MS, OPEN_MS, REST_MS } = TAB_BAR_COLLAPSE;

/** A plain value behind the shared-value surface the commands write to. */
const held = <T,>(value: T) => {
  let current = value;
  return {
    get: () => current,
    set: (next: T) => {
      current = next;
    },
  } as unknown as SharedValue<T>;
};

const barAt = (progress: number, reduced = false): FoldBoxes => ({
  progress: held(progress),
  collapsed: held(true),
  restUntil: held(0),
  enabled: held(true),
  reduced: held(reduced),
});

const timings = () => jest.mocked(withTiming).mock.calls;

beforeEach(() => {
  jest.mocked(withTiming).mockClear();
  jest.mocked(withDelay).mockClear();
});

describe("applyBarCommand", () => {
  it("lets a close still running end before the rest delay", () => {
    applyBarCommand(barAt(0.5), BAR_COMMAND.REST, 0);

    // The remaining half of the close, then the full open after the delay.
    expect(timings().map(([to, config]) => [to, config?.duration])).toEqual([
      [1, CLOSE_MS * 0.5],
      [0, OPEN_MS],
    ]);
    expect(jest.mocked(withDelay).mock.calls[0][0]).toBe(REST_MS);
  });

  it("holds the bar closed until the open starts, past a running close", () => {
    const bar = barAt(0.5);
    applyBarCommand(bar, BAR_COMMAND.REST, 1000);

    expect(bar.restUntil.get()).toBe(1000 + CLOSE_MS * 0.5 + REST_MS);
  });

  it("keeps the rest delay and the fade under the system Reduce Motion", () => {
    applyBarCommand(barAt(1, true), BAR_COMMAND.REST, 0);

    for (const [, config] of timings()) {
      expect(config).toMatchObject({
        duration: expect.any(Number),
        reduceMotion: ReduceMotion.Never,
      });
    }
    expect(timings()[1][1]?.duration).toBe(SHEET_MOTION.REDUCED_FADE_MS);
    expect(jest.mocked(withDelay).mock.calls[0][2]).toBe(ReduceMotion.Never);
  });

  it("closes from where the bar is, without a delay", () => {
    applyBarCommand(barAt(0.25), BAR_COMMAND.COLLAPSE, 0);

    expect(timings().map(([to, config]) => [to, config?.duration])).toEqual([[1, CLOSE_MS * 0.75]]);
    expect(withDelay).not.toHaveBeenCalled();
  });
});

describe("readScrollEvent", () => {
  const VIEW = { contentHeight: 3000, viewportHeight: 700 };

  const feed = (bar: FoldBoxes, focused = true) => {
    const list = { track: held<ScrollTrack>(START_TRACK), focused: held(focused) };
    return (type: ScrollEventType, offset: number, now: number) => {
      readScrollEvent(bar, list, type, { offset, ...VIEW }, now);
      return { collapsed: bar.collapsed.get(), progress: bar.progress.get() };
    };
  };

  it("folds, rests, and holds the fold for a drag inside the rest", () => {
    const bar = barAt(0);
    bar.collapsed.set(false);
    const read = feed(bar);

    read(SCROLL_EVENT.BEGIN_DRAG, 200, 0);
    expect(read(SCROLL_EVENT.SCROLL, 260, 16)).toEqual({ collapsed: true, progress: 1 });
    expect(read(SCROLL_EVENT.END_DRAG, 260, 32).collapsed).toBe(false);
    expect(bar.restUntil.get()).toBe(32 + REST_MS);
    // A new drag inside the rest keeps it closed.
    expect(read(SCROLL_EVENT.BEGIN_DRAG, 260, 32 + REST_MS - 1)).toEqual({
      collapsed: true,
      progress: 1,
    });
  });

  it("reads nothing while the bar may not fold", () => {
    const bar = barAt(0);
    bar.collapsed.set(false);
    bar.enabled.set(false);
    const read = feed(bar);

    read(SCROLL_EVENT.BEGIN_DRAG, 200, 0);
    expect(read(SCROLL_EVENT.SCROLL, 400, 16).collapsed).toBe(false);
  });

  it("leaves the bar alone for a list on a tab out of focus", () => {
    const bar = barAt(0);
    bar.collapsed.set(false);
    const read = feed(bar, false);

    read(SCROLL_EVENT.BEGIN_DRAG, 200, 0);
    expect(read(SCROLL_EVENT.SCROLL, 400, 16).collapsed).toBe(false);
  });
});

describe("the tab list", () => {
  const LIST = "tab-list";

  it("reads every frame's offset", async () => {
    const { result } = await renderHook(() => useTabBarScrollValues());
    const List = result.current.ScrollView;
    await render(<List testID={LIST} />);

    expect(screen.getByTestId(LIST).props.scrollEventThrottle).toBe(16);
  });

  it("keeps a throttle its screen chose", async () => {
    const { result } = await renderHook(() => useTabBarScrollValues());
    const List = result.current.ScrollView;
    await render(<List testID={LIST} scrollEventThrottle={32} />);

    expect(screen.getByTestId(LIST).props.scrollEventThrottle).toBe(32);
  });
});
